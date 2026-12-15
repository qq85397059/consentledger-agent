// ConsentLedger core primitives.
//
// Design mirrors the Terminal 3 ADK model (docs.terminal3.io/developers/adk):
//   - every subject/agent is identified by an opaque DID
//   - sensitive facts live in a private, encrypted map — never in plaintext
//     outside the vault boundary
//   - agents act only on delegated, scoped, expiring grants
//   - answers leave the vault as yes/no receipts, never as raw values
//   - every action is appended to a signed, hash-chained audit ledger
//
// Local mode implements that boundary with AES-256-GCM + Ed25519 so the
// product runs anywhere with zero credentials. When a Terminal 3 API key is
// present, src/t3-adapter.mjs performs the same flow against T3N, where the
// boundary is a hardware TEE instead of this process.

import {
  createCipheriv, createDecipheriv, createHash, generateKeyPairSync,
  randomBytes, scryptSync, sign as edSign, verify as edVerify,
} from "node:crypto";

const b64u = (buf) => Buffer.from(buf).toString("base64url");
export const sha256hex = (s) => createHash("sha256").update(s).digest("hex");

/** Opaque subject/agent identifier, did:cl:… (local) — T3N mints did:t3n:… */
export function mintDid(label = "") {
  return `did:cl:${b64u(randomBytes(18))}${label ? "" : ""}`;
}

/** Ed25519 identity used to sign receipts and audit entries. */
export function mintIdentity() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    did: mintDid(),
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  };
}

export function signPayload(identity, payload) {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload);
  return b64u(edSign(null, Buffer.from(body), identity.privateKeyPem));
}

export function verifyPayload(publicKeyPem, payload, signatureB64u) {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload);
  try {
    return edVerify(null, Buffer.from(body), publicKeyPem, Buffer.from(signatureB64u, "base64url"));
  } catch {
    return false;
  }
}

/**
 * Encrypted private fact map for one subject.
 * Facts are sealed with a passphrase-derived AES-256-GCM key; the plaintext
 * exists only inside `withFacts`, i.e. inside the vault boundary.
 */
export class FactVault {
  #sealed = null;
  #key;

  constructor(passphrase) {
    if (!passphrase || passphrase.length < 8) {
      throw new Error("vault passphrase must be at least 8 characters");
    }
    this.salt = randomBytes(16);
    this.#key = scryptSync(passphrase, this.salt, 32);
  }

  seal(facts) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.#key, iv);
    const ct = Buffer.concat([cipher.update(JSON.stringify(facts), "utf8"), cipher.final()]);
    this.#sealed = { iv: b64u(iv), tag: b64u(cipher.getAuthTag()), ct: b64u(ct) };
    return { sealed: true, bytes: ct.length, factKeys: Object.keys(facts).sort() };
  }

  /** Run `fn(facts)` inside the boundary. Only fn's return value leaves. */
  withFacts(fn) {
    if (!this.#sealed) throw new Error("vault is empty — seal facts first");
    const decipher = createDecipheriv("aes-256-gcm", this.#key, Buffer.from(this.#sealed.iv, "base64url"));
    decipher.setAuthTag(Buffer.from(this.#sealed.tag, "base64url"));
    const pt = Buffer.concat([
      decipher.update(Buffer.from(this.#sealed.ct, "base64url")),
      decipher.final(),
    ]);
    const facts = JSON.parse(pt.toString("utf8"));
    return fn(facts);
  }

  /** What an outsider (or a database dump) sees: ciphertext only. */
  exportSealed() {
    return this.#sealed ? { ...this.#sealed, salt: b64u(this.salt) } : null;
  }
}

/**
 * Append-only, hash-chained audit ledger. Each entry commits to the previous
 * entry's hash and is signed by the agent identity, so tampering with any
 * historical row breaks verification of the whole chain.
 */
export class AuditLedger {
  #entries = [];

  constructor(identity) {
    this.identity = identity;
  }

  append(type, data) {
    const prevHash = this.#entries.length ? this.#entries[this.#entries.length - 1].hash : "genesis";
    const entry = {
      seq: this.#entries.length + 1,
      ts: new Date().toISOString(),
      type,
      data,
      prevHash,
    };
    entry.hash = sha256hex(JSON.stringify(entry));
    entry.signature = signPayload(this.identity, entry.hash);
    this.#entries.push(entry);
    return entry;
  }

  entries() {
    return this.#entries.map((e) => ({ ...e, data: { ...e.data } }));
  }

  head() {
    return this.#entries.length ? this.#entries[this.#entries.length - 1].hash : "genesis";
  }

  verify() {
    let prevHash = "genesis";
    for (const e of this.#entries) {
      const { hash, signature, ...unsigned } = e;
      if (e.prevHash !== prevHash) return { ok: false, atSeq: e.seq, reason: "prevHash mismatch" };
      if (sha256hex(JSON.stringify(unsigned)) !== hash) return { ok: false, atSeq: e.seq, reason: "hash mismatch" };
      if (!verifyPayload(this.identity.publicKeyPem, hash, signature)) {
        return { ok: false, atSeq: e.seq, reason: "bad signature" };
      }
      prevHash = hash;
    }
    return { ok: true, entries: this.#entries.length, head: this.head() };
  }
}
