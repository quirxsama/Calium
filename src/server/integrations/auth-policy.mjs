export function providerAuthDecision(intent, loginIdentity, hasTrackingConnection) {
  if (loginIdentity) {
    if (intent === "signup") return "account_exists";
    return loginIdentity.enabled ? "login_ready" : "provider_login_disabled";
  }
  return hasTrackingConnection ? "sync_only" : "onboarding";
}

export async function isProviderSessionActive(db, userId, provider) {
  if (provider === undefined) return true;
  if (provider !== "anilist" && provider !== "mal") return false;
  const identity = await db.oAuthLoginIdentity.findUnique({
    where: { userId_provider: { userId, provider } },
    select: { enabled: true },
  });
  return identity?.enabled === true;
}
