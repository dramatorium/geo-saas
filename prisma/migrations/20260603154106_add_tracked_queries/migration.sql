-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "trackedQueries" TEXT[] DEFAULT ARRAY[]::TEXT[];
