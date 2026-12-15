import { createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";

export function canonicalize(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((entry) => canonicalize(entry)).join(",")}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(",")}}`;
}

function base64url(buffer) {
  return Buffer.from(buffer).toString("base64url");
}

export function generatePassportKeyPair() {
  return generateKeyPairSync("ec", { namedCurve: "prime256v1" });
}

export function signPassport(passport, keyPair = generatePassportKeyPair()) {
  const unsigned = structuredClone(passport);
  delete unsigned.proof;
  const payload = canonicalize(unsigned);
  const signature = sign("sha256", Buffer.from(payload), { key: keyPair.privateKey, dsaEncoding: "ieee-p1363" });
  return {
    ...unsigned,
    proof: {
      type: "EcdsaSecp256r1Signature2026",
      created: new Date().toISOString(),
      proofPurpose: "artifact_integrity_self_attestation",
      verificationMethod: {
        type: "JsonWebKey2020",
        publicKeyJwk: keyPair.publicKey.export({ format: "jwk" }),
      },
      signatureValue: base64url(signature),
      canonicalization: "sorted-json-keys/1",
    },
  };
}

export function verifyPassportProof(passport) {
  const proof = passport?.proof;
  if (!proof?.verificationMethod?.publicKeyJwk || !proof.signatureValue) return { ok: false, reason: "missing proof" };
  const unsigned = structuredClone(passport);
  delete unsigned.proof;
  try {
    const publicKey = createPublicKeyNeedsImport(proof.verificationMethod.publicKeyJwk);
    const ok = verify("sha256", Buffer.from(canonicalize(unsigned)), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(proof.signatureValue, "base64url"));
    return { ok, reason: ok ? "signature valid" : "signature invalid" };
  } catch (error) {
    return { ok: false, reason: error.message };
  }
}

function createPublicKeyNeedsImport(jwk) {
  return createPublicKey({ key: jwk, format: "jwk" });
}
