# BUIDL submission — Terminal 3 Build+Scale Agent Micro Grant

**Project name:** ConsentLedger Agent

**One-liner:** A trust-native agent that answers eligibility questions over sensitive
facts with signed yes/no receipts — raw personal data never leaves the vault.

**Repository:** https://github.com/qq85397059/consentledger-agent
**Demo video:** https://github.com/qq85397059/consentledger-agent/blob/main/demo.mp4

## What it does

Grant programs, marketplaces, employers and DAOs only ever need a boolean — *adult?
resident here? income under the cap? accredited?* — but today subjects pay with passport
scans and bank statements copied into every database. ConsentLedger flips that:

- Subjects seal their facts (age, residency, income, accreditation, student status,
  experience) in an AES-256-GCM vault under an opaque DID.
- They delegate **specific question scopes** to a relying party, with expiry and a use
  budget. No grant, no answer; revocation is immediate.
- The agent evaluates the predicate inside the vault boundary and returns a **signed
  yes/no receipt**. The raw fact never appears in receipts, logs, or analytics.
- Every action lands in a signed, hash-chained audit ledger.
- The traction dashboard + signed proof export report unique subject DIDs, relying-party
  DIDs, questions by scope, denials, and the audit-chain head.

## Terminal 3 fit

Built directly on the T3 ADK trust model: DIDs, private maps, delegated permission
instead of blanket trust, answers instead of raw records, tamper-proof audit. The repo
ships a `@terminal3/t3n-sdk` adapter (`src/t3-adapter.mjs`, official quickstart flow:
trust manifest → handshake → authenticate → tenant DID) so the same boundary runs inside
T3N's TEE once a claim-page API key is provisioned; local mode keeps the product runnable
and testable with zero credentials today. Traction counters mirror the grant metric —
actions across unique DIDs — and become T3 credit consumption on T3N.

## Proof of execution

- `npm run demo` — full walkthrough: 3 subjects, 2 relying parties, 7 signed answers,
  1 scope denial, 1 post-revocation denial, ciphertext-only vault export, signed
  traction proof (captured in `docs/demo-output.txt`).
- `npm test` — 8/8 tests pass (no raw-fact leakage, signature validity, scope/revoke/
  expiry/use-budget enforcement, audit-chain verification, signed proof).
- `npm start` — live dashboard + API (`/api/analytics`, `/api/proof`, `/api/audit`,
  `/api/ask`).
- Demo video shows the real CLI run and dashboard metrics, captions burned in.

## Honest status / next steps

Live T3N authentication is one command away (`npm run t3:whoami`) pending the owner's
claim-page API key — deliberately not automated, since the key is a wallet private key.
Next: register the TEE contract version of the question catalog, onboard first real
subjects, and publish the traction dashboard publicly for the visibility criterion.
Demo subjects are fictional and labeled; no real personal data is in the repo.
