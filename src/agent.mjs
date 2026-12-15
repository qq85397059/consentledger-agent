// ConsentLedger agent: scoped-consent eligibility answers over sealed facts.
//
// A relying party (grant program, marketplace, employer, DAO…) never receives
// a subject's raw age / residency / income / accreditation. It asks a catalog
// question; the agent checks the subject's delegation grant (scope + expiry +
// remaining uses), evaluates the predicate inside the vault boundary, and
// returns a signed yes/no receipt. Every step lands in the audit ledger, and
// the analytics export is the traction proof the Terminal 3 grant asks for
// (unique DIDs + actions, mirroring T3 credits consumed across unique DIDs).

import { AuditLedger, FactVault, mintDid, mintIdentity, signPayload } from "./vault.mjs";

/** Question catalog: scope -> predicate over sealed facts. Answer is boolean. */
export const QUESTIONS = {
  "age.adult": {
    label: "Is the subject 18 or older?",
    ask: (f) => typeof f.ageYears === "number" && f.ageYears >= 18,
  },
  "age.senior": {
    label: "Is the subject 65 or older?",
    ask: (f) => typeof f.ageYears === "number" && f.ageYears >= 65,
  },
  "residency.in": {
    label: "Does the subject reside in one of the allowed countries? (params.countries)",
    ask: (f, p = {}) => Array.isArray(p.countries) && p.countries.includes(f.residencyCountry),
  },
  "income.atLeast": {
    label: "Is annual income at least params.usd?",
    ask: (f, p = {}) => typeof f.incomeUsd === "number" && typeof p.usd === "number" && f.incomeUsd >= p.usd,
  },
  "income.atMost": {
    label: "Is annual income at most params.usd? (e.g. need-based programs)",
    ask: (f, p = {}) => typeof f.incomeUsd === "number" && typeof p.usd === "number" && f.incomeUsd <= p.usd,
  },
  "accredited.yes": {
    label: "Is the subject an accredited investor?",
    ask: (f) => f.accredited === true,
  },
  "student.yes": {
    label: "Is the subject currently a student?",
    ask: (f) => f.student === true,
  },
  "experience.atLeast": {
    label: "Does the subject have at least params.years of experience?",
    ask: (f, p = {}) => typeof f.yearsExperience === "number" && typeof p.years === "number" && f.yearsExperience >= p.years,
  },
};

export class ConsentLedger {
  constructor() {
    this.agent = mintIdentity(); // the agent's own verifiable identity
    this.ledger = new AuditLedger(this.agent);
    this.subjects = new Map(); // did -> { vault, factKeys, createdAt }
    this.grants = new Map(); // grantId -> grant
    this.stats = { questions: 0, yes: 0, no: 0, denied: 0, byScope: {} };
    this.ledger.append("agent.boot", { agentDid: this.agent.did, mode: "local-vault" });
  }

  /** Register a subject: mint a DID, seal their facts. Raw facts are not kept. */
  registerSubject(facts, passphrase) {
    const did = mintDid();
    const vault = new FactVault(passphrase);
    const sealed = vault.seal(facts);
    this.subjects.set(did, { vault, factKeys: sealed.factKeys, createdAt: new Date().toISOString() });
    this.ledger.append("subject.register", { subjectDid: did, factKeys: sealed.factKeys });
    return { subjectDid: did, factKeys: sealed.factKeys };
  }

  /**
   * Subject delegates to a relying party: specific question scopes only,
   * with an expiry and a use budget. No grant, no answer — mirroring T3
   * member delegation ("no grant, no access").
   */
  grant({ subjectDid, granteeDid, scopes, ttlMinutes = 60, maxUses = 10 }) {
    if (!this.subjects.has(subjectDid)) throw new Error(`unknown subject ${subjectDid}`);
    for (const s of scopes) if (!QUESTIONS[s]) throw new Error(`unknown scope ${s}`);
    const grant = {
      grantId: `grant_${this.grants.size + 1}_${Date.now().toString(36)}`,
      subjectDid, granteeDid, scopes: [...scopes],
      expiresAt: new Date(Date.now() + ttlMinutes * 60_000).toISOString(),
      maxUses, usesLeft: maxUses, revoked: false,
    };
    this.grants.set(grant.grantId, grant);
    this.ledger.append("grant.issue", {
      grantId: grant.grantId, subjectDid, granteeDid, scopes, expiresAt: grant.expiresAt, maxUses,
    });
    return { ...grant };
  }

  revoke(grantId) {
    const g = this.grants.get(grantId);
    if (!g) throw new Error(`unknown grant ${grantId}`);
    g.revoked = true;
    this.ledger.append("grant.revoke", { grantId, subjectDid: g.subjectDid });
    return { grantId, revoked: true };
  }

  /**
   * Answer one catalog question under a grant. Returns a signed receipt with
   * the boolean answer only — the underlying fact never leaves the vault.
   */
  ask({ grantId, scope, params = {} }) {
    const deny = (reason) => {
      this.stats.denied += 1;
      this.ledger.append("question.denied", { grantId, scope, reason });
      return { ok: false, denied: true, reason };
    };
    const g = this.grants.get(grantId);
    if (!g) return deny("unknown grant");
    if (g.revoked) return deny("grant revoked by subject");
    if (Date.now() > Date.parse(g.expiresAt)) return deny("grant expired");
    if (g.usesLeft <= 0) return deny("grant use budget exhausted");
    if (!g.scopes.includes(scope)) return deny(`scope ${scope} not delegated`);
    const q = QUESTIONS[scope];
    if (!q) return deny(`unknown question ${scope}`);

    const subject = this.subjects.get(g.subjectDid);
    const answer = subject.vault.withFacts((facts) => q.ask(facts, params));
    g.usesLeft -= 1;
    this.stats.questions += 1;
    this.stats[answer ? "yes" : "no"] += 1;
    this.stats.byScope[scope] = (this.stats.byScope[scope] || 0) + 1;

    const receipt = {
      receiptId: `rcpt_${this.stats.questions}_${Date.now().toString(36)}`,
      agentDid: this.agent.did,
      subjectDid: g.subjectDid,
      granteeDid: g.granteeDid,
      grantId, scope, params, answer,
      usesLeft: g.usesLeft,
      ts: new Date().toISOString(),
    };
    receipt.signature = signPayload(this.agent, JSON.stringify({ ...receipt }));
    const entry = this.ledger.append("question.answered", {
      receiptId: receipt.receiptId, subjectDid: g.subjectDid, granteeDid: g.granteeDid,
      scope, answer,
    });
    receipt.auditSeq = entry.seq;
    receipt.auditHash = entry.hash;
    return { ok: true, receipt };
  }

  /** Traction dashboard data: unique DIDs, actions, grant health. */
  analytics() {
    const now = Date.now();
    const grants = [...this.grants.values()];
    return {
      agentDid: this.agent.did,
      uniqueSubjectDids: this.subjects.size,
      uniqueGranteeDids: new Set(grants.map((g) => g.granteeDid)).size,
      questionsAnswered: this.stats.questions,
      answers: { yes: this.stats.yes, no: this.stats.no },
      deniedRequests: this.stats.denied,
      questionsByScope: { ...this.stats.byScope },
      grants: {
        total: grants.length,
        active: grants.filter((g) => !g.revoked && Date.parse(g.expiresAt) > now && g.usesLeft > 0).length,
        revoked: grants.filter((g) => g.revoked).length,
      },
      audit: this.ledger.verify(),
    };
  }

  /**
   * Signed traction proof export — the "user dashboard / analytics or any
   * other proof" artifact for the grant submission. Contains counts and the
   * audit chain head only; no personal data.
   */
  tractionProof() {
    const proof = {
      product: "ConsentLedger Agent",
      generatedAt: new Date().toISOString(),
      ...this.analytics(),
    };
    proof.signature = signPayload(this.agent, JSON.stringify(proof));
    proof.agentPublicKeyPem = this.agent.publicKeyPem;
    return proof;
  }
}
