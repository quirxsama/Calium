-- Existing Integration rows are sync-only. They do not attest how the user registered.
CREATE TABLE "OAuthLoginIdentity" (
    "provider" TEXT NOT NULL,
    "providerUserId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,

    PRIMARY KEY ("provider", "providerUserId"),
    CONSTRAINT "OAuthLoginIdentity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "OAuthLoginIdentity_userId_provider_key" ON "OAuthLoginIdentity"("userId", "provider");
