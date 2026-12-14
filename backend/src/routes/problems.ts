import { Router } from 'express';
import { authenticate, assertProductAccess } from '../middleware/auth';
import { prisma } from '../utils/prisma';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';
import { addEvidenceSchema, createProblemSchema, updateProblemSchema } from '../validators/schemas';
import { recordAuditLog } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const productId = String(req.query.productId || '');
    if (!productId) throw new BadRequestError('productId is required.');
    await assertProductAccess(req.user!, productId);

    const status = req.query.status ? String(req.query.status) : undefined;
    const area = req.query.productArea ? String(req.query.productArea) : undefined;

    const problems = await prisma.productProblem.findMany({
      where: {
        productId,
        ...(status ? { status: status as any } : {}),
        ...(area ? { productArea: area } : {}),
      },
      orderBy: [{ feedbackFrequency: 'desc' }, { createdAt: 'desc' }],
      include: {
        evidences: {
          include: {
            cluster: {
              select: {
                id: true,
                title: true,
                size: true,
                avgSentiment: true,
                clusterFeedback: {
                  where: { isRepresentative: true },
                  take: 3,
                  include: { feedback: { select: { id: true, text: true, source: true, date: true } } },
                },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
        features: { select: { id: true, title: true, status: true } },
        createdBy: { select: { id: true, name: true, role: true } },
      },
    });

    res.json({ success: true, data: problems });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = createProblemSchema.parse(req.body);
    await assertProductAccess(req.user!, data.productId);

    const created = await prisma.$transaction(async (tx) => {
      const problem = await tx.productProblem.create({
        data: {
          productId: data.productId,
          createdById: req.user!.id,
          title: data.title,
          description: data.description,
          productArea: data.productArea,
          status: 'UNVALIDATED', // Never auto-validated on creation
          affectedUsersCount: data.affectedUsersCount,
          feedbackFrequency: data.feedbackFrequency,
          funnelDropOffRate: data.funnelDropOffRate ?? null,
          confidenceLevel: data.confidenceLevel,
          isSynthetic: false,
        },
      });

      if (data.clusterId) {
        const cluster = await tx.feedbackCluster.findUnique({ where: { id: data.clusterId } });
        if (cluster && cluster.productId === data.productId) {
          await tx.problemEvidence.create({
            data: {
              problemId: problem.id,
              clusterId: cluster.id,
              createdById: req.user!.id,
              type: 'QUANTITATIVE_FEEDBACK',
              evidenceKind: 'OBSERVED',
              title: `Linked Feedback Cluster: ${cluster.title}`,
              summary: cluster.description,
              metricValue: cluster.size,
              metricUnit: 'feedback items',
            },
          });
        }
      }
      return problem;
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId: data.productId,
      userId: req.user!.id,
      action: 'CREATE_PROBLEM',
      entityType: 'ProductProblem',
      entityId: created.id,
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const problem = await prisma.productProblem.findUnique({
      where: { id: req.params.id },
      include: {
        evidences: {
          include: {
            cluster: {
              include: {
                clusterFeedback: {
                  where: { isRepresentative: true },
                  take: 3,
                  include: { feedback: true },
                },
              },
            },
            dataset: { select: { id: true, name: true, isSynthetic: true } },
            createdBy: { select: { name: true, role: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        features: true,
        decisions: { select: { id: true, title: true, status: true } },
      },
    });
    if (!problem) throw new NotFoundError('Product problem not found.');
    await assertProductAccess(req.user!, problem.productId);
    res.json({ success: true, data: problem });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const data = updateProblemSchema.parse(req.body);
    const existing = await prisma.productProblem.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new NotFoundError('Product problem not found.');
    await assertProductAccess(req.user!, existing.productId);

    if (data.status === 'VALIDATED' && req.user!.role !== 'PRODUCT_MANAGER') {
      throw new ForbiddenError('Only a Product Manager can mark a problem as VALIDATED. Analysts may submit it as UNDER_REVIEW.');
    }

    const updated = await prisma.productProblem.update({
      where: { id: existing.id },
      data,
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId: existing.productId,
      userId: req.user!.id,
      action: 'UPDATE_PROBLEM',
      entityType: 'ProductProblem',
      entityId: existing.id,
      details: { updatedFields: Object.keys(data), status: updated.status },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/evidence', async (req, res, next) => {
  try {
    const data = addEvidenceSchema.parse(req.body);
    const problem = await prisma.productProblem.findUnique({ where: { id: req.params.id } });
    if (!problem) throw new NotFoundError('Product problem not found.');
    await assertProductAccess(req.user!, problem.productId);

    const evidence = await prisma.problemEvidence.create({
      data: {
        problemId: problem.id,
        createdById: req.user!.id,
        type: data.type,
        evidenceKind: data.evidenceKind,
        title: data.title,
        summary: data.summary,
        sourceRef: data.sourceRef ?? null,
        metricValue: data.metricValue ?? null,
        metricUnit: data.metricUnit ?? null,
        clusterId: data.clusterId ?? null,
        datasetId: data.datasetId ?? null,
      },
    });

    res.status(201).json({ success: true, data: evidence });
  } catch (err) {
    next(err);
  }
});

export default router;
