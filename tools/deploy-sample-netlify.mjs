#!/usr/bin/env node
// Deploy the generated Lumen & Loam sample as a public live form-to-action proof:
// static generated agentic bundle + Netlify Blobs-backed form-write function.
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TOKEN = process.env.NETLIFY_AUTH_TOKEN;
const API = "https://api.netlify.com/api/v1";
const SITE_NAME = process.env.AWIAB_SAMPLE_SITE || "awiab-sample-dec15";
const ORIGIN = `https://${SITE_NAME}.netlify.app`;

async function api(pathname, { method = "GET", body, headers = {} } = {}) {
  const response = await fetch(`${API}${pathname}`, { method, headers: { authorization: `Bearer ${TOKEN}`, ...headers }, body });
  const text = await response.text();
  if (!response.ok) throw new Error(`Netlify ${method} ${pathname} failed ${response.status}: ${text.slice(0, 500)}`);
  return JSON.parse(text || "{}");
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
    try { return await api("/sites", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) }); }
    catch (error) {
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
const sha1 = (buffer) => createHash("sha1").update(buffer).digest("hex");
const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

async function waitDeploy(deploy) {
  const start = Date.now();
  let current = deploy;
  while (!["ready", "current", "processed"].includes(current.state) && Date.now() - start < 180000) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    current = await api(`/deploys/${encodeURIComponent(current.id)}`);
  }
  if (!["ready", "current", "processed"].includes(current.state)) throw new Error(`Sample deploy did not become ready: ${current.state}`);
  return current;
}

async function main() {
  if (!TOKEN) throw new Error("NETLIFY_AUTH_TOKEN is required");
  const temp = await mkdtemp(path.join(os.tmpdir(), "awiab-sample-deploy-"));
  try {
    const generated = path.join(temp, "generated");
    await run(process.execPath, ["bin/agentify-scan.mjs", "platform/public/sample-business.html", "--out", generated, "--origin", ORIGIN, "--name", "lumen_loam_studio"], { quiet: true });
    await cp(path.join(generated, ".well-known"), path.join(generated, "well-known"), { recursive: true });
    await writeFile(path.join(generated, "_redirects"), [
      "/reserve-workshop /.netlify/functions/form-write?kind=workshop 200",
      "/book-consultation /.netlify/functions/form-write?kind=consultation 200",
      "/contact /.netlify/functions/form-write?kind=contact 200",
      "/.well-known/* /well-known/:splat 200!",
      "",
    ].join("\n"));
    await writeFile(path.join(generated, "_headers"), `/*\n  Content-Security-Policy: default-src 'self'; script-src 'self' 'sha256-BkKP2XO6WOEc3kXOiLr2ZoY83hamalKjPY9xBcbXVuw='; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; connect-src 'self' https:; worker-src 'self' blob:; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=()\n`);

    const fnDir = path.join(temp, "function");
    await mkdir(fnDir, { recursive: true });
    await run("npx", ["--yes", "esbuild", "platform/sample-form-write.mjs", "--bundle", "--platform=node", "--target=node18", "--format=cjs", `--outfile=${path.join(fnDir, "form-write.js")}`], { quiet: true });
    await run("zip", ["-q", "form-write.zip", "form-write.js"], { cwd: fnDir, quiet: true });
    const fnZip = await readFile(path.join(fnDir, "form-write.zip"));

    console.log(`Creating/reusing Netlify site ${SITE_NAME}`);
    const site = await createSite(SITE_NAME);
    const files = {};
    const contents = new Map();
    for (const file of await walk(generated)) {
      const relative = `/${path.relative(generated, file).split(path.sep).join("/")}`;
      const content = await readFile(file);
      files[relative] = sha1(content);
      contents.set(relative, content);
    }
    const functions = { "form-write": sha256(fnZip) };
    console.log(`Uploading atomic sample deploy (${Object.keys(files).length} static files + form-write function)`);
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
      if (hash !== functions["form-write"]) throw new Error(`Unexpected required function hash ${hash}`);
      await api(`/deploys/${encodeURIComponent(deploy.id)}/functions/form-write?runtime=js`, {
        method: "PUT",
        headers: { "content-type": "application/octet-stream" },
        body: fnZip,
      });
    }
    deploy = await waitDeploy(deploy);

    const recordPath = path.join(ROOT, "docs", "public-deployment.json");
    let record = { origins: {}, sites: {} };
    try { record = JSON.parse(await readFile(recordPath, "utf8")); } catch {}
    record.sampleGeneratedSite = {
      url: ORIGIN,
      site_id: site.id,
      name: site.name,
      deploy_id: deploy.id,
      deployed_at: new Date().toISOString(),
      proof: "owner-approved form-to-action conversion with Netlify Blobs receipt persistence",
    };
    await writeFile(recordPath, `${JSON.stringify(record, null, 2)}\n`);
    console.log(`Generated sample deployed: ${ORIGIN}/`);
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
