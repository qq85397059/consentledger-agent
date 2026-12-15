// Terminal 3 (T3N) adapter — the production boundary for ConsentLedger.
//
// Local mode (src/agent.mjs) implements the ADK trust model in-process so the
// product is runnable and testable with zero credentials. This adapter is the
// same flow against the real Terminal 3 network using the official SDK
// (@terminal3/t3n-sdk, per docs.terminal3.io/developers/adk/get-started/quickstart
// and the SDK README quick start):
//
//   1. Claim an account + API key at https://www.terminal3.io/claim-page
//      (sign in with a work email; key issued instantly, shown once).
//      Per the grant page, all T3 credits consumed during the challenge are
//      covered by Terminal 3.
//   2. Export the key in your shell only — never commit it:
//        export T3N_API_KEY=0x…        # key issued on the claim page
//        export T3N_ENV=sandbox        # sandbox | testnet | production
//   3. npm run t3:whoami            # handshake + authenticate, prints DID
//
// The authenticated DID returned here is the tenant identity that scopes the
// subject vault maps, TEE contract and delegation grants on T3N — the exact
// counterparts of FactVault / QUESTIONS / grant() in local mode. Traction for
// the grant is then measured by T3 credits consumed across unique DIDs, which
// the local analytics export mirrors until the key is provisioned.

export async function t3Whoami(env = process.env) {
  const apiKey = env.T3N_API_KEY;
  if (!apiKey) {
    return {
      connected: false,
      reason: "T3N_API_KEY not set",
      nextStep:
        "Claim a free key at https://www.terminal3.io/claim-page, then: " +
        "T3N_API_KEY=0x… npm run t3:whoami",
    };
  }
  const {
    T3nClient, loadWasmComponent, createEthAuthInput,
    eth_get_address, metamask_sign, fetchTrustedManifest, setEnvironment,
  } = await import("@terminal3/t3n-sdk");

  const environment = env.T3N_ENV || "sandbox";
  if (typeof setEnvironment === "function") setEnvironment(environment);
  const address = eth_get_address(apiKey);
  const client = new T3nClient({
    trustAnchor: await fetchTrustedManifest(environment),
    wasmComponent: await loadWasmComponent(),
    handlers: { EthSign: metamask_sign(address, undefined, apiKey) },
  });
  await client.handshake();
  const did = await client.authenticate(createEthAuthInput(address));
  return { connected: true, environment, address, did: did?.value ?? String(did) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  t3Whoami()
    .then((r) => {
      console.log(JSON.stringify(r, null, 2));
      if (!r.connected) process.exitCode = 0; // local mode is a valid state
    })
    .catch((err) => {
      console.error("T3N connection failed:", err?.message || err);
      process.exitCode = 1;
    });
}
