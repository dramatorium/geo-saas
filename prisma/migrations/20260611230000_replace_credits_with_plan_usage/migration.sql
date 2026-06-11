-- Replace customer-facing credits with subscription plan usage accounting.
DROP TABLE IF EXISTS "CreditLog";
DROP TABLE IF EXISTS "CreditReservation";
DROP TYPE IF EXISTS "CreditReservationStatus";

ALTER TABLE "Workspace" DROP COLUMN IF EXISTS "credits";
ALTER TABLE "Payment" DROP COLUMN IF EXISTS "creditsGranted";
ALTER TABLE "Payment" ALTER COLUMN "billingType" SET DEFAULT 'SUBSCRIPTION';

CREATE TYPE "UsageReservationStatus" AS ENUM ('RESERVED', 'CONSUMED', 'RELEASED');

CREATE TABLE "UsageReservation" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "tenantId" TEXT,
    "jobTrackerId" TEXT,
    "queueJobId" TEXT,
    "operation" TEXT NOT NULL,
    "periodKey" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "UsageReservationStatus" NOT NULL DEFAULT 'RESERVED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "releaseReason" TEXT,

    CONSTRAINT "UsageReservation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "UsageEvent" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "tenantId" TEXT,
    "reservationId" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "periodKey" TEXT NOT NULL,
    "amount" INTEGER NOT NULL DEFAULT 1,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UsageEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UsageReservation_jobTrackerId_key" ON "UsageReservation"("jobTrackerId");
CREATE INDEX "UsageReservation_workspaceId_createdAt_idx" ON "UsageReservation"("workspaceId", "createdAt");
CREATE INDEX "UsageReservation_workspaceId_operation_periodKey_status_idx" ON "UsageReservation"("workspaceId", "operation", "periodKey", "status");
CREATE INDEX "UsageReservation_status_createdAt_idx" ON "UsageReservation"("status", "createdAt");
CREATE INDEX "UsageReservation_tenantId_idx" ON "UsageReservation"("tenantId");
CREATE INDEX "UsageReservation_queueJobId_idx" ON "UsageReservation"("queueJobId");

CREATE UNIQUE INDEX "UsageEvent_reservationId_key" ON "UsageEvent"("reservationId");
CREATE INDEX "UsageEvent_workspaceId_operation_periodKey_createdAt_idx" ON "UsageEvent"("workspaceId", "operation", "periodKey", "createdAt");
CREATE INDEX "UsageEvent_tenantId_createdAt_idx" ON "UsageEvent"("tenantId", "createdAt");

ALTER TABLE "UsageReservation" ADD CONSTRAINT "UsageReservation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UsageEvent" ADD CONSTRAINT "UsageEvent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
