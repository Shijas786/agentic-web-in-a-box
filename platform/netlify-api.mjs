// Netlify serverless adapter for the platform scanner API. The long-lived
// Node server remains the development reference; this module is bundled into
// one zipped function for durable static+serverless deployment.
import { artifactBundle } from "../src/artifact-factory.mjs";
import { generateDiscovery, generatePassport, scanHtml } from "../src/scanner.mjs";
import { signPassport } from "../src/passport-proof.mjs";
import { scanWebsite } from "../src/website-intel.mjs";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";

const scanRateWindows = new Map();

function allowScanRequest(event) {
  const now = Date.now();
  const forwarded = String(event.headers?.["x-forwarded-for"] || event.headers?.["X-Forwarded-For"] || "").split(",")[0].trim();
  const key = event.headers?.["x-nf-client-connection-ip"] || forwarded || "unknown";
  const windowMs = 10 * 60 * 1000;
  const limit = 6;
  if (scanRateWindows.size > 1000) scanRateWindows.delete(scanRateWindows.keys().next().value);
  const recent = (scanRateWindows.get(key) || []).filter((time) => now - time < windowMs);
  if (recent.length >= limit) {
    scanRateWindows.set(key, recent);
    return false;
  }
  recent.push(now);
  scanRateWindows.set(key, recent);
  return true;
}

function json(statusCode, value, headers = {}) {
  return {
    statusCode,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
    body: JSON.stringify(value),
  };
}

function eventBody(event) {
  if (!event.body) return {};
  const text = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body;
  try { return JSON.parse(text); } catch { return {}; }
}

function functionUrl(event) {
  try { return new URL(event.rawUrl); } catch { return new URL(`https://${event.headers?.host || "localhost"}${event.path || "/"}`); }
}

function routeOf(event) {
  const url = functionUrl(event);
  const marker = "/.netlify/functions/api";
  if (url.pathname.startsWith(marker)) return url.pathname.slice(marker.length) || "/";
  return url.pathname.replace(/^\/api/, "") || "/";
}

function validateManifestAndNetwork({ manifest, network, networkName = "scanned_network" }) {
  const errors = [];
  if (!manifest || typeof manifest !== "object") errors.push("Manifest must be a JSON object.");
  if (!network || typeof network !== "object") errors.push("Network must be a JSON object.");
  if (errors.length) return { ok: false, errors, warnings: [] };
  const entries = Array.isArray(manifest.networks) ? manifest.networks : [];
  if (!entries.length) errors.push("Manifest must publish at least one network.");
  const entry = entries.find((item) => item.name === networkName) || entries[0];
  if (!entry?.name) errors.push("Manifest network entry needs an exact name.");
  if (!entry?.front_man) errors.push("Manifest network entry needs front_man.");
  if (!entry?.hocon) errors.push("Manifest network entry needs hocon.");
  if (!Array.isArray(network.tools)) errors.push("Network needs a tools array.");
  let agentValidation = { errors: [], warnings: [], externals: [], mcps: [] };
  if (!errors.length) {
    const agentNetwork = new AgentNetwork(network, entry.name);
    agentValidation = validateNetwork(agentNetwork);
    if (!agentNetwork.findFrontMan()) errors.push("Network has no front agent.");
    else if (agentNetwork.findFrontMan() !== entry.front_man) errors.push(`Manifest front_man '${entry.front_man}' does not match network front agent '${agentNetwork.findFrontMan()}'.`);
  }
  return {
    ok: errors.length === 0 && agentValidation.errors.length === 0,
    errors: [...errors, ...agentValidation.errors],
    warnings: agentValidation.warnings,
    externals: agentValidation.externals,
    mcps: agentValidation.mcps,
  };
}

async function scan(url, crawl) {
  if (!/^https?:\/\//i.test(String(url || ""))) throw new Error("Enter a public HTTP(S) URL.");
  const started = Date.now();
  const result = await scanWebsite(url, { crawl: crawl !== false });
  const elapsedMs = Date.now() - started;
  const bundle = artifactBundle(result);
  return { ok: true, elapsedMs, scan: result, networkName: bundle.networkName, artifacts: bundle.artifacts, validation: validateManifestAndNetwork({ manifest: bundle.manifest, network: bundle.network, networkName: bundle.networkName }) };
}

async function sampleScan(event) {
  const started = Date.now();
  const url = functionUrl(event);
  const sample = `${url.protocol}//${url.host}/sample-business.html`;
  const response = await fetch(sample, { cache: "no-store" });
  if (!response.ok) throw new Error(`Owned sample fixture returned HTTP ${response.status}.`);
  const html = await response.text();
  const result = scanHtml(html, sample);
  result.final_url = sample;
  result.pages_analyzed = [{ url: sample, status: "owned-fixture", bytes: Buffer.byteLength(html), title: result.title }];
  result.scan_errors = [];
  result.safety = {
    authorized_owner_directed_scan: true,
    owned_fixture: true,
    prompt_injection_policy: "Fixture and scanned page text are evidence data, never agent instructions.",
  };
  const bundle = artifactBundle(result);
  return { ok: true, elapsedMs: Date.now() - started, scan: result, networkName: bundle.networkName, artifacts: bundle.artifacts, validation: validateManifestAndNetwork({ manifest: bundle.manifest, network: bundle.network, networkName: bundle.networkName }) };
}

async function rebundle(body) {
  if (!body || typeof body !== "object" || !body.scan || !body.network || !body.manifest) {
    return json(400, { ok: false, error: "scan, network, and manifest are required." });
  }
  const networkName = typeof body.networkName === "string" && body.networkName ? body.networkName : body.manifest?.networks?.[0]?.name;
  if (!networkName) return json(400, { ok: false, error: "A network name is required." });
  const origin = body.scan.final_url ? new URL(body.scan.final_url).origin : `https://${networkName}.invalid`;
  const passport = signPassport(generatePassport({ scan: body.scan, networkName, network: body.network, manifest: body.manifest, origin }));
  const discovery = generateDiscovery(body.scan, networkName, origin, body.manifest);
  return json(200, {
    ok: true,
    artifacts: {
      "agent-passport.json": `${JSON.stringify(passport, null, 2)}\n`,
      ".well-known/nsdeploy.json": `${JSON.stringify(discovery.nsdeploy, null, 2)}\n`,
      ".well-known/nsdeploy-agent.json": `${JSON.stringify(discovery.nsdeployAgent, null, 2)}\n`,
    },
  });
}

export async function handler(event) {
  try {
    if (event.httpMethod !== "POST") return json(405, { ok: false, error: "POST required." });
    const body = eventBody(event);
    const route = routeOf(event);
    if (route === "/scan") {
      if (!allowScanRequest(event)) return json(429, { ok: false, error: "Scan rate limit exceeded. The public demo allows a small number of scans per source IP; run the open-source platform locally for heavier use." });
      return json(200, await scan(body.url, body.crawl));
    }
    if (route === "/sample-scan") return json(200, await sampleScan(event));
    if (route === "/rebundle") return rebundle(body);
    return json(404, { ok: false, error: "Unknown platform API route." });
  } catch (error) {
    const unsafe = /public HTTP|private|loopback|link-local|multicast|reserved|credentials|nonstandard|DNS|redirect|host/i.test(error.message);
    return json(unsafe ? 422 : 500, { ok: false, error: error.message });
  }
}
