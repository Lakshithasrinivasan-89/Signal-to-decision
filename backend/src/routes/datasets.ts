import { Router } from 'express';
import multer from 'multer';
import { authenticate, assertProductAccess, requireRole } from '../middleware/auth';
import { prisma } from '../utils/prisma';
import { BadRequestError, NotFoundError } from '../utils/errors';
import { parseCsvBuffer } from '../services/csvService';
import { cleanTextDeterministic, scoreSentimentDeterministic, callAiInsight } from '../services/aiClient';
import { recordAuditLog } from '../services/auditService';

const router = Router();
router.use(authenticate);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

router.get('/datasets', async (req, res, next) => {
  try {
    const productId = String(req.query.productId || '');
    if (!productId) throw new BadRequestError('productId is required.');
    await assertProductAccess(req.user!, productId);

    const datasets = await prisma.dataset.findMany({
      where: { productId },
      orderBy: { createdAt: 'desc' },
      include: { uploadedBy: { select: { name: true, role: true } } },
    });
    res.json({ success: true, data: datasets });
  } catch (err) {
    next(err);
  }
});

/**
 * Supports INTERVIEWS and EXPERIMENTS CSV ingestion from the Data Sources workspace.
 */
router.post('/datasets/import', upload.single('file'), async (req, res, next) => {
  try {
    const productId = String(req.body.productId || '');
    const type = String(req.body.type || 'INTERVIEWS') as 'INTERVIEWS' | 'EXPERIMENTS';
    const datasetName = String(req.body.datasetName || req.file?.originalname || 'Uploaded Dataset');
    if (!productId) throw new BadRequestError('productId is required.');
    await assertProductAccess(req.user!, productId);
    if (!req.file) throw new BadRequestError('No CSV file uploaded.');

    const { records } = parseCsvBuffer(req.file.buffer);
    const dataset = await prisma.dataset.create({
      data: {
        productId,
        uploadedById: req.user!.id,
        name: datasetName,
        type,
        status: 'COMPLETED',
        fileName: req.file.originalname,
        rowCount: records.length,
        validCount: records.length,
        duplicateCount: 0,
        errorCount: 0,
        progress: 100,
        isSynthetic: false,
      },
    });

    if (type === 'INTERVIEWS') {
      const rows = records
        .map((r, i) => {
          const text = r.observation || r.text || r.notes || Object.values(r)[0] || '';
          if (!text.trim()) return null;
          const cleaned = cleanTextDeterministic(text);
          const sent = scoreSentimentDeterministic(cleaned);
          return {
            productId,
            datasetId: dataset.id,
            externalId: r.id || `INT-${Date.now()}-${i}`,
            userIdRef: r.user_id || r.participant || `participant_${i + 1}`,
            text,
            cleanedText: cleaned,
            date: r.date && !Number.isNaN(new Date(r.date).getTime()) ? new Date(r.date) : new Date(),
            source: 'USER_INTERVIEW' as const,
            rating: null,
            productArea: r.product_area || r.area || 'Research',
            sentimentLabel: sent.label,
            sentimentScore: sent.score,
            isDuplicate: false,
            isSynthetic: false,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (rows.length > 0) {
        await prisma.feedback.createMany({ data: rows });
      }
    }

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId,
      userId: req.user!.id,
      action: `IMPORT_${type}_CSV`,
      entityType: 'Dataset',
      entityId: dataset.id,
      details: { rowCount: records.length },
    });

    res.status(201).json({ success: true, data: { dataset, rowsProcessed: records.length } });
  } catch (err) {
    next(err);
  }
});

router.post('/datasets/:id/reprocess', async (req, res, next) => {
  try {
    const dataset = await prisma.dataset.findUnique({ where: { id: String(req.params.id) } });
    if (!dataset) throw new NotFoundError('Dataset not found.');
    await assertProductAccess(req.user!, dataset.productId);

    const feedbackItems = await prisma.feedback.findMany({ where: { datasetId: dataset.id } });
    for (const fb of feedbackItems) {
      const cleaned = cleanTextDeterministic(fb.text);
      const sent = scoreSentimentDeterministic(cleaned);
      await prisma.feedback.update({
        where: { id: fb.id },
        data: { cleanedText: cleaned, sentimentLabel: sent.label, sentimentScore: sent.score },
      });
    }

    const updated = await prisma.dataset.update({
      where: { id: dataset.id },
      data: { status: 'COMPLETED', progress: 100, updatedAt: new Date() },
    });

    res.json({ success: true, data: { dataset: updated, reprocessedFeedbackCount: feedbackItems.length } });
  } catch (err) {
    next(err);
  }
});

router.delete('/datasets/:id', requireRole(['PRODUCT_MANAGER']), async (req, res, next) => {
  try {
    const dataset = await prisma.dataset.findUnique({ where: { id: String(req.params.id) } });
    if (!dataset) throw new NotFoundError('Dataset not found.');
    await assertProductAccess(req.user!, dataset.productId);

    await prisma.$transaction(async (tx) => {
      await tx.feedback.deleteMany({ where: { datasetId: dataset.id } });
      await tx.productEvent.deleteMany({ where: { datasetId: dataset.id } });
      await tx.dataset.delete({ where: { id: dataset.id } });
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId: dataset.productId,
      userId: req.user!.id,
      action: 'DELETE_DATASET',
      entityType: 'Dataset',
      entityId: dataset.id,
      details: { fileName: dataset.fileName },
    });

    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

router.get('/audit', async (req, res, next) => {
  try {
    const productId = req.query.productId ? String(req.query.productId) : undefined;
    if (productId) await assertProductAccess(req.user!, productId);

    const logs = await prisma.auditLog.findMany({
      where: {
        organizationId: req.user!.organizationId,
        ...(productId ? { productId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: { user: { select: { name: true, role: true } } },
    });
    res.json({ success: true, data: logs });
  } catch (err) {
    next(err);
  }
});

router.get('/search', async (req, res, next) => {
  try {
    const productId = String(req.query.productId || '');
    const q = String(req.query.q || '').trim();
    if (!productId) throw new BadRequestError('productId is required.');
    await assertProductAccess(req.user!, productId);
    if (!q) return res.json({ success: true, data: { feedback: [], problems: [], features: [], decisions: [] } });

    const [feedback, problems, features, decisions] = await Promise.all([
      prisma.feedback.findMany({
        where: { productId, text: { contains: q, mode: 'insensitive' } },
        take: 5,
        select: { id: true, text: true, source: true, productArea: true },
      }),
      prisma.productProblem.findMany({
        where: { productId, title: { contains: q, mode: 'insensitive' } },
        take: 5,
        select: { id: true, title: true, status: true },
      }),
      prisma.featureOpportunity.findMany({
        where: { productId, title: { contains: q, mode: 'insensitive' } },
        take: 5,
        select: { id: true, title: true, status: true },
      }),
      prisma.productDecision.findMany({
        where: { productId, title: { contains: q, mode: 'insensitive' } },
        take: 5,
        select: { id: true, title: true, status: true },
      }),
    ]);

    res.json({ success: true, data: { feedback, problems, features, decisions } });
  } catch (err) {
    next(err);
  }
});

router.post('/ai/insight', async (req, res, next) => {
  try {
    const { kind, context } = req.body;
    if (!kind || !context) throw new BadRequestError('kind and context are required.');
    const insight = await callAiInsight(String(kind), context);
    res.json({ success: true, data: insight });
  } catch (err) {
    next(err);
  }
});

export default router;
