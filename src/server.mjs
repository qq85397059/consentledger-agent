// ConsentLedger dashboard server (zero-dependency Node http).
//   npm start            -> http://localhost:8787
// API:
//   GET  /api/analytics  traction metrics (unique DIDs, questions, grants)
//   GET  /api/proof      signed traction proof JSON
//   GET  /api/audit      hash-chained audit entries
//   POST /api/ask        { grantId, scope, params } -> signed receipt / denial
// Demo subjects are fictional and seeded on boot so the dashboard is alive
// immediately; register real subjects via the library API (src/agent.mjs).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { ConsentLedger, QUESTIONS } from "./agent.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const cl = new ConsentLedger();

// --- fictional demo seed -------------------------------------------------
const seed = [
  [{ ageYears: 34, residencyCountry: "SG", incomeUsd: 92000, accredited: true, student: false, yearsExperience: 9 }, "demo-pass-1"],
  [{ ageYears: 21, residencyCountry: "DE", incomeUsd: 14000, accredited: false, student: true, yearsExperience: 1 }, "demo-pass-2"],
  [{ ageYears: 67, residencyCountry: "CN", incomeUsd: 38000, accredited: false, student: false, yearsExperience: 40 }, "demo-pass-3"],
];
const subjects = seed.map(([facts, pass]) => cl.registerSubject(facts, pass));
const demoGrant = cl.grant({
  subjectDid: subjects[1].subjectDid,
  granteeDid: "did:cl:relying-party-grant-program",
  scopes: Object.keys(QUESTIONS), ttlMinutes: 24 * 60, maxUses: 100,
});
cl.ask({ grantId: demoGrant.grantId, scope: "age.adult" });
cl.ask({ grantId: demoGrant.grantId, scope: "student.yes" });
cl.ask({ grantId: demoGrant.grantId, scope: "income.atMost", params: { usd: 30000 } });
// --------------------------------------------------------------------------

const json = (res, code, obj) => {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(obj, null, 2));
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/" || url.pathname === "/index.html") {
      const html = await readFile(join(here, "..", "public", "index.html"), "utf8");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(html);
    }
    if (url.pathname === "/api/analytics") return json(res, 200, cl.analytics());
    if (url.pathname === "/api/proof") return json(res, 200, cl.tractionProof());
    if (url.pathname === "/api/audit") return json(res, 200, { verify: cl.ledger.verify(), entries: cl.ledger.entries() });
    if (url.pathname === "/api/demo-grant") return json(res, 200, { grantId: demoGrant.grantId, scopes: Object.keys(QUESTIONS) });
    if (url.pathname === "/api/ask" && req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const { grantId, scope, params } = JSON.parse(body || "{}");
      return json(res, 200, cl.ask({ grantId: grantId || demoGrant.grantId, scope, params: params || {} }));
    }
    return json(res, 404, { error: "not found" });
  } catch (err) {
    return json(res, 500, { error: String(err?.message || err) });
  }
});

const port = Number(process.env.PORT || 8787);
server.listen(port, () => console.log(`ConsentLedger dashboard: http://localhost:${port}`));
