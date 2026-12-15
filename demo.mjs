// End-to-end demo: three subjects, two relying parties, scoped consent,
// signed yes/no receipts, a denial, a revocation, and the traction proof.
// All people below are fictional demo data. Run: npm run demo
import { ConsentLedger } from "./src/agent.mjs";
import { verifyPayload } from "./src/vault.mjs";

const cl = new ConsentLedger();
const line = (s = "") => console.log(s);
line("=== ConsentLedger Agent — demo (fictional subjects) ===");
line(`Agent DID: ${cl.agent.did}`);
line();

// Subjects seal sensitive facts. The agent never stores them in plaintext.
const amara = cl.registerSubject(
  { ageYears: 34, residencyCountry: "SG", incomeUsd: 92000, accredited: true, student: false, yearsExperience: 9 },
  "amara-demo-passphrase",
);
const ben = cl.registerSubject(
  { ageYears: 21, residencyCountry: "DE", incomeUsd: 14000, accredited: false, student: true, yearsExperience: 1 },
  "ben-demo-passphrase",
);
const chen = cl.registerSubject(
  { ageYears: 67, residencyCountry: "CN", incomeUsd: 38000, accredited: false, student: false, yearsExperience: 40 },
  "chen-demo-passphrase",
);
for (const [name, s] of [["Amara", amara], ["Ben", ben], ["Chen", chen]]) {
  line(`${name} registered  ${s.subjectDid}  sealed fields: ${s.factKeys.join(", ")}`);
}
line();

// A grant program and a marketplace each get narrow, expiring delegation.
const grantProgram = "did:cl:relying-party-grant-program";
const marketplace = "did:cl:relying-party-marketplace";
const g1 = cl.grant({
  subjectDid: ben.subjectDid, granteeDid: grantProgram,
  scopes: ["age.adult", "student.yes", "income.atMost"], ttlMinutes: 60, maxUses: 5,
});
const g2 = cl.grant({
  subjectDid: amara.subjectDid, granteeDid: marketplace,
  scopes: ["accredited.yes", "residency.in"], ttlMinutes: 60, maxUses: 5,
});
const g3 = cl.grant({
  subjectDid: chen.subjectDid, granteeDid: grantProgram,
  scopes: ["age.senior", "experience.atLeast"], ttlMinutes: 60, maxUses: 5,
});
line(`Grants issued: ${g1.grantId}, ${g2.grantId}, ${g3.grantId} (scoped + expiring + use-budgeted)`);
line();

function ask(label, args) {
  const r = cl.ask(args);
  if (!r.ok) {
    line(`✗ ${label} -> DENIED (${r.reason})`);
    return r;
  }
  const { receipt } = r;
  const { signature, auditSeq, auditHash, ...signedBody } = receipt;
  const valid = verifyPayload(cl.agent.publicKeyPem, JSON.stringify(signedBody), signature);
  line(`✓ ${label} -> ${receipt.answer ? "YES" : "NO"}  receipt ${receipt.receiptId}  signature ${valid ? "valid" : "INVALID"}  audit #${auditSeq}`);
  return r;
}

ask("Grant program: Ben adult?", { grantId: g1.grantId, scope: "age.adult" });
ask("Grant program: Ben student?", { grantId: g1.grantId, scope: "student.yes" });
ask("Grant program: Ben income ≤ $30k (need-based)?", { grantId: g1.grantId, scope: "income.atMost", params: { usd: 30000 } });
ask("Marketplace: Amara accredited?", { grantId: g2.grantId, scope: "accredited.yes" });
ask("Marketplace: Amara resident in SG/MY?", { grantId: g2.grantId, scope: "residency.in", params: { countries: ["SG", "MY"] } });
ask("Grant program: Chen senior?", { grantId: g3.grantId, scope: "age.senior" });
ask("Grant program: Chen 30+ yrs experience?", { grantId: g3.grantId, scope: "experience.atLeast", params: { years: 30 } });
line();

// Scope enforcement: the marketplace was never delegated income access.
ask("Marketplace tries Amara income ≥ $50k (not delegated)", { grantId: g2.grantId, scope: "income.atLeast", params: { usd: 50000 } });
// Revocation is immediate.
cl.revoke(g2.grantId);
ask("Marketplace asks again after Amara revokes", { grantId: g2.grantId, scope: "accredited.yes" });
line();

line("=== What a database dump would show (ciphertext only) ===");
const sealed = cl.subjects.get(amara.subjectDid).vault.exportSealed();
line(`Amara vault export: iv=${sealed.iv.slice(0, 16)}… tag=${sealed.tag.slice(0, 16)}… ct=${sealed.ct.slice(0, 32)}…`);
line();

line("=== Traction proof (signed, no personal data) ===");
line(JSON.stringify(cl.tractionProof(), null, 2));
