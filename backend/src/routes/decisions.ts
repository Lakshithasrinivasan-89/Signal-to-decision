import { Router } from 'express';
import { authenticate, assertProductAccess, requireRole } from '../middleware/auth';
import { prisma } from '../utils/prisma';
import { BadRequestError, NotFoundError } from '../utils/errors';
import { createDecisionSchema, updateDecisionSchema } from '../validators/schemas';
import { recordAuditLog } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const productId = String(req.query.productId || '');
    if (!productId) throw new BadRequestError('productId is required.');
    await assertProductAccess(req.user!, productId);

    const status = req.query.status ? String(req.query.status) : undefined;
    const search = req.query.search ? String(req.query.search).trim() : undefined;

    const decisions = await prisma.productDecision.findMany({
      where: {
        productId,
        ...(status ? { status: status as any } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                { problemStatement: { contains: search, mode: 'insensitive' } },
                { rationale: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { decidedAt: 'desc' },
      include: {
        problem: { select: { id: true, title: true, status: true } },
        feature: { select: { id: true, title: true, status: true } },
        owner: { select: { id: true, name: true, role: true } },
        prioritizationRun: { select: { id: true, name: true, formulaText: true } },
        alternatives: true,
        experiments: { select: { id: true, name: true, status: true, outcomeAchieved: true } },
      },
    });

    res.json({ success: true, data: decisions });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const decision = await prisma.productDecision.findUnique({
      where: { id: req.params.id },
      include: {
        problem: { include: { evidences: true } },
        feature: {
          include: {
            scores: { orderBy: { createdAt: 'desc' }, take: 1 },
          },
        },
        prioritizationRun: true,
        owner: { select: { id: true, name: true, email: true, role: true } },
        alternatives: true,
        experiments: { include: { results: true } },
      },
    });
    if (!decision) throw new NotFoundError('Product decision not found.');
    await assertProductAccess(req.user!, decision.productId);
    res.json({ success: true, data: decision });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole(['PRODUCT_MANAGER']), async (req, res, next) => {
  try {
    const data = createDecisionSchema.parse(req.body);
    await assertProductAccess(req.user!, data.productId);

    const [problem, feature] = await Promise.all([
      prisma.productProblem.findUnique({ where: { id: data.problemId } }),
      prisma.featureOpportunity.findUnique({ where: { id: data.featureId } }),
    ]);

    if (!problem || problem.productId !== data.productId) {
      throw new BadRequestError('Linked problem does not belong to this product.');
    }
    if (!feature || feature.productId !== data.productId) {
      throw new BadRequestError('Linked feature does not belong to this product.');
    }

    const created = await prisma.productDecision.create({
      data: {
        productId: data.productId,
        problemId: data.problemId,
        featureId: data.featureId,
        prioritizationRunId: data.prioritizationRunId ?? null,
        ownerId: req.user!.id,
        title: data.title,
        problemStatement: data.problemStatement,
        rationale: data.rationale,
        expectedOutcome: data.expectedOutcome,
        supportingEvidence: data.supportingEvidence as any,
        status: data.status,
        isSynthetic: false,
        alternatives: {
          create: data.alternatives.map((a) => ({
            title: a.title,
            reasonRejected: a.reasonRejected,
            estimatedScore: a.estimatedScore ?? null,
          })),
        },
      },
      include: {
        problem: { select: { id: true, title: true } },
        feature: { select: { id: true, title: true } },
        owner: { select: { id: true, name: true, role: true } },
        alternatives: true,
      },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId: data.productId,
      userId: req.user!.id,
      action: 'CREATE_PRODUCT_DECISION',
      entityType: 'ProductDecision',
      entityId: created.id,
      details: { status: created.status, featureId: created.featureId },
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireRole(['PRODUCT_MANAGER']), async (req, res, next) => {
  try {
    const data = updateDecisionSchema.parse(req.body);
    const existing = await prisma.productDecision.findUnique({ where: { id: String(req.params.id) } });
    if (!existing) throw new NotFoundError('Product decision not found.');
    await assertProductAccess(req.user!, existing.productId);

    const updated = await prisma.productDecision.update({
      where: { id: existing.id },
      data,
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId: existing.productId,
      userId: req.user!.id,
      action: 'UPDATE_PRODUCT_DECISION',
      entityType: 'ProductDecision',
      entityId: existing.id,
      details: { status: updated.status },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
