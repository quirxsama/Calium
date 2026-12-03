import test from "node:test";
import assert from "node:assert/strict";
import { isProviderSessionActive, providerAuthDecision } from "../src/server/integrations/auth-policy.mjs";

test("tracking credentials cannot sign in or claim a new account", () => {
  for (const intent of ["login", "signup"]) {
    assert.equal(providerAuthDecision(intent, null, true), "sync_only");
    assert.equal(providerAuthDecision(intent, null, false), "onboarding");
  }
});

test("only an enabled sign-in identity authorizes provider login", () => {
  assert.equal(providerAuthDecision("login", { enabled: true }, false), "login_ready");
  assert.equal(providerAuthDecision("login", { enabled: false }, true), "provider_login_disabled");
  assert.equal(providerAuthDecision("signup", { enabled: true }, true), "account_exists");
});

test("disabling provider login rejects provider sessions without affecting password sessions", async () => {
  const db = {
    oAuthLoginIdentity: {
      findUnique: async ({ where }) => {
        assert.deepEqual(where.userId_provider, { userId: "viewer", provider: "mal" });
        return { enabled: false };
      },
    },
  };
  assert.equal(await isProviderSessionActive(db, "viewer", "mal"), false);
  assert.equal(await isProviderSessionActive(db, "viewer", undefined), true);
});
