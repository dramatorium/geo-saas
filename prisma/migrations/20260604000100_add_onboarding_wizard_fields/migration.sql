-- AlterTable
ALTER TABLE "Tenant"
ADD COLUMN     "sector" TEXT,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "installMethod" TEXT;

-- AlterTable
ALTER TABLE "JobQueueTracker"
ADD COLUMN     "workspaceId" TEXT,
ADD COLUMN     "context" TEXT;

-- CreateIndex
CREATE INDEX "JobQueueTracker_workspaceId_idx" ON "JobQueueTracker"("workspaceId");

-- CreateIndex
CREATE INDEX "JobQueueTracker_context_idx" ON "JobQueueTracker"("context");

-- AddForeignKey
ALTER TABLE "JobQueueTracker" ADD CONSTRAINT "JobQueueTracker_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;
