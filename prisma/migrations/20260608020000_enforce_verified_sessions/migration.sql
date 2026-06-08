ALTER TABLE "User"
ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;

-- Platform operators were created through trusted administrative provisioning
-- before email verification became mandatory. Keep those accounts accessible.
UPDATE "User"
SET "emailVerifiedAt" = CURRENT_TIMESTAMP
WHERE "role" = 'ADMIN' AND "emailVerifiedAt" IS NULL;
