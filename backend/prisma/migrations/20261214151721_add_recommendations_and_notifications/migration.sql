-- CreateEnum
CREATE TYPE "RecommendationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'IN_ROADMAP');

-- CreateEnum
CREATE TYPE "BusinessImpact" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "UrgencyLevel" AS ENUM ('IMMEDIATE', 'THIS_QUARTER', 'BACKLOG');

-- CreateEnum
CREATE TYPE "OutcomeStatus" AS ENUM ('PENDING', 'ON_TRACK', 'ACHIEVED', 'AT_RISK');

-- CreateTable
CREATE TABLE "AnalystRecommendation" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "featureId" TEXT,
    "submittedById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "recommendedAction" TEXT NOT NULL,
    "evidenceSummary" TEXT NOT NULL,
    "frequencyScore" DOUBLE PRECISION NOT NULL,
    "impactScore" DOUBLE PRECISION NOT NULL,
    "effortScore" DOUBLE PRECISION NOT NULL,
    "confidenceScore" DOUBLE PRECISION NOT NULL,
    "aiPriorityScore" DOUBLE PRECISION NOT NULL,
    "aiExplanation" TEXT NOT NULL,
    "businessImpact" "BusinessImpact" NOT NULL DEFAULT 'HIGH',
    "urgency" "UrgencyLevel" NOT NULL DEFAULT 'THIS_QUARTER',
    "status" "RecommendationStatus" NOT NULL DEFAULT 'DRAFT',
    "managerPriorityOverride" INTEGER,
    "overrideJustification" TEXT,
    "reviewNotes" TEXT,
    "roadmapQuarter" TEXT,
    "resourceAllocation" TEXT,
    "outcomeStatus" "OutcomeStatus" NOT NULL DEFAULT 'PENDING',
    "isSynthetic" BOOLEAN NOT NULL DEFAULT false,
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnalystRecommendation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "productId" TEXT,
    "recipientUserId" TEXT,
    "recipientRole" "UserRole",
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AnalystRecommendation_productId_status_idx" ON "AnalystRecommendation"("productId", "status");

-- CreateIndex
CREATE INDEX "AnalystRecommendation_submittedById_idx" ON "AnalystRecommendation"("submittedById");

-- CreateIndex
CREATE INDEX "Notification_organizationId_recipientRole_isRead_idx" ON "Notification"("organizationId", "recipientRole", "isRead");

-- CreateIndex
CREATE INDEX "Notification_recipientUserId_isRead_idx" ON "Notification"("recipientUserId", "isRead");

-- AddForeignKey
ALTER TABLE "AnalystRecommendation" ADD CONSTRAINT "AnalystRecommendation_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalystRecommendation" ADD CONSTRAINT "AnalystRecommendation_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "ProductProblem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalystRecommendation" ADD CONSTRAINT "AnalystRecommendation_featureId_fkey" FOREIGN KEY ("featureId") REFERENCES "FeatureOpportunity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalystRecommendation" ADD CONSTRAINT "AnalystRecommendation_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalystRecommendation" ADD CONSTRAINT "AnalystRecommendation_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
