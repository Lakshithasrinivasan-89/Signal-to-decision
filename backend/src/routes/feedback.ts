import { Router } from 'express';
import multer from 'multer';
import { FeedbackSource, SentimentLabel } from '@prisma/client';
import { authenticate, assertProductAccess } from '../middleware/auth';
import { prisma } from '../utils/prisma';
import { BadRequestError, NotFoundError } from '../utils/errors';
import {
  FeedbackColumnMapping,
  getCsvPreview,
  normalizeDedupeText,
  parseCsvBuffer,
  validateFeedbackRows,
} from '../services/csvService';
import {
  callAiClusterPipeline,
  cleanTextDeterministic,
  scoreSentimentDeterministic,
} from '../services/aiClient';
import { mergeClustersSchema, splitClusterSchema, updateClusterSchema } from '../validators/schemas';
import { recordAuditLog } from '../services/auditService';

const router = Router();
router.use(authenticate);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.originalname.toLowerCase().endsWith('.csv') || file.mimetype.includes('csv') || file.mimetype === 'text/plain') {
      cb(null, true);
    } else {
      cb(new BadRequestError('Only .csv files are accepted.'));
    }
  },
});

router.post('/preview', upload.single('file'), (req, res, next) => {
  try {
    if (!req.file) throw new BadRequestError('No CSV file uploaded.');
    const preview = getCsvPreview(req.file.buffer);
    res.json({ success: true, data: preview });
  } catch (err) {
    next(err);
  }
});

router.post('/import', upload.single('file'), async (req, res, next) => {
  try {
    const productId = String(req.body.productId || '');
    const datasetName = String(req.body.datasetName || req.file?.originalname || 'Uploaded Feedback CSV');
    if (!productId) throw new BadRequestError('productId is required.');
    await assertProductAccess(req.user!, productId);
    if (!req.file) throw new BadRequestError('No CSV file uploaded.');

    let mapping: FeedbackColumnMapping;
    try {
      mapping = JSON.parse(String(req.body.columnMapping || '{}'));
    } catch {
      throw new BadRequestError('columnMapping must be valid JSON.');
    }
    if (!mapping.userIdRef || !mapping.text || !mapping.date) {
      throw new BadRequestError('Column mapping must include userIdRef, text, and date.');
    }

    const { records } = parseCsvBuffer(req.file.buffer);
    const existingFeedback = await prisma.feedback.findMany({
      where: { productId },
      select: { userIdRef: true, text: true },
    });
    const existingKeys = new Set(existingFeedback.map((f) => normalizeDedupeText(f.userIdRef, f.text)));

    const { validRows, errors, duplicateCount } = validateFeedbackRows(records, mapping, existingKeys);

    const dataset = await prisma.dataset.create({
      data: {
        productId,
        uploadedById: req.user!.id,
        name: datasetName,
        type: 'FEEDBACK',
        status: 'PROCESSING',
        fileName: req.file.originalname,
        rowCount: records.length,
        validCount: validRows.filter((r) => !r.isDuplicate).length,
        duplicateCount,
        errorCount: errors.length,
        progress: 35,
        validationErrors: errors.slice(0, 50) as any,
        columnMapping: mapping as any,
        isSynthetic: false,
      },
    });

    const uniqueRows = validRows.filter((r) => !r.isDuplicate);
    if (uniqueRows.length > 0) {
      await prisma.feedback.createMany({
        data: uniqueRows.map((row) => {
          const cleaned = cleanTextDeterministic(row.text);
          const sent = row.sentimentLabel
            ? { label: row.sentimentLabel, score: row.sentimentLabel === 'POSITIVE' ? 0.65 : row.sentimentLabel === 'NEGATIVE' ? -0.65 : 0 }
            : scoreSentimentDeterministic(cleaned);
          return {
            productId,
            datasetId: dataset.id,
            externalId: row.externalId,
            userIdRef: row.userIdRef,
            text: row.text,
            cleanedText: cleaned,
            date: row.date,
            source: row.source,
            rating: row.rating,
            productArea: row.productArea,
            sentimentLabel: sent.label,
            sentimentScore: sent.score,
            isDuplicate: false,
            isSynthetic: false,
          };
        }),
      });
    }

    const completed = await prisma.dataset.update({
      where: { id: dataset.id },
      data: { status: 'COMPLETED', progress: 100 },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId,
      userId: req.user!.id,
      action: 'IMPORT_FEEDBACK_CSV',
      entityType: 'Dataset',
      entityId: dataset.id,
      details: {
        rowCount: records.length,
        insertedCount: uniqueRows.length,
        duplicateCount,
        errorCount: errors.length,
      },
    });

    res.status(201).json({
      success: true,
      data: {
        dataset: completed,
        insertedCount: uniqueRows.length,
        duplicateCount,
        errorCount: errors.length,
        validationErrors: errors.slice(0, 50),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/clusters', async (req, res, next) => {
  try {
    const productId = String(req.query.productId || '');
    if (!productId) throw new BadRequestError('productId query parameter is required.');
    await assertProductAccess(req.user!, productId);

    const includeIrrelevant = req.query.includeIrrelevant === 'true';

    const clusters = await prisma.feedbackCluster.findMany({
      where: {
        productId,
        ...(includeIrrelevant ? {} : { isIrrelevant: false }),
      },
      orderBy: { size: 'desc' },
      include: {
        clusterFeedback: {
          orderBy: [{ isRepresentative: 'desc' }, { similarityScore: 'desc' }],
          take: 5,
          include: { feedback: true },
        },
        evidences: {
          include: {
            problem: {
              include: {
                features: { select: { id: true, title: true, status: true } },
              },
            },
          },
        },
      },
    });

    const totalFeedback = await prisma.feedback.count({
      where: { productId, isDuplicate: false },
    });

    const formatted = clusters.map((c) => {
      const relatedFeatures = new Map<string, { id: string; title: string; status: string }>();
      for (const ev of c.evidences) {
        for (const f of ev.problem.features) {
          relatedFeatures.set(f.id, f);
        }
      }
      return {
        id: c.id,
        title: c.title,
        description: c.description,
        keywords: c.keywords,
        size: c.size,
        percentageOfTotal: totalFeedback > 0 ? Number(((c.size / totalFeedback) * 100).toFixed(1)) : 0,
        avgSentiment: c.avgSentiment,
        sentimentDist: c.sentimentDist,
        confidence: c.confidence,
        trendDirection: c.trendDirection,
        isIrrelevant: c.isIrrelevant,
        aiGenerated: c.aiGenerated,
        engineMetadata: c.engineMetadata,
        representativeFeedback: c.clusterFeedback.map((cf) => ({
          id: cf.feedback.id,
          text: cf.feedback.text,
          source: cf.feedback.source,
          date: cf.feedback.date,
          sentimentLabel: cf.feedback.sentimentLabel,
          similarityScore: cf.similarityScore,
          isRepresentative: cf.isRepresentative,
        })),
        relatedFeatures: Array.from(relatedFeatures.values()),
      };
    });

    res.json({ success: true, data: { totalFeedback, clusters: formatted } });
  } catch (err) {
    next(err);
  }
});

router.post('/clusters/analyze', async (req, res, next) => {
  try {
    const productId = String(req.body.productId || '');
    const algorithm = (req.body.algorithm || 'auto') as 'auto' | 'kmeans' | 'hdbscan';
    const numClusters = req.body.numClusters ? Number(req.body.numClusters) : undefined;
    if (!productId) throw new BadRequestError('productId is required.');
    await assertProductAccess(req.user!, productId);

    const feedbacks = await prisma.feedback.findMany({
      where: { productId, isDuplicate: false },
      orderBy: { date: 'desc' },
      take: 1500,
    });

    if (feedbacks.length === 0) {
      throw new BadRequestError('No feedback records found to cluster.');
    }

    const aiResult = await callAiClusterPipeline(
      feedbacks.map((f) => ({
        id: f.id,
        text: f.text,
        date: f.date.toISOString(),
        source: f.source,
        rating: f.rating,
        product_area: f.productArea,
      })),
      algorithm,
      numClusters
    );

    await prisma.$transaction(async (tx) => {
      // Update cleaned text & sentiment from AI pipeline
      for (const s of aiResult.sentiments) {
        await tx.feedback.update({
          where: { id: s.id },
          data: {
            cleanedText: s.cleaned_text,
            sentimentLabel: s.sentiment_label,
            sentimentScore: s.sentiment_score,
          },
        });
      }

      // Replace old clusters for this product cleanly
      await tx.feedbackCluster.deleteMany({ where: { productId } });

      for (const cl of aiResult.clusters) {
        const created = await tx.feedbackCluster.create({
          data: {
            productId,
            title: cl.title,
            description: cl.description,
            keywords: cl.keywords,
            size: cl.size,
            avgSentiment: cl.avg_sentiment,
            sentimentDist: cl.sentiment_dist as any,
            confidence: cl.confidence,
            trendDirection: cl.trend_direction,
            aiGenerated: true,
            engineMetadata: {
              engineUsed: aiResult.engine_used,
              embeddingModel: aiResult.embedding_model,
              clusteringAlgorithm: aiResult.clustering_algorithm,
              isFallback: aiResult.is_fallback,
              silhouetteScore: aiResult.silhouette_score,
            },
          },
        });
        await tx.clusterFeedback.createMany({
          data: cl.members.map((m) => ({
            clusterId: created.id,
            feedbackId: m.feedback_id,
            similarityScore: m.similarity_score,
            isRepresentative: m.is_representative,
          })),
        });
      }
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId,
      userId: req.user!.id,
      action: 'RUN_NLP_CLUSTERING',
      entityType: 'FeedbackCluster',
      entityId: productId,
      details: {
        totalAnalyzed: aiResult.total_analyzed,
        clusterCount: aiResult.clusters.length,
        embeddingModel: aiResult.embedding_model,
        algorithm: aiResult.clustering_algorithm,
      },
    });

    res.json({
      success: true,
      data: {
        totalAnalyzed: aiResult.total_analyzed,
        clusterCount: aiResult.clusters.length,
        engineUsed: aiResult.engine_used,
        embeddingModel: aiResult.embedding_model,
        clusteringAlgorithm: aiResult.clustering_algorithm,
        silhouetteScore: aiResult.silhouette_score,
        isFallback: aiResult.is_fallback,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/clusters/:id', async (req, res, next) => {
  try {
    const data = updateClusterSchema.parse(req.body);
    const existing = await prisma.feedbackCluster.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new NotFoundError('Cluster not found.');
    await assertProductAccess(req.user!, existing.productId);

    const updated = await prisma.feedbackCluster.update({
      where: { id: existing.id },
      data,
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/clusters/merge', async (req, res, next) => {
  try {
    const data = mergeClustersSchema.parse(req.body);
    await assertProductAccess(req.user!, data.productId);

    const sources = await prisma.feedbackCluster.findMany({
      where: { id: { in: data.sourceClusterIds }, productId: data.productId },
      include: { clusterFeedback: { include: { feedback: true } } },
    });
    if (sources.length < 2) throw new BadRequestError('At least 2 valid clusters are required to merge.');

    const uniqueFb = new Map<string, { sentimentLabel: SentimentLabel; sentimentScore: number; sim: number }>();
    const keywords = new Set<string>();
    for (const c of sources) {
      c.keywords.forEach((k) => keywords.add(k));
      for (const cf of c.clusterFeedback) {
        if (!uniqueFb.has(cf.feedbackId)) {
          uniqueFb.set(cf.feedbackId, {
            sentimentLabel: cf.feedback.sentimentLabel,
            sentimentScore: cf.feedback.sentimentScore,
            sim: cf.similarityScore,
          });
        }
      }
    }

    const dist = { POSITIVE: 0, NEUTRAL: 0, NEGATIVE: 0 };
    let sentSum = 0;
    for (const item of uniqueFb.values()) {
      dist[item.sentimentLabel]++;
      sentSum += item.sentimentScore;
    }

    const merged = await prisma.$transaction(async (tx) => {
      const created = await tx.feedbackCluster.create({
        data: {
          productId: data.productId,
          title: data.newTitle,
          description: `Merged cluster combining: ${sources.map((s) => s.title).join(' + ')}`,
          keywords: Array.from(keywords).slice(0, 6),
          size: uniqueFb.size,
          avgSentiment: uniqueFb.size ? Number((sentSum / uniqueFb.size).toFixed(4)) : 0,
          sentimentDist: dist,
          confidence: Number(
            (sources.reduce((a, b) => a + b.confidence, 0) / sources.length).toFixed(1)
          ),
          trendDirection: 'STABLE',
          aiGenerated: false,
        },
      });
      await tx.clusterFeedback.createMany({
        data: Array.from(uniqueFb.entries()).map(([feedbackId, v], idx) => ({
          clusterId: created.id,
          feedbackId,
          similarityScore: v.sim,
          isRepresentative: idx < 3,
        })),
      });
      await tx.feedbackCluster.deleteMany({ where: { id: { in: data.sourceClusterIds } } });
      return created;
    });

    res.json({ success: true, data: merged });
  } catch (err) {
    next(err);
  }
});

router.post('/clusters/:id/split', async (req, res, next) => {
  try {
    const data = splitClusterSchema.parse(req.body);
    const cluster = await prisma.feedbackCluster.findUnique({
      where: { id: req.params.id },
      include: { clusterFeedback: { include: { feedback: true } } },
    });
    if (!cluster) throw new NotFoundError('Cluster not found.');
    await assertProductAccess(req.user!, cluster.productId);

    const kws = data.splitKeywords.map((k) => k.toLowerCase());
    const matched = cluster.clusterFeedback.filter((cf) =>
      kws.some((kw) => cf.feedback.text.toLowerCase().includes(kw))
    );
    if (matched.length === 0 || matched.length === cluster.clusterFeedback.length) {
      throw new BadRequestError(
        'Split keywords must match at least 1 feedback item and leave at least 1 item in the original cluster.'
      );
    }

    const remaining = cluster.clusterFeedback.filter(
      (cf) => !matched.some((m) => m.feedbackId === cf.feedbackId)
    );

    const summarize = (list: typeof matched) => {
      const dist = { POSITIVE: 0, NEUTRAL: 0, NEGATIVE: 0 };
      let sum = 0;
      for (const cf of list) {
        dist[cf.feedback.sentimentLabel]++;
        sum += cf.feedback.sentimentScore;
      }
      return {
        size: list.length,
        avgSentiment: Number((sum / list.length).toFixed(4)),
        sentimentDist: dist,
      };
    };

    const newStats = summarize(matched);
    const remStats = summarize(remaining);

    const splitResult = await prisma.$transaction(async (tx) => {
      const created = await tx.feedbackCluster.create({
        data: {
          productId: cluster.productId,
          title: data.newClusterTitle,
          description: `Split from "${cluster.title}" matching keywords: ${data.splitKeywords.join(', ')}.`,
          keywords: data.splitKeywords.slice(0, 5),
          ...newStats,
          confidence: cluster.confidence,
          trendDirection: 'STABLE',
          aiGenerated: false,
        },
      });
      await tx.clusterFeedback.deleteMany({
        where: { clusterId: cluster.id, feedbackId: { in: matched.map((m) => m.feedbackId) } },
      });
      await tx.clusterFeedback.createMany({
        data: matched.map((m, idx) => ({
          clusterId: created.id,
          feedbackId: m.feedbackId,
          similarityScore: m.similarityScore,
          isRepresentative: idx < 3,
        })),
      });
      await tx.feedbackCluster.update({
        where: { id: cluster.id },
        data: remStats,
      });
      return created;
    });

    res.json({ success: true, data: splitResult });
  } catch (err) {
    next(err);
  }
});

router.get('/clusters/export', async (req, res, next) => {
  try {
    const productId = String(req.query.productId || '');
    if (!productId) throw new BadRequestError('productId is required.');
    await assertProductAccess(req.user!, productId);

    const clusters = await prisma.feedbackCluster.findMany({
      where: { productId },
      orderBy: { size: 'desc' },
    });

    const header = 'cluster_id,title,size,avg_sentiment,confidence,trend,keywords,is_irrelevant\n';
    const rows = clusters
      .map(
        (c) =>
          `"${c.id}","${c.title.replace(/"/g, '""')}",${c.size},${c.avgSentiment},${c.confidence},${c.trendDirection},"${c.keywords.join('; ')}",${c.isIrrelevant}`
      )
      .join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="feedback_clusters.csv"');
    res.send(header + rows);
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const productId = String(req.query.productId || '');
    if (!productId) throw new BadRequestError('productId query parameter is required.');
    await assertProductAccess(req.user!, productId);

    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 20)));
    const search = req.query.search ? String(req.query.search).trim() : undefined;
    const source = req.query.source ? (String(req.query.source) as FeedbackSource) : undefined;
    const sentiment = req.query.sentiment ? (String(req.query.sentiment) as SentimentLabel) : undefined;
    const productArea = req.query.productArea ? String(req.query.productArea) : undefined;
    const clusterId = req.query.clusterId ? String(req.query.clusterId) : undefined;

    const where: any = {
      productId,
      isDuplicate: false,
      ...(source ? { source } : {}),
      ...(sentiment ? { sentimentLabel: sentiment } : {}),
      ...(productArea ? { productArea } : {}),
      ...(search
        ? {
            OR: [
              { text: { contains: search, mode: 'insensitive' } },
              { userIdRef: { contains: search, mode: 'insensitive' } },
              { productArea: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(clusterId ? { clusterMappings: { some: { clusterId } } } : {}),
    };

    const [total, items, sentimentStats] = await Promise.all([
      prisma.feedback.count({ where }),
      prisma.feedback.findMany({
        where,
        orderBy: { date: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          clusterMappings: {
            include: { cluster: { select: { id: true, title: true } } },
          },
        },
      }),
      prisma.feedback.groupBy({
        by: ['sentimentLabel'],
        where: { productId, isDuplicate: false },
        _count: { _all: true },
      }),
    ]);

    res.json({
      success: true,
      data: {
        items,
        pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
        sentimentDistribution: sentimentStats.reduce(
          (acc, s) => ({ ...acc, [s.sentimentLabel]: s._count._all }),
          { POSITIVE: 0, NEUTRAL: 0, NEGATIVE: 0 }
        ),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const item = await prisma.feedback.findUnique({
      where: { id: req.params.id },
      include: {
        clusterMappings: { include: { cluster: true } },
        dataset: { select: { id: true, name: true, isSynthetic: true } },
      },
    });
    if (!item) throw new NotFoundError('Feedback record not found.');
    await assertProductAccess(req.user!, item.productId);
    res.json({ success: true, data: item });
  } catch (err) {
    next(err);
  }
});

export default router;
