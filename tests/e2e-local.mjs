// Optional browser conformance validation. It uses the repo's zero-dependency
// servers plus any locally installed Playwright package; it is intentionally
// separate from `npm test` so the core test suite stays dependency-free.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME_PATH || "/home/ubuntu/.local/bin/google-chrome";

function loadPlaywright() {
  try {
    return createRequire(import.meta.url)("playwright");
  } catch {
    try {
      return createRequire("/home/ubuntu/repos/p2p-father/miniapp/package.json")("playwright");
    } catch {
      throw new Error("Playwright is not installed. Run npm install --save-dev playwright or set up the development environment.");
    }
  }
}

async function up(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return response.ok;
  } catch {
    return false;
  }
}

async function waitFor(url, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await up(url)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT, stdio: options.quiet ? "ignore" : "inherit", ...options });
    child.on("exit", (code) => code === 0 ? resolve() : reject(new Error(`${command} exited ${code}`)));
  });
}

const children = [];
function spawnService(command, args) {
  const child = spawn(command, args, { cwd: ROOT, stdio: "ignore" });
  children.push(child);
  return child;
}
process.on("exit", () => children.forEach((child) => child.kill("SIGTERM")));

// Public deployment builds rewrite these generated artifacts for their exact
// Netlify origins. Rebuild the local federation first so this regression test
// is independent of whichever deployment artifacts happen to be in the tree.
await run(process.execPath, ["tools/build-demo.mjs"], { quiet: true });
await run(process.execPath, ["tools/build-mission-control.mjs"], { quiet: true });

if (!(await up("http://127.0.0.1:8080/"))) {
  spawnService(process.execPath, ["tools/start-demo.mjs"]);
}
await run(process.execPath, ["bin/agentify-scan.mjs", "platform/public/sample-business.html", "--out", "/tmp/lumen-agentic-export", "--origin", "http://127.0.0.1:8090", "--name", "lumen_loam_studio"], { quiet: true });
if (!(await up("http://127.0.0.1:8090/"))) {
  spawnService(process.execPath, ["tools/serve_site.mjs", "/tmp/lumen-agentic-export", "--port", "8090"]);
}
await Promise.all([
  waitFor("http://127.0.0.1:8080/"),
  waitFor("http://localhost:8081/"),
  waitFor("http://127.0.0.2:8082/"),
  waitFor("http://[::1]:8083/"),
  waitFor("http://127.0.0.1:8090/"),
]);

const { chromium } = loadPlaywright();
const browser = await chromium.launch({ headless: true, executablePath: CHROME });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on("console", (message) => { if (message.type() === "error" && !message.text().includes("404")) errors.push(message.text()); });
page.on("pageerror", (error) => errors.push(error.message));

// Required positive peer composition proof.
await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle", timeout: 30000 });
await page.locator("#use-example").click();
await page.locator("#ns-input").waitFor({ state: "visible", timeout: 20000 });
await page.locator("#ns-send").click();
let approvals = 0;
let finalText = "";
const start = Date.now();
while (Date.now() - start < 90000) {
  const consent = page.locator('.ns-consent-actions button[data-d="allow"]').first();
  if (await consent.count()) {
    await consent.click();
    approvals += 1;
    await page.waitForTimeout(350);
    continue;
  }
  const text = await page.locator("#ns-msgs").innerText().catch(() => "");
  if (/Visible total:|PEER_REFUSAL|could not gather/i.test(text)) {
    finalText = text;
    break;
  }
  await page.waitForTimeout(500);
}
await page.locator("#inspect-boundaries").click();
await page.waitForFunction(() => document.querySelectorAll(".boundary-card").length >= 3, null, { timeout: 20000 });
const federation = {
  approvals,
  total248: finalText.includes("Visible total: $248.00"),
  noWriteStatement: finalText.includes("No bakery preorder, hotel reservation, or event ticket was created"),
  boundaryGood: await page.locator(".boundary-card.good").count(),
  boundaryBad: await page.locator(".boundary-card.bad").count(),
};

// Generated form-to-action proof: schema preparation, explicit review payload,
// same-origin execution, idempotent receipt, and persistent demo outcome.
await page.goto("http://127.0.0.1:8090/", { waitUntil: "networkidle", timeout: 30000 });
await page.waitForFunction(() => window.agenticGenerated?.engine, null, { timeout: 15000 });
const writeProof = await page.evaluate(async () => {
  const engine = window.agenticGenerated.engine;
  const scope = { base: engine.top.base, network: engine.top.network.name };
  const catalog = engine.actions.catalog(scope);
  const action = catalog.find((entry) => entry.name === "reserve_workshop_seat");
  if (!action) return { error: "reserve_workshop_seat missing", catalog };
  const plan = engine.actions.prepare({ kind: "action", action: action.ref, arguments: { name: "Conformance Audit", email: "conformance@example.com", seats: 2 } });
  let reviewed = null;
  const receipts = await engine.actions.execute(plan, async (items) => { reviewed = items; return true; }, "committed-e2e-proof");
  return { catalog: catalog.map((entry) => ({ name: entry.name, effect: entry.effect, availability: entry.availability })), reviewed, receipts };
});

const receipt = writeProof.receipts?.[0];
const result = {
  federation,
  writeProof: {
    reviewedExactArguments: writeProof.reviewed?.[0]?.arguments?.seats === 2,
    effect: writeProof.reviewed?.[0]?.effect,
    receiptStatus: receipt?.status,
    businessOutcome: receipt?.result?.businessOutcome,
    persisted: receipt?.result?.evidence?.persisted,
    localOnly: writeProof.catalog?.every((entry) => entry.availability === "local-only"),
  },
  errors,
};
console.log(JSON.stringify(result, null, 2));
await browser.close();

const failures = [];
if (federation.approvals !== 3 || !federation.total248 || !federation.noWriteStatement || federation.boundaryGood !== 3 || federation.boundaryBad !== 0) failures.push("federation proof failed");
if (!result.writeProof.reviewedExactArguments || result.writeProof.effect !== "irreversible" || result.writeProof.receiptStatus !== "succeeded" || result.writeProof.businessOutcome !== "simulated_demo_write_recorded" || !result.writeProof.persisted || !result.writeProof.localOnly) failures.push("generated write proof failed");
if (errors.length) failures.push("browser console errors");
if (failures.length) throw new Error(failures.join("; "));
