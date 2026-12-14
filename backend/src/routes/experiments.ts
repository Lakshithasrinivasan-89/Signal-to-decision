import { Router } from 'express';
import { authenticate, assertProductAccess, requireRole } from '../middleware/auth';
import { prisma } from '../utils/prisma';
import { BadRequestError, NotFoundError } from '../utils/errors';
import { createExperimentSchema, evaluateExperimentSchema } from '../validators/schemas';
import { evaluateAbTest, evaluateNonRandomized } from '../services/experimentService';
import { recordAuditLog } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const productId = String(req.query.productId || '');
    if (!productId) throw new BadRequestError('productId is required.');
    await assertProductAccess(req.user!, productId);

    const experiments = await prisma.experiment.findMany({
      where: { productId },
      orderBy: { startDate: 'desc' },
      include: {
        decision: { select: { id: true, title: true, status: true } },
        createdBy: { select: { name: true, role: true } },
        results: { orderBy: { evaluatedAt: 'desc' } },
      },
    });

    res.json({ success: true, data: experiments });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole(['PRODUCT_MANAGER']), async (req, res, next) => {
  try {
    const data = createExperimentSchema.parse(req.body);
    await assertProductAccess(req.user!, data.productId);

    const decision = await prisma.productDecision.findUnique({ where: { id: data.decisionId } });
    if (!decision || decision.productId !== data.productId) {
      throw new BadRequestError('Linked decisionId does not belong to this product.');
    }

    const created = await prisma.experiment.create({
      data: {
        productId: data.productId,
        decisionId: data.decisionId,
        createdById: req.user!.id,
        name: data.name,
        hypothesis: data.hypothesis,
        targetMetric: data.targetMetric,
        baselineMetric: data.baselineMetric,
        expectedImprovement: data.expectedImprovement,
        experimentType: data.experimentType,
        status: 'RUNNING',
        startDate: new Date(data.startDate),
        endDate: data.endDate ? new Date(data.endDate) : null,
        sampleSize: data.sampleSize ?? null,
        isSynthetic: false,
      },
      include: {
        decision: { select: { id: true, title: true } },
        results: true,
      },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId: data.productId,
      userId: req.user!.id,
      action: 'CREATE_EXPERIMENT',
      entityType: 'Experiment',
      entityId: created.id,
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/evaluate', requireRole(['PRODUCT_MANAGER']), async (req, res, next) => {
  try {
    const data = evaluateExperimentSchema.parse(req.body);
    const experiment = await prisma.experiment.findUnique({ where: { id: String(req.params.id) } });
    if (!experiment) throw new NotFoundError('Experiment not found.');
    await assertProductAccess(req.user!, experiment.productId);

    let computedResult: any;
    let totalSample = experiment.sampleSize;

    if (experiment.experimentType === 'AB_TEST') {
      if (
        data.controlSize === undefined ||
        data.controlConversions === undefined ||
        data.treatmentSize === undefined ||
        data.treatmentConversions === undefined
      ) {
        throw new BadRequestError(
          'A/B test evaluation requires controlSize, controlConversions, treatmentSize, and treatmentConversions.'
        );
      }
      const stats = evaluateAbTest({
        controlSize: data.controlSize,
        controlConversions: data.controlConversions,
        treatmentSize: data.treatmentSize,
        treatmentConversions: data.treatmentConversions,
      });
      totalSample = data.controlSize + data.treatmentSize;
      computedResult = {
        controlSize: data.controlSize,
        controlConversions: data.controlConversions,
        treatmentSize: data.treatmentSize,
        treatmentConversions: data.treatmentConversions,
        ...stats,
      };
    } else {
      if (data.beforeValue === undefined || data.afterValue === undefined) {
        throw new BadRequestError('Non-randomized evaluation requires beforeValue and afterValue.');
      }
      computedResult = evaluateNonRandomized(experiment.experimentType, {
        beforeValue: data.beforeValue,
        afterValue: data.afterValue,
        qualitativeNotes: data.qualitativeNotes,
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.experimentResult.create({
        data: {
          experimentId: experiment.id,
          ...computedResult,
        },
      });

      const nextStatus =
        experiment.experimentType === 'AB_TEST' && !computedResult.isStatisticallySignificant
          ? 'INCONCLUSIVE'
          : 'EVALUATED';

      return tx.experiment.update({
        where: { id: experiment.id },
        data: {
          status: nextStatus,
          endDate: experiment.endDate ?? new Date(),
          sampleSize: totalSample,
          outcomeAchieved: data.outcomeAchieved,
          conclusion: data.conclusion,
          limitations: data.limitations ?? computedResult.assumptionsNotes,
        },
        include: {
          decision: { select: { id: true, title: true } },
          results: { orderBy: { evaluatedAt: 'desc' } },
        },
      });
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId: experiment.productId,
      userId: req.user!.id,
      action: 'EVALUATE_EXPERIMENT',
      entityType: 'Experiment',
      entityId: experiment.id,
      details: {
        experimentType: experiment.experimentType,
        isSignificant: computedResult.isStatisticallySignificant,
        outcomeAchieved: data.outcomeAchieved,
      },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
