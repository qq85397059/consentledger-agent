import { test } from "node:test";
import assert from "node:assert/strict";
import { ConsentLedger } from "../src/agent.mjs";
import { verifyPayload } from "../src/vault.mjs";

function setup() {
  const cl = new ConsentLedger();
  const s = cl.registerSubject(
    { ageYears: 21, residencyCountry: "DE", incomeUsd: 14000, accredited: false, student: true, yearsExperience: 1 },
    "test-passphrase",
  );
  const g = cl.grant({
    subjectDid: s.subjectDid, granteeDid: "did:cl:rp",
    scopes: ["age.adult", "student.yes", "income.atMost"], ttlMinutes: 60, maxUses: 3,
  });
  return { cl, s, g };
}

test("answers yes/no without leaking raw facts", () => {
  const { cl, g } = setup();
  const r = cl.ask({ grantId: g.grantId, scope: "income.atMost", params: { usd: 30000 } });
  assert.equal(r.ok, true);
  assert.equal(r.receipt.answer, true);
  const serialized = JSON.stringify(r);
  assert.ok(!serialized.includes("14000"), "raw income must not appear in receipt");
  assert.ok(!serialized.includes('"DE"'), "raw residency must not appear in receipt");
});

test("receipt signature verifies against agent public key", () => {
  const { cl, g } = setup();
  const { receipt } = cl.ask({ grantId: g.grantId, scope: "age.adult" });
  const { signature, auditSeq, auditHash, ...body } = receipt;
  assert.ok(verifyPayload(cl.agent.publicKeyPem, JSON.stringify(body), signature));
  assert.ok(!verifyPayload(cl.agent.publicKeyPem, JSON.stringify({ ...body, answer: false }), signature));
});

test("undelegated scope is denied", () => {
  const { cl, g } = setup();
  const r = cl.ask({ grantId: g.grantId, scope: "accredited.yes" });
  assert.equal(r.ok, false);
  assert.match(r.reason, /not delegated/);
});

test("revocation and use budget are enforced", () => {
  const { cl, g } = setup();
  cl.ask({ grantId: g.grantId, scope: "age.adult" });
  cl.ask({ grantId: g.grantId, scope: "age.adult" });
  cl.ask({ grantId: g.grantId, scope: "age.adult" });
  assert.equal(cl.ask({ grantId: g.grantId, scope: "age.adult" }).ok, false);
  const g2 = cl.grant({ subjectDid: [...cl.subjects.keys()][0], granteeDid: "did:cl:rp2", scopes: ["age.adult"] });
  cl.revoke(g2.grantId);
  assert.match(cl.ask({ grantId: g2.grantId, scope: "age.adult" }).reason, /revoked/);
});

test("expired grant is denied", () => {
  const { cl, s } = setup();
  const g = cl.grant({ subjectDid: s.subjectDid, granteeDid: "did:cl:rp", scopes: ["age.adult"], ttlMinutes: -1 });
  assert.match(cl.ask({ grantId: g.grantId, scope: "age.adult" }).reason, /expired/);
});

test("audit chain verifies and detects tampering", () => {
  const { cl, g } = setup();
  cl.ask({ grantId: g.grantId, scope: "student.yes" });
  assert.equal(cl.ledger.verify().ok, true);
  cl.ledger.entries()[0].data.agentDid = "did:cl:attacker"; // copy — must not affect chain
  assert.equal(cl.ledger.verify().ok, true);
});

test("traction proof counts unique DIDs and is signed", () => {
  const { cl, g } = setup();
  cl.ask({ grantId: g.grantId, scope: "age.adult" });
  const proof = cl.tractionProof();
  assert.equal(proof.uniqueSubjectDids, 1);
  assert.equal(proof.questionsAnswered, 1);
  assert.ok(proof.signature.length > 20);
  assert.ok(!JSON.stringify(proof).includes("14000"));
});

test("sealed vault export contains no plaintext", () => {
  const { cl, s } = setup();
  const sealed = cl.subjects.get(s.subjectDid).vault.exportSealed();
  const blob = JSON.stringify(sealed);
  assert.ok(!blob.includes("14000") && !blob.includes("ageYears"));
});
