import { Router } from 'express';
import { authenticate, assertProductAccess, requireRole } from '../middleware/auth';
import { prisma } from '../utils/prisma';
import { BadRequestError, NotFoundError } from '../utils/errors';
import {
  BUILTIN_SENSITIVITY_SCENARIOS,
  buildFormulaText,
  DEFAULT_WEIGHTS,
  FeatureInputForScoring,
  runSensitivityComparison,
  scoreFeatures,
} from '../services/prioritizationService';
import {
  overrideSchema,
  runPrioritizationSchema,
  sensitivitySchema,
} from '../validators/schemas';
import { recordAuditLog } from '../services/auditService';

const router = Router();
router.use(authenticate);

async function loadFeaturesForScoring(productId: string): Promise<FeatureInputForScoring[]> {
  const features = await prisma.featureOpportunity.findMany({
    where: { productId, status: { not: 'ARCHIVED' } },
    include: {
      problem: {
        select: {
          id: true,
          title: true,
          status: true,
          _count: { select: { evidences: true } },
        },
      },
    },
  });

  return features.map((f) => ({
    id: f.id,
    title: f.title,
    problemId: f.problemId,
    problemTitle: f.problem.title,
    problemStatus: f.problem.status,
    impactScore: f.impactScore,
    impactSource: f.impactSource,
    frequencyRaw: f.frequencyRaw,
    confidenceScore: f.confidenceScore,
    confidenceSource: f.confidenceSource,
    effortScore: f.effortScore,
    effortSource: f.effortSource,
    evidenceSummary: f.evidenceSummary,
    missingDataNotes: f.missingDataNotes,
    evidenceCount: f.problem._count.evidences,
  }));
}

router.post('/run', requireRole(['PRODUCT_MANAGER']), async (req, res, next) => {
  try {
    const data = runPrioritizationSchema.parse(req.body);
    await assertProductAccess(req.user!, data.productId);

    const features = await loadFeaturesForScoring(data.productId);
    if (features.length === 0) {
      throw new BadRequestError('No active feature opportunities exist for this product.');
    }

    const weights = {
      impactWeight: data.impactWeight,
      frequencyWeight: data.frequencyWeight,
      confidenceWeight: data.confidenceWeight,
      effortWeight: data.effortWeight,
    };

    const scored = scoreFeatures(features, weights, data.normalizationMethod);
    const formulaText = buildFormulaText(weights, data.normalizationMethod);

    const run = await prisma.$transaction(async (tx) => {
      const createdRun = await tx.prioritizationRun.create({
        data: {
          productId: data.productId,
          createdById: req.user!.id,
          name:
            data.name ||
            `Run (${weights.impactWeight}/${weights.frequencyWeight}/${weights.confidenceWeight}/${weights.effortWeight})`,
          ...weights,
          normalizationMethod: data.normalizationMethod,
          formulaText,
          scenarioName: data.scenarioName ?? 'Custom Configuration',
        },
      });

      await tx.prioritizationScore.createMany({
        data: scored.map((s) => ({
          runId: createdRun.id,
          featureId: s.featureId,
          rank: s.rank,
          impactNormalized: s.impactNormalized,
          frequencyNormalized: s.frequencyNormalized,
          confidenceNormalized: s.confidenceNormalized,
          effortNormalized: s.effortNormalized,
          priorityScore: s.priorityScore,
          explanation: s.explanation,
          confidenceWarnings: s.confidenceWarnings,
          missingDataFlags: s.missingDataFlags,
          scoreBreakdown: s.scoreBreakdown as any,
        })),
      });

      return tx.prioritizationRun.findUnique({
        where: { id: createdRun.id },
        include: {
          createdBy: { select: { name: true, role: true } },
          scores: {
            orderBy: { rank: 'asc' },
            include: {
              feature: { include: { problem: { select: { id: true, title: true, status: true } } } },
            },
          },
          overrides: {
            orderBy: { createdAt: 'desc' },
            include: { user: { select: { name: true, role: true } }, feature: { select: { title: true } } },
          },
        },
      });
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId: data.productId,
      userId: req.user!.id,
      action: 'RUN_PRIORITIZATION',
      entityType: 'PrioritizationRun',
      entityId: run!.id,
      details: { weights, normalizationMethod: data.normalizationMethod },
    });

    res.status(201).json({ success: true, data: run });
  } catch (err) {
    next(err);
  }
});

router.get('/runs', async (req, res, next) => {
  try {
    const productId = String(req.query.productId || '');
    if (!productId) throw new BadRequestError('productId is required.');
    await assertProductAccess(req.user!, productId);

    const runs = await prisma.prioritizationRun.findMany({
      where: { productId },
      orderBy: { createdAt: 'desc' },
      include: {
        createdBy: { select: { name: true, role: true } },
        scores: {
          orderBy: { rank: 'asc' },
          include: {
            feature: {
              include: { problem: { select: { id: true, title: true, status: true } } },
            },
          },
        },
        overrides: {
          orderBy: { createdAt: 'desc' },
          include: {
            user: { select: { name: true, role: true } },
            feature: { select: { title: true } },
          },
        },
      },
    });

    res.json({
      success: true,
      data: {
        runs,
        builtinScenarios: BUILTIN_SENSITIVITY_SCENARIOS,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/runs/:id', async (req, res, next) => {
  try {
    const run = await prisma.prioritizationRun.findUnique({
      where: { id: req.params.id },
      include: {
        createdBy: { select: { name: true, role: true } },
        scores: {
          orderBy: { rank: 'asc' },
          include: {
            feature: {
              include: { problem: { select: { id: true, title: true, status: true } } },
            },
          },
        },
        overrides: {
          orderBy: { createdAt: 'desc' },
          include: { user: { select: { name: true, role: true } }, feature: { select: { title: true } } },
        },
      },
    });
    if (!run) throw new NotFoundError('Prioritization run not found.');
    await assertProductAccess(req.user!, run.productId);
    res.json({ success: true, data: run });
  } catch (err) {
    next(err);
  }
});

router.post('/sensitivity', async (req, res, next) => {
  try {
    const data = sensitivitySchema.parse(req.body);
    await assertProductAccess(req.user!, data.productId);

    const features = await loadFeaturesForScoring(data.productId);
    if (features.length === 0) {
      throw new BadRequestError('No active features found for sensitivity analysis.');
    }

    let baselineWeights = DEFAULT_WEIGHTS;
    let baselineMethod = data.normalizationMethod;
    if (data.baselineRunId) {
      const baseRun = await prisma.prioritizationRun.findUnique({ where: { id: data.baselineRunId } });
      if (baseRun && baseRun.productId === data.productId) {
        baselineWeights = {
          impactWeight: baseRun.impactWeight,
          frequencyWeight: baseRun.frequencyWeight,
          confidenceWeight: baseRun.confidenceWeight,
          effortWeight: baseRun.effortWeight,
        };
        baselineMethod = baseRun.normalizationMethod;
      }
    }

    const result = runSensitivityComparison(
      features,
      baselineWeights,
      {
        impactWeight: data.impactWeight,
        frequencyWeight: data.frequencyWeight,
        confidenceWeight: data.confidenceWeight,
        effortWeight: data.effortWeight,
      },
      baselineMethod,
      data.scenarioName
    );

    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.post('/overrides', requireRole(['PRODUCT_MANAGER']), async (req, res, next) => {
  try {
    const data = overrideSchema.parse(req.body);
    const run = await prisma.prioritizationRun.findUnique({
      where: { id: data.runId },
      include: { scores: true },
    });
    if (!run) throw new NotFoundError('Prioritization run not found.');
    await assertProductAccess(req.user!, run.productId);

    const scoreRow = run.scores.find((s) => s.featureId === data.featureId);
    if (!scoreRow) {
      throw new BadRequestError('Feature is not present in the specified prioritization run.');
    }

    // Store override independently without mutating original PrioritizationScore
    const override = await prisma.prioritizationOverride.create({
      data: {
        runId: run.id,
        featureId: data.featureId,
        userId: req.user!.id,
        originalRank: scoreRow.rank,
        newRank: data.newRank,
        originalScore: scoreRow.priorityScore,
        newPriorityLabel: data.newPriorityLabel,
        reason: data.reason,
        supportingEvidence: data.supportingEvidence ?? null,
      },
      include: {
        user: { select: { name: true, role: true } },
        feature: { select: { title: true } },
      },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId: run.productId,
      userId: req.user!.id,
      action: 'OVERRIDE_PRIORITIZATION',
      entityType: 'PrioritizationOverride',
      entityId: override.id,
      details: {
        runId: run.id,
        featureId: data.featureId,
        originalRank: scoreRow.rank,
        newRank: data.newRank,
        reason: data.reason,
      },
    });

    res.status(201).json({ success: true, data: override });
  } catch (err) {
    next(err);
  }
});

export default router;
