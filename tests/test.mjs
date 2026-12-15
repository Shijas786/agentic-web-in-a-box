import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { scanHtml, generateNetwork, generateManifest } from "../src/scanner.mjs";
import { artifactBundle } from "../src/artifact-factory.mjs";
import { assertPublicHttpUrl } from "../src/safe-fetch.mjs";
import { signPassport, verifyPassportProof } from "../src/passport-proof.mjs";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";

test("scanner extracts only evidence-backed static capabilities", () => {
  const html = `<html><head><title>Test Inn</title><meta name="description" content="Rooms and bookings"></head><body>
    <h1>Test Inn</h1><a href="/book">Book now</a><form action="/book" method="post"><input name="date" required></form>
  </body></html>`;
  const scan = scanHtml(html, "fixture");
  assert.equal(scan.title, "Test Inn");
  assert.ok(scan.capabilities.some((cap) => cap.id === "appointment"));
  assert.ok(scan.capabilities.every((cap) => cap.evidence.length > 0));
});

test("generated network and manifest pass the copied runtime validator", () => {
  const scan = scanHtml("<title>Bakery</title><h1>Bakery</h1>", "fixture");
  const network = generateNetwork(scan, "test_bakery");
  const manifest = generateManifest(scan, "test_bakery");
  const errors = validateNetwork(new AgentNetwork(network, "site_assistant"));
  assert.deepEqual(errors.errors, []);
  assert.equal(manifest.networks[0].name, "test_bakery");
});

test("artifact factory escapes untrusted website copy in generated HTML", () => {
  const scan = scanHtml(`<title>Safe title</title><h1>X</h1>`, "fixture");
  scan.title = `<img src=x onerror=alert(1)>`;
  scan.description = `<script>alert(1)</script>`;
  const bundle = artifactBundle(scan, { origin: "http://localhost:8090", networkName: "escape_test" });
  assert.ok(bundle.artifacts["index.html"].includes("&lt;img"));
  assert.ok(!bundle.artifacts["index.html"].includes("<img src=x"));
});

test("public SSRF guard rejects loopback and non-http URLs", async () => {
  await assert.rejects(() => assertPublicHttpUrl("http://127.0.0.1:8080/"));
  await assert.rejects(() => assertPublicHttpUrl("http://[::ffff:127.0.0.1]/"));
  await assert.rejects(() => assertPublicHttpUrl("file:///etc/passwd"));
});

test("agent passport signatures verify and fail closed after tampering", () => {
  const passport = signPassport({ subject: { network: "signed_test" }, artifact_integrity: { network_json_sha256: "abc" } });
  assert.equal(verifyPassportProof(passport).ok, true);
  const tampered = structuredClone(passport);
  tampered.subject.network = "tampered";
  assert.equal(verifyPassportProof(tampered).ok, false);
});

test("demo peer networks pass validation", async () => {
  for (const [file, front] of [
    ["demo/sites/bakery/golden_crust_bakery.network.json", "bakery_assistant"],
    ["demo/sites/hotel/harborlight_hotel.network.json", "hotel_assistant"],
    ["demo/sites/event/marrow_point_events.network.json", "events_assistant"],
    ["demo/mission-control/weekend_mission_control.network.json", "weekend_concierge"],
  ]) {
    const network = JSON.parse(await readFile(new URL(`../${file}`, import.meta.url), "utf8"));
    assert.deepEqual(validateNetwork(new AgentNetwork(network, front)).errors, [], file);
  }
});
