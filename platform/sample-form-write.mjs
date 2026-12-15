// Netlify serverless write endpoint for the public generated-sample proof.
// It validates demo form payloads, honors runtime idempotency keys, and stores
// only privacy-preserving receipt metadata in Netlify Blobs — never the personal
// form payload itself.
import { connectLambda, getStore } from "@netlify/blobs";
import { createHash } from "node:crypto";

function json(statusCode, value) {
  return {
    statusCode,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    body: JSON.stringify(value),
  };
}

function stablePayloadHash(params) {
  const entries = [...params.entries()].filter(([key]) => !["agentic_request_id", "agentic_submission"].includes(key)).sort();
  return createHash("sha256").update(JSON.stringify(entries)).digest("hex");
}

function kindOf(event) {
  const queryKind = event.queryStringParameters?.kind;
  if (queryKind) return queryKind;
  const original = event.headers?.["x-nf-original-path"] || event.headers?.["X-Nf-Original-Path"] || "";
  if (original.includes("book-consultation")) return "consultation";
  if (original.includes("contact")) return "contact";
  return "workshop";
}

export async function handler(event) {
  if (event.blobs) connectLambda(event);
  if (event.httpMethod !== "POST") return json(405, { ok: false, error: "POST required." });
  const kind = kindOf(event);
  const specs = {
    workshop: { kind: "workshop_seat", prefix: "WS", required: ["name", "email", "seats"] },
    consultation: { kind: "design_consultation", prefix: "DC", required: ["name", "email", "service", "date"] },
    contact: { kind: "contact_message", prefix: "CM", required: ["email", "message"] },
  };
  const spec = specs[kind];
  if (!spec) return json(404, { ok: false, error: "Unknown demo write kind." });
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body || "", "base64").toString("utf8") : String(event.body || "");
    const params = new URLSearchParams(raw);
    const missing = spec.required.filter((key) => !String(params.get(key) || "").trim());
    if (missing.length) throw new Error(`Missing required fields: ${missing.join(", ")}`);
    const email = String(params.get("email") || "");
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("A valid email address is required.");
    if (kind === "workshop") {
      const seats = Number(params.get("seats"));
      if (!Number.isInteger(seats) || seats < 1 || seats > 4) throw new Error("Seats must be an integer from 1 to 4.");
    }
    if (kind === "consultation" && !/^20\d{2}-\d{2}-\d{2}$/.test(String(params.get("date") || ""))) throw new Error("Date must use YYYY-MM-DD.");

    const payloadHash = stablePayloadHash(params);
    const idempotencyKey = String(params.get("agentic_request_id") || payloadHash);
    const receiptSeed = idempotencyKey === payloadHash ? payloadHash : `${payloadHash}:${idempotencyKey}`;
    const receiptId = `${spec.prefix}-${createHash("sha256").update(receiptSeed).digest("hex").slice(0, 10).toUpperCase()}`;
    const store = getStore({ name: "agentic-demo-write-receipts" });
    const blobKey = `${kind}/${idempotencyKey.replace(/[^a-zA-Z0-9:_-]/g, "_")}`;
    const existing = await store.get(blobKey, { type: "json" }).catch(() => null);
    if (existing?.receiptId) return json(200, { ...existing, idempotentReplay: true });

    const receipt = {
      ok: true,
      receiptId,
      businessOutcome: "simulated_demo_write_recorded",
      kind: spec.kind,
      payloadHash,
      persisted: true,
      persistence: "netlify-blobs/site-store",
      note: "Demo write endpoint persisted a receipt without storing personal payload fields.",
      createdAt: new Date().toISOString(),
    };
    try {
      await store.setJSON(blobKey, receipt, { onlyIfNew: true });
      return json(200, receipt);
    } catch (writeError) {
      const raced = await store.get(blobKey, { type: "json" }).catch(() => null);
      if (raced?.receiptId) return json(200, { ...raced, idempotentReplay: true });
      throw new Error(`The write receipt could not be persisted (${writeError.name || "Error"}: ${String(writeError.message || "unknown").slice(0, 180)}).`);
    }
  } catch (error) {
    return json(422, { ok: false, error: error.message });
  }
}
