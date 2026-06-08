ALTER TABLE "Payment"
ADD COLUMN "billingType" TEXT NOT NULL DEFAULT 'ONE_TIME';

CREATE TABLE "BillingSubscription" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "plan" "Plan" NOT NULL,
    "status" TEXT NOT NULL,
    "subscriptionReferenceCode" TEXT NOT NULL,
    "customerReferenceCode" TEXT,
    "pricingPlanReferenceCode" TEXT NOT NULL,
    "rawPayload" JSONB,
    "startedAt" TIMESTAMP(3),
    "endAt" TIMESTAMP(3),
    "canceledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BillingSubscription_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BillingSubscription_workspaceId_key" ON "BillingSubscription"("workspaceId");
CREATE UNIQUE INDEX "BillingSubscription_subscriptionReferenceCode_key" ON "BillingSubscription"("subscriptionReferenceCode");
CREATE INDEX "BillingSubscription_status_idx" ON "BillingSubscription"("status");
CREATE INDEX "BillingSubscription_customerReferenceCode_idx" ON "BillingSubscription"("customerReferenceCode");

ALTER TABLE "BillingSubscription"
ADD CONSTRAINT "BillingSubscription_workspaceId_fkey"
FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
