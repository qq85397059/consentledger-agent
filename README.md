# ConsentLedger Agent

**Eligibility answers over sensitive facts — yes/no receipts only, raw data never leaves the vault.**

Built for the [Terminal 3 Build+Scale Agent Micro Grant](https://dorahacks.io/hackathon/t3-build-scale-grant/)
(DoraHacks): trusted agents that work with the most sensitive private information without exposing it,
with real execution and a traction dashboard instead of a pitch deck.

## The problem

Every grant program, marketplace, employer and DAO asks the same invasive questions —
*How old are you? Where do you live? What do you earn? Are you accredited?* — and today the
answer is a screenshot of a passport, a bank statement, or a full KYC dump copied into yet
another database. The relying party only ever needed a **boolean**. The subject paid with
their raw personal data.

## What ConsentLedger does

1. **Seal** — a subject registers and gets an opaque DID. Their facts (age, residency,
   income, accreditation, student status, experience) are sealed with AES-256-GCM under a
   passphrase-derived key. Plaintext exists only inside the vault boundary.
2. **Delegate** — the subject grants a relying party *specific question scopes only*,
   with an expiry and a use budget. No grant, no answer. Revocation is immediate.
3. **Answer** — the agent evaluates the predicate inside the boundary and returns a
   **signed yes/no receipt** (Ed25519). The underlying fact is never in the receipt,
   the logs, or the analytics.
4. **Audit** — every registration, grant, answer, denial and revocation is appended to a
   signed, hash-chained ledger. Tampering with history breaks verification.
5. **Prove traction** — the dashboard and signed proof export report unique subject DIDs,
   relying-party DIDs, questions answered by scope, denials, and the audit-chain head —
   the analytics artifact the grant's traction criterion (80%) asks for.

Question catalog: `age.adult`, `age.senior`, `residency.in`, `income.atLeast`,
`income.atMost`, `accredited.yes`, `student.yes`, `experience.atLeast`.

## Terminal 3 integration

The trust model is Terminal 3's ADK model end to end — tenant/subject DIDs, private maps,
delegated permission instead of blanket trust, answers instead of raw records, tamper-proof
audit. Local mode implements that boundary in-process so the product runs and is testable
with zero credentials. `src/t3-adapter.mjs` is the same flow against T3N with the official
[`@terminal3/t3n-sdk`](https://docs.terminal3.io/developers/adk/t3n-sdk), where the boundary
becomes a hardware TEE:

```bash
# 1. Claim a free account + API key (credits during the grant are covered by Terminal 3):
#    https://www.terminal3.io/claim-page
# 2. Export the key in your shell only — never commit it:
export T3N_API_KEY=0x…
export T3N_ENV=sandbox
# 3. Handshake + authenticate against T3N, prints your tenant DID:
npm run t3:whoami
```

Without a key, `npm run t3:whoami` prints the claim instructions and exits cleanly —
local mode is a fully working state, not a stub. On T3N, traction is measured by credits
consumed across unique DIDs; the local analytics export mirrors exactly those counters
(unique DIDs + actions) until the key is provisioned.

## Run it

Requires Node.js ≥ 20. No build step.

```bash
npm install        # installs @terminal3/t3n-sdk (only dependency)
npm run demo       # end-to-end CLI walkthrough (fictional subjects)
npm test           # 8 tests: leakage, signatures, scope/revoke/expiry, audit, proof
npm start          # dashboard + API at http://localhost:8787
```

Dashboard API: `GET /api/analytics`, `GET /api/proof`, `GET /api/audit`,
`POST /api/ask { "scope": "age.adult", "params": {} }`.

Demo video: [`demo.mp4`](demo.mp4) (screen-capture style walkthrough, captions burned in,
no face/voice). Regenerate with `python3 make_demo.py` (needs Pillow + ffmpeg).

## Honest status

- ✅ Working local product: vault, delegation, signed receipts, audit chain, dashboard,
  traction proof — all covered by tests and the demo run in `docs/demo-output.txt`.
- ✅ T3 SDK adapter written against the official quickstart and installed SDK v5.47.1.
- ⏳ Live T3N run pending a claimed API key (account claim is the owner's step; the key is
  a wallet private key and is never handled by automation). One command once claimed:
  `npm run t3:whoami`.
- Demo subjects in the CLI/dashboard seed are fictional and labeled as such. Real subjects
  register through the library API (`src/agent.mjs`).

## Layout

```
src/vault.mjs      DIDs, Ed25519 identities, AES-256-GCM fact vault, audit ledger
src/agent.mjs      question catalog, delegation grants, ask(), analytics, traction proof
src/t3-adapter.mjs Terminal 3 SDK adapter (env-gated, official quickstart flow)
src/server.mjs     zero-dependency dashboard + API server
public/index.html  traction dashboard UI
demo.mjs           CLI end-to-end walkthrough
test/              node:test suite (8 tests)
make_demo.py       demo video generator (slides + captions -> demo.mp4)
SUBMISSION.md      BUIDL submission text for DoraHacks
```

MIT licensed.
