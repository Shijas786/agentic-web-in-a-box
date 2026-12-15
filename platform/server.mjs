import http from "node:http";
import { appendFile, readFile, realpath, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { artifactBundle } from "../src/artifact-factory.mjs";
import { scanWebsite } from "../src/website-intel.mjs";
import { scanHtml, generateDiscovery, generatePassport } from "../src/scanner.mjs";
import { signPassport } from "../src/passport-proof.mjs";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "platform", "public");
const scanRateWindows = new Map();
const demoWrites = new Map();

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const PLATFORM_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

function send(res, status, body, headers = {}) {
  const data = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    "content-type": typeof body === "object" && !Buffer.isBuffer(body) ? "application/json; charset=utf-8" : "text/plain; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": PLATFORM_CSP,
    "referrer-policy": "no-referrer",
    "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=()",
    ...headers,
  });
  res.end(data);
}

function allowScanRequest(req) {
  const now = Date.now();
  // Raw X-Forwarded-For is client-controlled. Trust it only when the operator
  // explicitly declares that the deployment proxy overwrites it; otherwise a
  // shared proxy address is rate-limited, which is strict but fail-closed.
  const trustProxy = process.env.AGENTIC_TRUST_PROXY === "true";
  const forwarded = trustProxy ? String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() : "";
  const key = forwarded || req.socket.remoteAddress || "unknown";
  const windowMs = 10 * 60 * 1000;
  const limit = 12;
  if (scanRateWindows.size > 5000) scanRateWindows.delete(scanRateWindows.keys().next().value);
  const recent = (scanRateWindows.get(key) || []).filter((time) => now - time < windowMs);
  if (recent.length >= limit) {
    scanRateWindows.set(key, recent);
    return false;
  }
  recent.push(now);
  scanRateWindows.set(key, recent);
  return true;
}

async function readJson(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 2_000_000) throw new Error("Request body too large.");
  }
  try {
    return JSON.parse(body || "{}");
  } catch {
    throw new Error("Expected a JSON request body.");
  }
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

function requestOrigin(req) {
  const proto = req.headers["x-forwarded-proto"] || "http";
  const host = req.headers.host || "127.0.0.1:8099";
  return `${proto}://${host}`;
}

async function sampleScan(req, res) {
  const html = await readFile(path.join(PUBLIC, "sample-business.html"), "utf8");
  const scan = scanHtml(html, "owned-fixture:lumen-and-loam");
  scan.final_url = `${requestOrigin(req)}/sample-business.html`;
  scan.pages = [{ url: scan.final_url, title: scan.title, depth: 0 }];
  scan.extraction_mode = "owned_fixture";
  scan.fixture_note = "Local owned sample business fixture; no network scan or third-party content used.";
  const bundle = artifactBundle(scan, { origin: new URL(scan.final_url).origin });
  send(res, 200, {
    ok: true,
    elapsedMs: 1,
    scan,
    networkName: bundle.networkName,
    artifacts: bundle.artifacts,
    validation: validateManifestAndNetwork({ manifest: bundle.manifest, network: bundle.network, networkName: bundle.networkName }),
  });
}

async function rebundleArtifacts(req, res) {
  try {
    const input = await readJson(req);
    const networkName = String(input.networkName || "scanned_network");
    const scan = input.scan;
    const network = typeof input.network === "string" ? JSON.parse(input.network) : input.network;
    const manifest = typeof input.manifest === "string" ? JSON.parse(input.manifest) : input.manifest;
    if (!scan || !network || !manifest) return send(res, 400, { ok: false, error: "scan, network and manifest are required." });
    const origin = scan.final_url ? new URL(scan.final_url).origin : "http://localhost:8080";
    const passport = signPassport(generatePassport({ scan, networkName, network, manifest, origin }));
    const discovery = generateDiscovery(scan, networkName, origin, manifest);
    send(res, 200, {
      ok: true,
      artifacts: {
        "agent-passport.json": `${JSON.stringify(passport, null, 2)}\n`,
        ".well-known/nsdeploy.json": `${JSON.stringify(discovery.nsdeploy, null, 2)}\n`,
        ".well-known/nsdeploy-agent.json": `${JSON.stringify(discovery.nsdeployAgent, null, 2)}\n`,
      },
    });
  } catch (error) {
    send(res, 400, { ok: false, error: error.message });
  }
}

async function readBody(req, limit = 16384) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > limit) throw new Error("Demo form payload too large.");
  }
  return body;
}

function stablePayloadHash(params) {
  const entries = [...params.entries()].filter(([key]) => key !== "agentic_request_id").sort();
  return createHash("sha256").update(JSON.stringify(entries)).digest("hex");
}

async function demoWrite(req, res, pathname) {
  const specs = {
    "/reserve-workshop": { kind: "workshop_seat", prefix: "WS", required: ["name", "email", "seats"] },
    "/book-consultation": { kind: "design_consultation", prefix: "DC", required: ["name", "email", "service", "date"] },
    "/contact": { kind: "contact_message", prefix: "CM", required: ["email", "message"] },
  };
  const spec = specs[pathname];
  if (!spec || req.method !== "POST") return false;
  try {
    const params = new URLSearchParams(await readBody(req));
    const missing = spec.required.filter((key) => !String(params.get(key) || "").trim());
    if (missing.length) throw new Error(`Missing required fields: ${missing.join(", ")}`);
    const email = String(params.get("email") || "");
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("A valid email address is required.");
    if (pathname === "/reserve-workshop") {
      const seats = Number(params.get("seats"));
      if (!Number.isInteger(seats) || seats < 1 || seats > 4) throw new Error("Seats must be an integer from 1 to 4.");
    }
    if (pathname === "/book-consultation" && !/^20\d{2}-\d{2}-\d{2}$/.test(String(params.get("date") || ""))) throw new Error("Date must use YYYY-MM-DD.");
    const idempotencyKey = String(params.get("agentic_request_id") || "");
    if (idempotencyKey && demoWrites.has(idempotencyKey)) {
      return send(res, 200, { ...demoWrites.get(idempotencyKey), idempotentReplay: true }), true;
    }
    const payloadHash = stablePayloadHash(params);
    const receipt = {
      ok: true,
      receiptId: `${spec.prefix}-${payloadHash.slice(0, 10).toUpperCase()}`,
      businessOutcome: "simulated_demo_write_recorded",
      kind: spec.kind,
      payloadHash,
      persisted: true,
      note: "Demo write endpoint persisted a receipt without storing personal payload fields.",
      createdAt: new Date().toISOString(),
    };
    if (idempotencyKey) {
      if (demoWrites.size > 1000) demoWrites.delete(demoWrites.keys().next().value);
      demoWrites.set(idempotencyKey, receipt);
    }
    await appendFile(path.join(ROOT, ".agentic-demo-write-log.jsonl"), `${JSON.stringify(receipt)}\n`);
    send(res, 200, receipt);
  } catch (error) {
    send(res, 422, { ok: false, error: error.message });
  }
  return true;
}

async function handleApi(req, res, pathname) {
  if (pathname === "/api/sample-scan" && req.method === "POST") {
    await sampleScan(req, res);
    return true;
  }
  if (pathname === "/api/rebundle" && req.method === "POST") {
    await rebundleArtifacts(req, res);
    return true;
  }
  if (pathname === "/api/scan" && req.method === "POST") {
    if (!allowScanRequest(req)) {
      send(res, 429, { ok: false, error: "Scan rate limit reached. Use the owned sample fixture or retry later." });
      return true;
    }
    const input = await readJson(req);
    if (!input.url || typeof input.url !== "string") return send(res, 400, { ok: false, error: "url is required." });
    const started = Date.now();
    try {
      const scan = await scanWebsite(input.url, { crawl: input.crawl !== false, maxPages: 3 });
      const bundle = artifactBundle(scan, { origin: new URL(scan.final_url || input.url).origin });
      send(res, 200, {
        ok: true,
        elapsedMs: Date.now() - started,
        scan,
        networkName: bundle.networkName,
        artifacts: bundle.artifacts,
        validation: validateManifestAndNetwork({ manifest: bundle.manifest, network: bundle.network, networkName: bundle.networkName }),
      });
    } catch (error) {
      send(res, 422, { ok: false, error: error.message, elapsedMs: Date.now() - started });
    }
    return true;
  }
  if (pathname === "/api/validate" && req.method === "POST") {
    try {
      const input = await readJson(req);
      const manifest = typeof input.manifest === "string" ? JSON.parse(input.manifest) : input.manifest;
      const network = typeof input.network === "string" ? JSON.parse(input.network) : input.network;
      send(res, 200, validateManifestAndNetwork({ manifest, network, networkName: input.networkName }));
    } catch (error) {
      send(res, 400, { ok: false, errors: [error.message], warnings: [] });
    }
    return true;
  }
  if (pathname === "/api/health") {
    send(res, 200, { ok: true, service: "agentic-web-in-a-box", version: "0.1.0" });
    return true;
  }
  return false;
}

async function serveStatic(req, res, pathname) {
  const root = await realpath(PUBLIC);
  const target = path.resolve(root, `.${pathname}`);
  if (!(target === root || target.startsWith(`${root}${path.sep}`))) return send(res, 403, "Forbidden");
  let file = target;
  try {
    const info = await stat(file);
    if (info.isDirectory()) file = path.join(file, "index.html");
  } catch {
    file = path.join(root, "index.html");
  }
  try {
    const body = await readFile(file);
    send(res, 200, body, { "content-type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream" });
  } catch {
    send(res, 404, "Not found");
  }
}

export function createPlatformServer() {
  return http.createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, "http://localhost").pathname;
      if (await handleApi(req, res, pathname)) return;
      if (await demoWrite(req, res, pathname)) return;
      if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed");
      await serveStatic(req, res, pathname);
    } catch (error) {
      console.error(error);
      if (!res.headersSent) send(res, 500, { ok: false, error: "Internal server error." });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8099);
  const host = process.env.HOST || "127.0.0.1";
  const server = createPlatformServer();
  server.listen(port, host, () => {
    console.log(`Agentic Web in a Box platform: http://${host}:${server.address().port}/`);
  });
}
