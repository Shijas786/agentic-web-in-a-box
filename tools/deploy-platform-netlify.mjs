#!/usr/bin/env node
// Deploy the product scanner/workbench as a static Netlify site plus one zipped
// serverless API function using Netlify's atomic file-digest deploy API.
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TOKEN = process.env.NETLIFY_AUTH_TOKEN;
const API = "https://api.netlify.com/api/v1";
const SITE_NAME = process.env.AWIAB_PLATFORM_SITE || "awiab-platform-dec15";

function usage() {
  return "Usage: NETLIFY_AUTH_TOKEN=... node tools/deploy-platform-netlify.mjs\n\nDeploys platform/public plus a bundled serverless scanner API to awiab-platform-dec15.netlify.app and updates docs/public-deployment.json.";
}

async function api(pathname, { method = "GET", body, headers = {}, raw = false } = {}) {
  const response = await fetch(`${API}${pathname}`, {
    method,
    headers: { authorization: `Bearer ${TOKEN}`, ...headers },
    body,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Netlify ${method} ${pathname} failed ${response.status}: ${text.slice(0, 500)}`);
  return raw ? text : JSON.parse(text || "{}");
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT, stdio: options.quiet ? "ignore" : "inherit", ...options });
    child.on("exit", (code) => code === 0 ? resolve() : reject(new Error(`${command} exited ${code}`)));
  });
}

async function findSite(name) {
  const sites = await api("/sites?per_page=100");
  return sites.find((site) => site.name === name) || null;
}

async function createSite(name) {
  const existing = await findSite(name);
  if (existing) return existing;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      return await api("/sites", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
    } catch (error) {
      if (!/429/.test(error.message) || attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 15000 * (attempt + 1)));
    }
  }
  throw new Error(`Could not create ${name}`);
}

async function walk(dir, base = dir, out = []) {
  const { readdir } = await import("node:fs/promises");
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, base, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function sha1(buffer) { return createHash("sha1").update(buffer).digest("hex"); }
function sha256(buffer) { return createHash("sha256").update(buffer).digest("hex"); }

async function waitDeploy(deploy) {
  const start = Date.now();
  let current = deploy;
  while (!["ready", "current", "processed"].includes(current.state) && Date.now() - start < 180000) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    current = await api(`/deploys/${encodeURIComponent(current.id)}`);
  }
  if (!["ready", "current", "processed"].includes(current.state)) throw new Error(`Platform deploy did not become ready: ${current.state}`);
  return current;
}

async function main() {
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    console.log(usage());
    return 0;
  }
  if (!TOKEN) throw new Error("NETLIFY_AUTH_TOKEN is required");
  const temp = await mkdtemp(path.join(os.tmpdir(), "awiab-platform-deploy-"));
  try {
    const staticDir = path.join(temp, "static");
    await mkdir(staticDir, { recursive: true });
    await cp(path.join(ROOT, "platform", "public"), staticDir, { recursive: true });
    await writeFile(path.join(staticDir, "_redirects"), "/api/* /.netlify/functions/api/:splat 200\n");
    await writeFile(path.join(staticDir, "_headers"), `/*\n  Content-Security-Policy: default-src 'self'; script-src 'self' 'sha256-BkKP2XO6WOEc3kXOiLr2ZoY83hamalKjPY9xBcbXVuw='; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=()\n`);

    const fnDir = path.join(temp, "function");
    await mkdir(fnDir, { recursive: true });
    await run("npx", ["--yes", "esbuild", "platform/netlify-api.mjs", "--bundle", "--platform=node", "--target=node18", "--format=cjs", `--outfile=${path.join(fnDir, "api.js")}`], { quiet: true });
    await run("zip", ["-q", "api.zip", "api.js"], { cwd: fnDir, quiet: true });
    const fnZip = await readFile(path.join(fnDir, "api.zip"));

    console.log(`Creating/reusing Netlify site ${SITE_NAME}`);
    const site = await createSite(SITE_NAME);
    const origin = (site.ssl_url || site.url).replace(/\/$/, "");

    const files = {};
    const contents = new Map();
    for (const file of await walk(staticDir)) {
      const relative = `/${path.relative(staticDir, file).split(path.sep).join("/")}`;
      const content = await readFile(file);
      files[relative] = sha1(content);
      contents.set(relative, content);
    }
    const functions = { api: sha256(fnZip) };
    console.log(`Uploading atomic platform deploy (${Object.keys(files).length} static files + serverless API)`);
    let deploy = await api(`/sites/${encodeURIComponent(site.id)}/deploys`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ files, functions }),
    });

    for (const hash of deploy.required || []) {
      const entry = [...contents.entries()].find(([, content]) => sha1(content) === hash);
      if (!entry) throw new Error(`Required file hash ${hash} was not found locally`);
      const [relative, content] = entry;
      await api(`/deploys/${encodeURIComponent(deploy.id)}/files/${encodeURIComponent(relative.replace(/^\//, ""))}`, {
        method: "PUT",
        headers: { "content-type": "application/octet-stream" },
        body: content,
      });
    }
    for (const hash of deploy.required_functions || []) {
      if (hash !== functions.api) throw new Error(`Unexpected required function hash ${hash}`);
      await api(`/deploys/${encodeURIComponent(deploy.id)}/functions/api?runtime=js`, {
        method: "PUT",
        headers: { "content-type": "application/octet-stream" },
        body: fnZip,
      });
    }
    deploy = await waitDeploy(deploy);

    const recordPath = path.join(ROOT, "docs", "public-deployment.json");
    let record = { origins: {}, sites: {} };
    try { record = JSON.parse(await readFile(recordPath, "utf8")); } catch {}
    record.platform = {
      url: origin,
      site_id: site.id,
      name: site.name,
      deploy_id: deploy.id,
      deployed_at: new Date().toISOString(),
      api: "serverless scanner/workbench adapter; scan duration bounded by Netlify function limits",
    };
    await writeFile(recordPath, `${JSON.stringify(record, null, 2)}\n`);
    console.log(`Platform deployed: ${origin}/`);
    console.log("If the project is still private, open the Netlify project overview and choose Make public once.");
    return 0;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

process.exitCode = await main().catch((error) => {
  console.error(error.message);
  return 1;
});
