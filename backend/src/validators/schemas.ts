import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().min(2).max(80),
  organizationName: z.string().min(2).max(100).optional(),
  role: z.enum(['PRODUCT_MANAGER', 'ANALYST']).optional(),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const createProductSchema = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(500).optional(),
});

export const updateClusterSchema = z.object({
  title: z.string().min(2).max(140).optional(),
  description: z.string().max(1000).optional(),
  isIrrelevant: z.boolean().optional(),
});

export const mergeClustersSchema = z.object({
  productId: z.string().uuid(),
  sourceClusterIds: z.array(z.string().uuid()).min(2),
  newTitle: z.string().min(2).max(140),
});

export const splitClusterSchema = z.object({
  splitKeywords: z.array(z.string().min(1)).min(1),
  newClusterTitle: z.string().min(2).max(140),
});

export const funnelAnalyzeSchema = z.object({
  productId: z.string().uuid(),
  name: z.string().min(2).max(100).optional(),
  steps: z.array(z.string().min(1)).min(2).max(8),
  conversionWindowHours: z.number().min(1).max(720).default(168),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  compareStartDate: z.string().optional(),
  compareEndDate: z.string().optional(),
  saveDefinition: z.boolean().optional(),
});

export const createProblemSchema = z.object({
  productId: z.string().uuid(),
  title: z.string().min(3).max(160),
  description: z.string().min(5).max(2000),
  productArea: z.string().min(2).max(80),
  affectedUsersCount: z.number().int().min(0).default(0),
  feedbackFrequency: z.number().int().min(0).default(0),
  funnelDropOffRate: z.number().min(0).max(100).nullable().optional(),
  confidenceLevel: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
  clusterId: z.string().uuid().optional(),
});

export const updateProblemSchema = z.object({
  title: z.string().min(3).max(160).optional(),
  description: z.string().min(5).max(2000).optional(),
  productArea: z.string().min(2).max(80).optional(),
  status: z.enum(['UNVALIDATED', 'UNDER_REVIEW', 'VALIDATED']).optional(),
  confidenceLevel: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  affectedUsersCount: z.number().int().min(0).optional(),
  feedbackFrequency: z.number().int().min(0).optional(),
  funnelDropOffRate: z.number().min(0).max(100).nullable().optional(),
});

export const addEvidenceSchema = z.object({
  type: z.enum(['QUANTITATIVE_FEEDBACK', 'USAGE_BEHAVIOR', 'QUALITATIVE_INTERVIEW', 'EXPERIMENT_RESULT']),
  evidenceKind: z.enum(['OBSERVED', 'INFERRED']).default('OBSERVED'),
  title: z.string().min(2).max(140),
  summary: z.string().min(4).max(1500),
  sourceRef: z.string().max(200).optional(),
  metricValue: z.number().nullable().optional(),
  metricUnit: z.string().max(50).optional(),
  clusterId: z.string().uuid().optional(),
  datasetId: z.string().uuid().optional(),
});

export const createFeatureSchema = z.object({
  productId: z.string().uuid(),
  problemId: z.string().uuid(),
  title: z.string().min(3).max(160),
  description: z.string().min(5).max(2000),
  targetUsers: z.string().min(2).max(300),
  impactScore: z.number().min(0).max(100),
  impactSource: z.enum(['DATA_DERIVED', 'MANUAL_ESTIMATE']).default('MANUAL_ESTIMATE'),
  effortScore: z.number().min(0).max(100),
  effortSource: z.enum(['DATA_DERIVED', 'MANUAL_ESTIMATE']).default('MANUAL_ESTIMATE'),
  confidenceScore: z.number().min(0).max(100),
  confidenceSource: z.enum(['DATA_DERIVED', 'MANUAL_ESTIMATE']).default('MANUAL_ESTIMATE'),
  frequencyRaw: z.number().int().min(0).default(0),
  evidenceSummary: z.string().min(3).max(1000),
  missingDataNotes: z.string().max(500).nullable().optional(),
});

export const updateFeatureSchema = createFeatureSchema.partial().omit({ productId: true }).extend({
  status: z.enum(['CANDIDATE', 'PRIORITIZED', 'IN_DECISION', 'SHIPPED', 'ARCHIVED']).optional(),
});

export const runPrioritizationSchema = z.object({
  productId: z.string().uuid(),
  name: z.string().min(2).max(120).optional(),
  impactWeight: z.number().min(0).max(100),
  frequencyWeight: z.number().min(0).max(100),
  confidenceWeight: z.number().min(0).max(100),
  effortWeight: z.number().min(0).max(100),
  normalizationMethod: z.enum(['LOG_DISTINCT_USERS', 'LINEAR_MIN_MAX', 'PERCENTILE_RANK']).default('LOG_DISTINCT_USERS'),
  scenarioName: z.string().max(100).optional(),
});

export const sensitivitySchema = z.object({
  productId: z.string().uuid(),
  baselineRunId: z.string().uuid().optional(),
  scenarioName: z.string().min(2).max(100),
  impactWeight: z.number().min(0).max(100),
  frequencyWeight: z.number().min(0).max(100),
  confidenceWeight: z.number().min(0).max(100),
  effortWeight: z.number().min(0).max(100),
  normalizationMethod: z.enum(['LOG_DISTINCT_USERS', 'LINEAR_MIN_MAX', 'PERCENTILE_RANK']).default('LOG_DISTINCT_USERS'),
});

export const overrideSchema = z.object({
  runId: z.string().uuid(),
  featureId: z.string().uuid(),
  newRank: z.number().int().min(1),
  newPriorityLabel: z.string().min(2).max(60),
  reason: z.string().min(5).max(1000),
  supportingEvidence: z.string().max(1000).optional(),
});

export const createDecisionSchema = z.object({
  productId: z.string().uuid(),
  problemId: z.string().uuid(),
  featureId: z.string().uuid(),
  prioritizationRunId: z.string().uuid().optional(),
  title: z.string().min(3).max(160),
  problemStatement: z.string().min(5).max(2000),
  rationale: z.string().min(5).max(2000),
  expectedOutcome: z.string().min(3).max(1000),
  supportingEvidence: z.record(z.string(), z.unknown()).default({}),
  status: z.enum(['DRAFT', 'UNDER_REVIEW', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED']).default('DRAFT'),
  alternatives: z
    .array(
      z.object({
        title: z.string().min(2).max(160),
        reasonRejected: z.string().min(3).max(500),
        estimatedScore: z.number().nullable().optional(),
      })
    )
    .default([]),
});

export const updateDecisionSchema = z.object({
  title: z.string().min(3).max(160).optional(),
  problemStatement: z.string().min(5).max(2000).optional(),
  rationale: z.string().min(5).max(2000).optional(),
  expectedOutcome: z.string().min(3).max(1000).optional(),
  status: z.enum(['DRAFT', 'UNDER_REVIEW', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED']).optional(),
});

export const createExperimentSchema = z.object({
  productId: z.string().uuid(),
  decisionId: z.string().uuid(),
  name: z.string().min(3).max(160),
  hypothesis: z.string().min(5).max(2000),
  targetMetric: z.string().min(2).max(120),
  baselineMetric: z.number(),
  expectedImprovement: z.number(),
  experimentType: z.enum(['AB_TEST', 'BEFORE_AFTER', 'METRIC_TREND', 'QUALITATIVE_VALIDATION']).default('AB_TEST'),
  startDate: z.string(),
  endDate: z.string().optional(),
  sampleSize: z.number().int().positive().optional(),
});

export const evaluateExperimentSchema = z.object({
  controlSize: z.number().int().positive().optional(),
  controlConversions: z.number().int().min(0).optional(),
  treatmentSize: z.number().int().positive().optional(),
  treatmentConversions: z.number().int().min(0).optional(),
  beforeValue: z.number().optional(),
  afterValue: z.number().optional(),
  qualitativeNotes: z.string().max(2000).optional(),
  outcomeAchieved: z.boolean(),
  conclusion: z.string().min(5).max(2000),
  limitations: z.string().max(1500).optional(),
});

export const createRecommendationSchema = z.object({
  productId: z.string().uuid(),
  problemId: z.string().uuid(),
  title: z.string().min(3).max(160),
  summary: z.string().min(5).max(2000),
  recommendedAction: z.string().min(5).max(1500),
  evidenceSummary: z.string().min(3).max(1500).optional(),
  impactScore: z.number().min(0).max(100),
  effortScore: z.number().min(0).max(100),
  confidenceScore: z.number().min(0).max(100),
  frequencyScore: z.number().min(0).max(100).optional(),
  businessImpact: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']).default('HIGH'),
  urgency: z.enum(['IMMEDIATE', 'THIS_QUARTER', 'BACKLOG']).default('THIS_QUARTER'),
  submitImmediately: z.boolean().default(false),
});

export const updateRecommendationSchema = createRecommendationSchema
  .partial()
  .omit({ productId: true, problemId: true, submitImmediately: true });

export const reviewRecommendationSchema = z
  .object({
    action: z.enum(['APPROVE', 'REJECT', 'REQUEST_CHANGES']),
    reviewNotes: z.string().max(2000).optional(),
    managerPriorityOverride: z.number().int().min(1).max(20).nullable().optional(),
    overrideJustification: z.string().max(1000).optional(),
    roadmapQuarter: z.string().max(40).optional(),
    resourceAllocation: z.string().max(200).optional(),
  })
  .superRefine((val, ctx) => {
    if ((val.action === 'REJECT' || val.action === 'REQUEST_CHANGES') && (!val.reviewNotes || val.reviewNotes.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reviewNotes'],
        message: 'Review notes (min 5 characters) are required when rejecting or requesting changes.',
      });
    }
    if (
      val.managerPriorityOverride !== undefined &&
      val.managerPriorityOverride !== null &&
      (!val.overrideJustification || val.overrideJustification.trim().length < 5)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['overrideJustification'],
        message: 'Mandatory justification (min 5 characters) is required when applying a manual priority override.',
      });
    }
  });

export const updateRoadmapAllocationSchema = z.object({
  roadmapQuarter: z.string().min(2).max(40),
  resourceAllocation: z.string().min(2).max(200),
  outcomeStatus: z.enum(['PENDING', 'ON_TRACK', 'ACHIEVED', 'AT_RISK']),
  status: z.enum(['APPROVED', 'IN_ROADMAP']).optional(),
});
