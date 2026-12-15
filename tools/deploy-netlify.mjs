#!/usr/bin/env node
// Build and deploy the four-independent-origin federation demo to Netlify.
// Requires NETLIFY_AUTH_TOKEN. Zip deploys are used so the repo needs no npm dependencies.
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TOKEN = process.env.NETLIFY_AUTH_TOKEN;
const API = "https://api.netlify.com/api/v1";

function usage() {
  return "Usage: NETLIFY_AUTH_TOKEN=... node tools/deploy-netlify.mjs [--suffix demo123]\n\nCreates/reuses four Netlify sites, builds mission control with their exact origins, zip-deploys every static bundle, and writes docs/public-deployment.json.";
}

function parse(argv) {
  const options = { suffix: randomBytes(3).toString("hex"), reuse: true, only: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--suffix") options.suffix = argv[++i];
    else if (argv[i] === "--fresh") options.reuse = false;
    else if (argv[i] === "--only") options.only = argv[++i];
    else if (argv[i] === "--help" || argv[i] === "-h") options.help = true;
    else throw new Error(`Unexpected argument: ${argv[i]}`);
  }
  if (!/^[a-z0-9-]{3,32}$/.test(options.suffix)) throw new Error("--suffix must be 3-32 lowercase letters, numbers or hyphens");
  return options;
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
  if (existing) {
    console.log(`reusing existing site: ${name}`);
    return existing;
  }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await api("/sites", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
    } catch (error) {
      if (/429/.test(error.message) && attempt < 4) {
        const delay = 15000 * (attempt + 1);
        console.log(`Netlify rate limit while creating ${name}; retrying in ${delay / 1000}s`);
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      if (!/422|taken|unique/i.test(error.message)) throw error;
      return createSite(`${name}-${randomBytes(2).toString("hex")}`);
    }
  }
  throw new Error(`Could not create ${name}`);
}

async function zipDirectory(source, target) {
  await run("zip", ["-qr", target, "."], { cwd: source, quiet: true });
}

async function deployZip(site, zipFile) {
  const body = await readFile(zipFile);
  const deploy = await api(`/sites/${encodeURIComponent(site.id)}/deploys`, {
    method: "POST",
    headers: { "content-type": "application/zip" },
    body,
  });
  const start = Date.now();
  let current = deploy;
  while (["new", "uploading", "uploaded", "preparing", "prepared", "processing", "building"].includes(current.state) && Date.now() - start < 120000) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    current = await api(`/deploys/${encodeURIComponent(current.id)}`);
  }
  if (!["ready", "current", "processed"].includes(current.state)) throw new Error(`Deploy for ${site.name} did not become ready: ${current.state}`);
  return current;
}

async function main() {
  const options = parse(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
    return 0;
  }
  if (!TOKEN) throw new Error("NETLIFY_AUTH_TOKEN is required. Create a token in Netlify user settings.");

  const keys = ["hub", "bakery", "hotel", "event"];
  const names = Object.fromEntries(keys.map((key) => [key, `awiab-${key}-${options.suffix}`]));
  console.log(`Creating Netlify sites: ${Object.values(names).join(", ")}`);
  const sites = {};
  for (const [key, name] of Object.entries(names)) {
    sites[key] = await createSite(name);
    console.log(`${key}: ${sites[key].ssl_url || sites[key].url}`);
  }

  const origins = Object.fromEntries(keys.map((key) => [key, (sites[key].ssl_url || sites[key].url).replace(/\/$/, "")]));
  console.log("Building federation bundles for exact public origins…");
  await run(process.execPath, ["tools/build-demo.mjs"], {
    env: { ...process.env, AWIAB_PUBLIC_ORIGINS: JSON.stringify(origins) },
  });
  await run(process.execPath, ["tools/build-mission-control.mjs"], {
    env: { ...process.env, AWIAB_PUBLIC_ORIGINS: JSON.stringify(origins) },
  });

  const temp = await mkdtemp(path.join(os.tmpdir(), "awiab-netlify-"));
  const folders = {
    hub: path.join(ROOT, "demo", "mission-control"),
    bakery: path.join(ROOT, "demo", "sites", "bakery"),
    hotel: path.join(ROOT, "demo", "sites", "hotel"),
    event: path.join(ROOT, "demo", "sites", "event"),
  };
  const deploys = {};
  const deployKeys = options.only ? [options.only] : keys;
  if (!deployKeys.every((key) => keys.includes(key))) throw new Error(`Unknown --only target: ${options.only}`);
  for (const key of deployKeys) {
    const zipFile = path.join(temp, `${key}.zip`);
    await zipDirectory(folders[key], zipFile);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        deploys[key] = await deployZip(sites[key], zipFile);
        break;
      } catch (error) {
        if (!/429/.test(error.message) || attempt === 3) throw error;
        const delay = 15000 * (attempt + 1);
        console.log(`Netlify deploy rate limit for ${key}; retrying in ${delay / 1000}s`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
    console.log(`deployed ${key}: ${origins[key]}`);
  }

  const record = {
    deployed_at: new Date().toISOString(),
    provider: "netlify",
    durable: true,
    origins,
    sites: Object.fromEntries(keys.map((key) => [key, { id: sites[key].id, name: sites[key].name, url: origins[key], deploy_id: deploys[key]?.id || null }])),
    note: "These are four independent HTTPS origins for the Open Agentic Web federation proof. Redeploy with AWIAB updates using tools/deploy-netlify.mjs; create a fresh suffix if old sites should remain untouched.",
  };
  await mkdir(path.join(ROOT, "docs"), { recursive: true });
  await writeFile(path.join(ROOT, "docs", "public-deployment.json"), `${JSON.stringify(record, null, 2)}\n`);
  await rm(temp, { recursive: true, force: true });
  console.log(`Wrote docs/public-deployment.json\nMission control: ${origins.hub}/`);
  return 0;
}

process.exitCode = await main().catch((error) => {
  console.error(error.message);
  return 1;
});
