-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('PRODUCT_MANAGER', 'ANALYST');

-- CreateEnum
CREATE TYPE "DatasetType" AS ENUM ('FEEDBACK', 'EVENTS', 'INTERVIEWS', 'EXPERIMENTS');

-- CreateEnum
CREATE TYPE "DatasetStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "FeedbackSource" AS ENUM ('SURVEY', 'APP_REVIEW', 'SUPPORT_TICKET', 'USER_INTERVIEW', 'FEATURE_REQUEST');

-- CreateEnum
CREATE TYPE "SentimentLabel" AS ENUM ('POSITIVE', 'NEUTRAL', 'NEGATIVE');

-- CreateEnum
CREATE TYPE "TrendDirection" AS ENUM ('UP', 'STABLE', 'DOWN');

-- CreateEnum
CREATE TYPE "ProblemStatus" AS ENUM ('UNVALIDATED', 'UNDER_REVIEW', 'VALIDATED');

-- CreateEnum
CREATE TYPE "ConfidenceLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "EvidenceType" AS ENUM ('QUANTITATIVE_FEEDBACK', 'USAGE_BEHAVIOR', 'QUALITATIVE_INTERVIEW', 'EXPERIMENT_RESULT');

-- CreateEnum
CREATE TYPE "EvidenceKind" AS ENUM ('OBSERVED', 'INFERRED');

-- CreateEnum
CREATE TYPE "FeatureStatus" AS ENUM ('CANDIDATE', 'PRIORITIZED', 'IN_DECISION', 'SHIPPED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "EstimateSource" AS ENUM ('DATA_DERIVED', 'MANUAL_ESTIMATE');

-- CreateEnum
CREATE TYPE "NormalizationMethod" AS ENUM ('LOG_DISTINCT_USERS', 'LINEAR_MIN_MAX', 'PERCENTILE_RANK');

-- CreateEnum
CREATE TYPE "DecisionStatus" AS ENUM ('DRAFT', 'UNDER_REVIEW', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ExperimentType" AS ENUM ('AB_TEST', 'BEFORE_AFTER', 'METRIC_TREND', 'QUALITATIVE_VALIDATION');

-- CreateEnum
CREATE TYPE "ExperimentStatus" AS ENUM ('PLANNED', 'RUNNING', 'EVALUATED', 'INCONCLUSIVE');

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'ANALYST',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductMembership" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dataset" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "DatasetType" NOT NULL,
    "status" "DatasetStatus" NOT NULL DEFAULT 'PENDING',
    "fileName" TEXT NOT NULL,
    "rowCount" INTEGER NOT NULL DEFAULT 0,
    "validCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateCount" INTEGER NOT NULL DEFAULT 0,
    "errorCount" INTEGER NOT NULL DEFAULT 0,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "validationErrors" JSONB,
    "columnMapping" JSONB,
    "isSynthetic" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Dataset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Feedback" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "datasetId" TEXT,
    "externalId" TEXT,
    "userIdRef" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "cleanedText" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "source" "FeedbackSource" NOT NULL,
    "rating" INTEGER,
    "productArea" TEXT NOT NULL,
    "sentimentLabel" "SentimentLabel" NOT NULL DEFAULT 'NEUTRAL',
    "sentimentScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "isDuplicate" BOOLEAN NOT NULL DEFAULT false,
    "isSynthetic" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedbackCluster" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "keywords" TEXT[],
    "size" INTEGER NOT NULL DEFAULT 0,
    "avgSentiment" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sentimentDist" JSONB NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "trendDirection" "TrendDirection" NOT NULL DEFAULT 'STABLE',
    "isIrrelevant" BOOLEAN NOT NULL DEFAULT false,
    "aiGenerated" BOOLEAN NOT NULL DEFAULT true,
    "engineMetadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeedbackCluster_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClusterFeedback" (
    "id" TEXT NOT NULL,
    "clusterId" TEXT NOT NULL,
    "feedbackId" TEXT NOT NULL,
    "similarityScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "isRepresentative" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClusterFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductEvent" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "datasetId" TEXT,
    "externalId" TEXT,
    "userIdRef" TEXT NOT NULL,
    "eventName" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "sessionId" TEXT NOT NULL,
    "productArea" TEXT,
    "deviceType" TEXT,
    "properties" JSONB,
    "isSynthetic" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FunnelDefinition" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "steps" TEXT[],
    "conversionWindowHours" INTEGER NOT NULL DEFAULT 168,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FunnelDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductProblem" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "productArea" TEXT NOT NULL,
    "status" "ProblemStatus" NOT NULL DEFAULT 'UNVALIDATED',
    "affectedUsersCount" INTEGER NOT NULL DEFAULT 0,
    "feedbackFrequency" INTEGER NOT NULL DEFAULT 0,
    "funnelDropOffRate" DOUBLE PRECISION,
    "confidenceLevel" "ConfidenceLevel" NOT NULL DEFAULT 'MEDIUM',
    "isSynthetic" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductProblem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProblemEvidence" (
    "id" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "clusterId" TEXT,
    "datasetId" TEXT,
    "createdById" TEXT NOT NULL,
    "type" "EvidenceType" NOT NULL,
    "evidenceKind" "EvidenceKind" NOT NULL DEFAULT 'OBSERVED',
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "sourceRef" TEXT,
    "metricValue" DOUBLE PRECISION,
    "metricUnit" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProblemEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeatureOpportunity" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "targetUsers" TEXT NOT NULL,
    "status" "FeatureStatus" NOT NULL DEFAULT 'CANDIDATE',
    "impactScore" DOUBLE PRECISION NOT NULL,
    "impactSource" "EstimateSource" NOT NULL DEFAULT 'DATA_DERIVED',
    "effortScore" DOUBLE PRECISION NOT NULL,
    "effortSource" "EstimateSource" NOT NULL DEFAULT 'MANUAL_ESTIMATE',
    "confidenceScore" DOUBLE PRECISION NOT NULL,
    "confidenceSource" "EstimateSource" NOT NULL DEFAULT 'DATA_DERIVED',
    "frequencyRaw" INTEGER NOT NULL DEFAULT 0,
    "evidenceSummary" TEXT NOT NULL,
    "missingDataNotes" TEXT,
    "isSynthetic" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeatureOpportunity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrioritizationRun" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "impactWeight" DOUBLE PRECISION NOT NULL,
    "frequencyWeight" DOUBLE PRECISION NOT NULL,
    "confidenceWeight" DOUBLE PRECISION NOT NULL,
    "effortWeight" DOUBLE PRECISION NOT NULL,
    "normalizationMethod" "NormalizationMethod" NOT NULL DEFAULT 'LOG_DISTINCT_USERS',
    "formulaText" TEXT NOT NULL,
    "scenarioName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrioritizationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrioritizationScore" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "featureId" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "impactNormalized" DOUBLE PRECISION NOT NULL,
    "frequencyNormalized" DOUBLE PRECISION NOT NULL,
    "confidenceNormalized" DOUBLE PRECISION NOT NULL,
    "effortNormalized" DOUBLE PRECISION NOT NULL,
    "priorityScore" DOUBLE PRECISION NOT NULL,
    "explanation" TEXT NOT NULL,
    "confidenceWarnings" TEXT[],
    "missingDataFlags" TEXT[],
    "scoreBreakdown" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrioritizationScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrioritizationOverride" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "featureId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "originalRank" INTEGER NOT NULL,
    "newRank" INTEGER NOT NULL,
    "originalScore" DOUBLE PRECISION NOT NULL,
    "newPriorityLabel" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "supportingEvidence" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrioritizationOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductDecision" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "featureId" TEXT NOT NULL,
    "prioritizationRunId" TEXT,
    "ownerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "problemStatement" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "expectedOutcome" TEXT NOT NULL,
    "supportingEvidence" JSONB NOT NULL,
    "status" "DecisionStatus" NOT NULL DEFAULT 'DRAFT',
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isSynthetic" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DecisionAlternative" (
    "id" TEXT NOT NULL,
    "decisionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "reasonRejected" TEXT NOT NULL,
    "estimatedScore" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DecisionAlternative_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Experiment" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "decisionId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hypothesis" TEXT NOT NULL,
    "targetMetric" TEXT NOT NULL,
    "baselineMetric" DOUBLE PRECISION NOT NULL,
    "expectedImprovement" DOUBLE PRECISION NOT NULL,
    "experimentType" "ExperimentType" NOT NULL DEFAULT 'AB_TEST',
    "status" "ExperimentStatus" NOT NULL DEFAULT 'PLANNED',
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "sampleSize" INTEGER,
    "outcomeAchieved" BOOLEAN,
    "conclusion" TEXT,
    "limitations" TEXT,
    "isSynthetic" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Experiment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExperimentResult" (
    "id" TEXT NOT NULL,
    "experimentId" TEXT NOT NULL,
    "controlSize" INTEGER,
    "controlConversions" INTEGER,
    "treatmentSize" INTEGER,
    "treatmentConversions" INTEGER,
    "controlRate" DOUBLE PRECISION,
    "treatmentRate" DOUBLE PRECISION,
    "absoluteDiff" DOUBLE PRECISION,
    "relativeLift" DOUBLE PRECISION,
    "zStatistic" DOUBLE PRECISION,
    "pValue" DOUBLE PRECISION,
    "confidenceIntervalLow" DOUBLE PRECISION,
    "confidenceIntervalHigh" DOUBLE PRECISION,
    "isStatisticallySignificant" BOOLEAN NOT NULL DEFAULT false,
    "assumptionsMet" BOOLEAN NOT NULL DEFAULT false,
    "assumptionsNotes" TEXT,
    "beforeValue" DOUBLE PRECISION,
    "afterValue" DOUBLE PRECISION,
    "qualitativeNotes" TEXT,
    "evaluatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExperimentResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "productId" TEXT,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Organization_slug_key" ON "Organization"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_organizationId_idx" ON "User"("organizationId");

-- CreateIndex
CREATE INDEX "Product_organizationId_idx" ON "Product"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Product_organizationId_slug_key" ON "Product"("organizationId", "slug");

-- CreateIndex
CREATE INDEX "ProductMembership_productId_idx" ON "ProductMembership"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductMembership_userId_productId_key" ON "ProductMembership"("userId", "productId");

-- CreateIndex
CREATE INDEX "Dataset_productId_type_idx" ON "Dataset"("productId", "type");

-- CreateIndex
CREATE INDEX "Dataset_uploadedById_idx" ON "Dataset"("uploadedById");

-- CreateIndex
CREATE INDEX "Feedback_productId_date_idx" ON "Feedback"("productId", "date");

-- CreateIndex
CREATE INDEX "Feedback_productId_source_idx" ON "Feedback"("productId", "source");

-- CreateIndex
CREATE INDEX "Feedback_productId_sentimentLabel_idx" ON "Feedback"("productId", "sentimentLabel");

-- CreateIndex
CREATE INDEX "Feedback_productId_productArea_idx" ON "Feedback"("productId", "productArea");

-- CreateIndex
CREATE INDEX "Feedback_datasetId_idx" ON "Feedback"("datasetId");

-- CreateIndex
CREATE INDEX "FeedbackCluster_productId_isIrrelevant_idx" ON "FeedbackCluster"("productId", "isIrrelevant");

-- CreateIndex
CREATE INDEX "ClusterFeedback_feedbackId_idx" ON "ClusterFeedback"("feedbackId");

-- CreateIndex
CREATE UNIQUE INDEX "ClusterFeedback_clusterId_feedbackId_key" ON "ClusterFeedback"("clusterId", "feedbackId");

-- CreateIndex
CREATE INDEX "ProductEvent_productId_eventName_timestamp_idx" ON "ProductEvent"("productId", "eventName", "timestamp");

-- CreateIndex
CREATE INDEX "ProductEvent_productId_userIdRef_timestamp_idx" ON "ProductEvent"("productId", "userIdRef", "timestamp");

-- CreateIndex
CREATE INDEX "ProductEvent_datasetId_idx" ON "ProductEvent"("datasetId");

-- CreateIndex
CREATE INDEX "FunnelDefinition_productId_idx" ON "FunnelDefinition"("productId");

-- CreateIndex
CREATE INDEX "ProductProblem_productId_status_idx" ON "ProductProblem"("productId", "status");

-- CreateIndex
CREATE INDEX "ProductProblem_productId_productArea_idx" ON "ProductProblem"("productId", "productArea");

-- CreateIndex
CREATE INDEX "ProblemEvidence_problemId_idx" ON "ProblemEvidence"("problemId");

-- CreateIndex
CREATE INDEX "ProblemEvidence_clusterId_idx" ON "ProblemEvidence"("clusterId");

-- CreateIndex
CREATE INDEX "FeatureOpportunity_productId_status_idx" ON "FeatureOpportunity"("productId", "status");

-- CreateIndex
CREATE INDEX "FeatureOpportunity_problemId_idx" ON "FeatureOpportunity"("problemId");

-- CreateIndex
CREATE INDEX "PrioritizationRun_productId_createdAt_idx" ON "PrioritizationRun"("productId", "createdAt");

-- CreateIndex
CREATE INDEX "PrioritizationScore_runId_rank_idx" ON "PrioritizationScore"("runId", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "PrioritizationScore_runId_featureId_key" ON "PrioritizationScore"("runId", "featureId");

-- CreateIndex
CREATE INDEX "PrioritizationOverride_runId_idx" ON "PrioritizationOverride"("runId");

-- CreateIndex
CREATE INDEX "PrioritizationOverride_featureId_idx" ON "PrioritizationOverride"("featureId");

-- CreateIndex
CREATE INDEX "ProductDecision_productId_status_idx" ON "ProductDecision"("productId", "status");

-- CreateIndex
CREATE INDEX "ProductDecision_problemId_idx" ON "ProductDecision"("problemId");

-- CreateIndex
CREATE INDEX "ProductDecision_featureId_idx" ON "ProductDecision"("featureId");

-- CreateIndex
CREATE INDEX "DecisionAlternative_decisionId_idx" ON "DecisionAlternative"("decisionId");

-- CreateIndex
CREATE INDEX "Experiment_productId_status_idx" ON "Experiment"("productId", "status");

-- CreateIndex
CREATE INDEX "Experiment_decisionId_idx" ON "Experiment"("decisionId");

-- CreateIndex
CREATE INDEX "ExperimentResult_experimentId_idx" ON "ExperimentResult"("experimentId");

-- CreateIndex
CREATE INDEX "AuditLog_organizationId_createdAt_idx" ON "AuditLog"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_productId_createdAt_idx" ON "AuditLog"("productId", "createdAt");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductMembership" ADD CONSTRAINT "ProductMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductMembership" ADD CONSTRAINT "ProductMembership_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dataset" ADD CONSTRAINT "Dataset_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dataset" ADD CONSTRAINT "Dataset_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_datasetId_fkey" FOREIGN KEY ("datasetId") REFERENCES "Dataset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedbackCluster" ADD CONSTRAINT "FeedbackCluster_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClusterFeedback" ADD CONSTRAINT "ClusterFeedback_clusterId_fkey" FOREIGN KEY ("clusterId") REFERENCES "FeedbackCluster"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClusterFeedback" ADD CONSTRAINT "ClusterFeedback_feedbackId_fkey" FOREIGN KEY ("feedbackId") REFERENCES "Feedback"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductEvent" ADD CONSTRAINT "ProductEvent_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductEvent" ADD CONSTRAINT "ProductEvent_datasetId_fkey" FOREIGN KEY ("datasetId") REFERENCES "Dataset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FunnelDefinition" ADD CONSTRAINT "FunnelDefinition_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FunnelDefinition" ADD CONSTRAINT "FunnelDefinition_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductProblem" ADD CONSTRAINT "ProductProblem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductProblem" ADD CONSTRAINT "ProductProblem_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProblemEvidence" ADD CONSTRAINT "ProblemEvidence_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "ProductProblem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProblemEvidence" ADD CONSTRAINT "ProblemEvidence_clusterId_fkey" FOREIGN KEY ("clusterId") REFERENCES "FeedbackCluster"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProblemEvidence" ADD CONSTRAINT "ProblemEvidence_datasetId_fkey" FOREIGN KEY ("datasetId") REFERENCES "Dataset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProblemEvidence" ADD CONSTRAINT "ProblemEvidence_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeatureOpportunity" ADD CONSTRAINT "FeatureOpportunity_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeatureOpportunity" ADD CONSTRAINT "FeatureOpportunity_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "ProductProblem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeatureOpportunity" ADD CONSTRAINT "FeatureOpportunity_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrioritizationRun" ADD CONSTRAINT "PrioritizationRun_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrioritizationRun" ADD CONSTRAINT "PrioritizationRun_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrioritizationScore" ADD CONSTRAINT "PrioritizationScore_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PrioritizationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrioritizationScore" ADD CONSTRAINT "PrioritizationScore_featureId_fkey" FOREIGN KEY ("featureId") REFERENCES "FeatureOpportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrioritizationOverride" ADD CONSTRAINT "PrioritizationOverride_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PrioritizationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrioritizationOverride" ADD CONSTRAINT "PrioritizationOverride_featureId_fkey" FOREIGN KEY ("featureId") REFERENCES "FeatureOpportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrioritizationOverride" ADD CONSTRAINT "PrioritizationOverride_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductDecision" ADD CONSTRAINT "ProductDecision_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductDecision" ADD CONSTRAINT "ProductDecision_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "ProductProblem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductDecision" ADD CONSTRAINT "ProductDecision_featureId_fkey" FOREIGN KEY ("featureId") REFERENCES "FeatureOpportunity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductDecision" ADD CONSTRAINT "ProductDecision_prioritizationRunId_fkey" FOREIGN KEY ("prioritizationRunId") REFERENCES "PrioritizationRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductDecision" ADD CONSTRAINT "ProductDecision_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecisionAlternative" ADD CONSTRAINT "DecisionAlternative_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "ProductDecision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Experiment" ADD CONSTRAINT "Experiment_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Experiment" ADD CONSTRAINT "Experiment_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "ProductDecision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Experiment" ADD CONSTRAINT "Experiment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExperimentResult" ADD CONSTRAINT "ExperimentResult_experimentId_fkey" FOREIGN KEY ("experimentId") REFERENCES "Experiment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
