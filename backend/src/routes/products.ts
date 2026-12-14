import { Router } from 'express';
import { FeedbackSource, SentimentLabel } from '@prisma/client';
import { authenticate, assertProductAccess } from '../middleware/auth';
import { prisma } from '../utils/prisma';
import { createProductSchema } from '../validators/schemas';
import { calculateFunnelMetrics } from '../services/analyticsService';
import { BadRequestError } from '../utils/errors';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const memberships = await prisma.productMembership.findMany({
      where: {
        userId: req.user!.id,
        product: { organizationId: req.user!.organizationId },
      },
      include: {
        product: {
          include: {
            _count: {
              select: {
                feedbacks: true,
                events: true,
                problems: true,
                features: true,
                decisions: true,
              },
            },
          },
        },
      },
      orderBy: { product: { createdAt: 'asc' } },
    });

    res.json({
      success: true,
      data: memberships.map((m) => ({
        ...m.product,
        membershipRole: m.role,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = createProductSchema.parse(req.body);
    const slug = `${data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString(36)}`;

    const product = await prisma.$transaction(async (tx) => {
      const p = await tx.product.create({
        data: {
          organizationId: req.user!.organizationId,
          name: data.name,
          slug,
          description: data.description ?? null,
          isDemo: false,
        },
      });
      await tx.productMembership.create({
        data: {
          userId: req.user!.id,
          productId: p.id,
          role: req.user!.role,
        },
      });
      return p;
    });

    res.status(201).json({ success: true, data: product });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    await assertProductAccess(req.user!, req.params.id);
    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: {
        _count: {
          select: {
            feedbacks: true,
            events: true,
            problems: true,
            features: true,
            decisions: true,
            experiments: true,
          },
        },
      },
    });
    res.json({ success: true, data: product });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/dashboard', async (req, res, next) => {
  try {
    const productId = req.params.id;
    await assertProductAccess(req.user!, productId);

    const startDate = req.query.startDate ? new Date(String(req.query.startDate)) : undefined;
    const endDate = req.query.endDate ? new Date(String(req.query.endDate)) : undefined;
    const source = req.query.source ? (String(req.query.source) as FeedbackSource) : undefined;
    const sentiment = req.query.sentiment ? (String(req.query.sentiment) as SentimentLabel) : undefined;
    const category = req.query.category ? String(req.query.category) : undefined;

    if (startDate && Number.isNaN(startDate.getTime())) throw new BadRequestError('Invalid startDate');
    if (endDate && Number.isNaN(endDate.getTime())) throw new BadRequestError('Invalid endDate');

    const dateFilter =
      startDate || endDate
        ? {
            ...(startDate ? { gte: startDate } : {}),
            ...(endDate ? { lte: endDate } : {}),
          }
        : undefined;

    const feedbackWhere = {
      productId,
      isDuplicate: false,
      ...(dateFilter ? { date: dateFilter } : {}),
      ...(source ? { source } : {}),
      ...(sentiment ? { sentimentLabel: sentiment } : {}),
      ...(category ? { productArea: category } : {}),
    };

    const [
      totalFeedback,
      feedbackRows,
      clusters,
      problems,
      latestRun,
      openDecisionsCount,
      recentDecisions,
      events,
      savedFunnel,
      datasets,
      recommendations,
      experiments,
      recentAuditLogs,
    ] = await Promise.all([
      prisma.feedback.count({ where: feedbackWhere }),
      prisma.feedback.findMany({
        where: feedbackWhere,
        select: { date: true, sentimentLabel: true, source: true, productArea: true },
        orderBy: { date: 'asc' },
      }),
      prisma.feedbackCluster.findMany({
        where: { productId, isIrrelevant: false },
        orderBy: { size: 'desc' },
        take: 7,
      }),
      prisma.productProblem.findMany({
        where: { productId },
      }),
      prisma.prioritizationRun.findFirst({
        where: { productId },
        orderBy: { createdAt: 'desc' },
        include: {
          scores: {
            orderBy: { rank: 'asc' },
            take: 5,
            include: {
              feature: {
                include: { problem: { select: { title: true } } },
              },
            },
          },
        },
      }),
      prisma.productDecision.count({
        where: { productId, status: { in: ['DRAFT', 'UNDER_REVIEW', 'APPROVED', 'IN_PROGRESS'] } },
      }),
      prisma.productDecision.findMany({
        where: { productId },
        orderBy: { decidedAt: 'desc' },
        take: 5,
        include: {
          problem: { select: { title: true } },
          feature: { select: { title: true } },
          owner: { select: { name: true, role: true } },
        },
      }),
      prisma.productEvent.findMany({
        where: {
          productId,
          ...(dateFilter ? { timestamp: dateFilter } : {}),
        },
        select: { userIdRef: true, eventName: true, timestamp: true, productArea: true, deviceType: true },
      }),
      prisma.funnelDefinition.findFirst({
        where: { productId },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.dataset.findMany({
        where: { productId },
        select: {
          id: true,
          name: true,
          type: true,
          status: true,
          rowCount: true,
          validCount: true,
          duplicateCount: true,
          errorCount: true,
          isSynthetic: true,
        },
      }),
      prisma.analystRecommendation.findMany({
        where: { productId },
        orderBy: [{ aiPriorityScore: 'desc' }, { createdAt: 'desc' }],
        include: {
          problem: { select: { id: true, title: true, productArea: true, affectedUsersCount: true, feedbackFrequency: true } },
          submittedBy: { select: { id: true, name: true, role: true } },
          reviewedBy: { select: { id: true, name: true, role: true } },
        },
      }),
      prisma.experiment.findMany({
        where: { productId },
        orderBy: { startDate: 'desc' },
        include: {
          decision: { select: { title: true } },
          results: { take: 1, orderBy: { evaluatedAt: 'desc' } },
        },
      }),
      prisma.auditLog.findMany({
        where: { productId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: { user: { select: { name: true, role: true } } },
      }),
    ]);

    // Calculate valid previous comparison period change if both startDate and endDate exist
    let feedbackChangePct: number | null = null;
    if (startDate && endDate) {
      const spanMs = endDate.getTime() - startDate.getTime();
      if (spanMs > 0) {
        const prevStart = new Date(startDate.getTime() - spanMs);
        const prevEnd = new Date(startDate.getTime() - 1);
        const prevCount = await prisma.feedback.count({
          where: {
            productId,
            isDuplicate: false,
            date: { gte: prevStart, lte: prevEnd },
            ...(source ? { source } : {}),
            ...(sentiment ? { sentimentLabel: sentiment } : {}),
            ...(category ? { productArea: category } : {}),
          },
        });
        if (prevCount > 0) {
          feedbackChangePct = Number((((totalFeedback - prevCount) / prevCount) * 100).toFixed(1));
        }
      }
    }

    // Group feedback trend by day
    const trendMap = new Map<string, { date: string; total: number; negative: number; neutral: number; positive: number }>();
    for (const row of feedbackRows) {
      const day = row.date.toISOString().slice(0, 10);
      const entry = trendMap.get(day) ?? { date: day, total: 0, negative: 0, neutral: 0, positive: 0 };
      entry.total++;
      if (row.sentimentLabel === 'NEGATIVE') entry.negative++;
      else if (row.sentimentLabel === 'POSITIVE') entry.positive++;
      else entry.neutral++;
      trendMap.set(day, entry);
    }

    const defaultSteps = savedFunnel?.steps ?? [
      'signup_completed',
      'onboarding_started',
      'activation_workspace_created',
      'core_task_completed',
      'retained_week_2',
    ];
    const funnel = calculateFunnelMetrics(events, defaultSteps, savedFunnel?.conversionWindowHours ?? 336);

    const highPriorityCount = latestRun
      ? latestRun.scores.filter((s) => s.priorityScore >= 65).length
      : 0;

    res.json({
      success: true,
      data: {
        kpis: {
          totalFeedback,
          feedbackChangePct,
          uniqueProblemsIdentified: problems.length,
          highPriorityOpportunities: highPriorityCount,
          funnelConversionRate: funnel.overallConversionRate,
          openProductDecisions: openDecisionsCount,
        },
        feedbackTrend: Array.from(trendMap.values()),
        topProblems: clusters.map((c) => ({
          id: c.id,
          title: c.title,
          size: c.size,
          avgSentiment: c.avgSentiment,
          trendDirection: c.trendDirection,
        })),
        funnel,
        topOpportunities: (latestRun?.scores ?? []).map((s) => ({
          featureId: s.featureId,
          featureName: s.feature.title,
          problemName: s.feature.problem.title,
          frequency: s.feature.frequencyRaw,
          impactScore: s.impactNormalized,
          effortScore: s.effortNormalized,
          confidence: s.confidenceNormalized,
          priorityScore: s.priorityScore,
          rank: s.rank,
          recommendedAction:
            s.rank === 1
              ? 'Prioritize Next'
              : s.priorityScore >= 70
                ? 'Schedule Discovery'
                : 'Monitor Evidence',
        })),
        recentDecisions,
        availableCategories: Array.from(new Set(feedbackRows.map((r) => r.productArea))).sort(),
        datasetHealth: {
          totalDatasets: datasets.length,
          userUploadedCount: datasets.filter((d) => !d.isSynthetic).length,
          syntheticCount: datasets.filter((d) => d.isSynthetic).length,
          totalValidRows: datasets.reduce((sum, d) => sum + d.validCount, 0),
          totalDuplicates: datasets.reduce((sum, d) => sum + d.duplicateCount, 0),
          totalErrors: datasets.reduce((sum, d) => sum + d.errorCount, 0),
          datasets,
        },
        pendingReviewProblems: problems
          .filter((p) => p.status === 'UNDER_REVIEW')
          .map((p) => ({
            id: p.id,
            title: p.title,
            productArea: p.productArea,
            affectedUsersCount: p.affectedUsersCount,
            feedbackFrequency: p.feedbackFrequency,
            confidenceLevel: p.confidenceLevel,
          })),
        sentimentDistribution: feedbackRows.reduce(
          (acc, r) => {
            acc[r.sentimentLabel] = (acc[r.sentimentLabel] || 0) + 1;
            return acc;
          },
          { POSITIVE: 0, NEUTRAL: 0, NEGATIVE: 0 } as Record<string, number>
        ),
        recommendations,
        experimentsSummary: experiments,
        recentAuditLogs,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
