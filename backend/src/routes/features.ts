import { Router } from 'express';
import { authenticate, assertProductAccess, requireRole } from '../middleware/auth';
import { prisma } from '../utils/prisma';
import { BadRequestError, NotFoundError } from '../utils/errors';
import { createFeatureSchema, updateFeatureSchema } from '../validators/schemas';
import { recordAuditLog } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const productId = String(req.query.productId || '');
    if (!productId) throw new BadRequestError('productId is required.');
    await assertProductAccess(req.user!, productId);

    const features = await prisma.featureOpportunity.findMany({
      where: { productId },
      orderBy: { createdAt: 'desc' },
      include: {
        problem: {
          select: {
            id: true,
            title: true,
            status: true,
            productArea: true,
            _count: { select: { evidences: true } },
          },
        },
        scores: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    res.json({ success: true, data: features });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole(['PRODUCT_MANAGER']), async (req, res, next) => {
  try {
    const data = createFeatureSchema.parse(req.body);
    await assertProductAccess(req.user!, data.productId);

    const problem = await prisma.productProblem.findUnique({ where: { id: data.problemId } });
    if (!problem || problem.productId !== data.productId) {
      throw new BadRequestError('Linked problemId does not belong to this product.');
    }

    const created = await prisma.featureOpportunity.create({
      data: {
        productId: data.productId,
        problemId: data.problemId,
        createdById: req.user!.id,
        title: data.title,
        description: data.description,
        targetUsers: data.targetUsers,
        impactScore: data.impactScore,
        impactSource: data.impactSource,
        effortScore: data.effortScore,
        effortSource: data.effortSource,
        confidenceScore: data.confidenceScore,
        confidenceSource: data.confidenceSource,
        frequencyRaw: data.frequencyRaw || problem.affectedUsersCount,
        evidenceSummary: data.evidenceSummary,
        missingDataNotes: data.missingDataNotes ?? null,
        isSynthetic: false,
      },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId: data.productId,
      userId: req.user!.id,
      action: 'CREATE_FEATURE_OPPORTUNITY',
      entityType: 'FeatureOpportunity',
      entityId: created.id,
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireRole(['PRODUCT_MANAGER']), async (req, res, next) => {
  try {
    const data = updateFeatureSchema.parse(req.body);
    const existing = await prisma.featureOpportunity.findUnique({ where: { id: String(req.params.id) } });
    if (!existing) throw new NotFoundError('Feature opportunity not found.');
    await assertProductAccess(req.user!, existing.productId);

    const updated = await prisma.featureOpportunity.update({
      where: { id: existing.id },
      data,
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
