import { Router } from 'express';
import { authenticate, assertProductAccess, requireRole } from '../middleware/auth';
import { prisma } from '../utils/prisma';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';
import {
  createRecommendationSchema,
  reviewRecommendationSchema,
  updateRecommendationSchema,
  updateRoadmapAllocationSchema,
} from '../validators/schemas';
import {
  DEFAULT_WEIGHTS,
  normalizeFrequencyValues,
} from '../services/prioritizationService';
import { callAiInsight } from '../services/aiClient';
import { recordAuditLog } from '../services/auditService';

const router = Router();
router.use(authenticate);

function computeAiScore(impact: number, frequencyNorm: number, confidence: number, effort: number) {
  return Number(
    (
      (impact * DEFAULT_WEIGHTS.impactWeight) / 100 +
      (frequencyNorm * DEFAULT_WEIGHTS.frequencyWeight) / 100 +
      (confidence * DEFAULT_WEIGHTS.confidenceWeight) / 100 +
      (((100 - effort) * DEFAULT_WEIGHTS.effortWeight) / 100)
    ).toFixed(2)
  );
}

router.get('/recommendations', async (req, res, next) => {
  try {
    const productId = String(req.query.productId || '');
    if (!productId) throw new BadRequestError('productId is required.');
    await assertProductAccess(req.user!, productId);

    const status = req.query.status ? String(req.query.status) : undefined;
    const recommendations = await prisma.analystRecommendation.findMany({
      where: {
        productId,
        ...(status ? { status: status as any } : {}),
      },
      orderBy: [{ aiPriorityScore: 'desc' }, { createdAt: 'desc' }],
      include: {
        problem: {
          select: {
            id: true,
            title: true,
            productArea: true,
            status: true,
            affectedUsersCount: true,
            feedbackFrequency: true,
            funnelDropOffRate: true,
            evidences: { take: 4, orderBy: { createdAt: 'desc' } },
          },
        },
        feature: { select: { id: true, title: true, status: true } },
        submittedBy: { select: { id: true, name: true, role: true } },
        reviewedBy: { select: { id: true, name: true, role: true } },
      },
    });

    res.json({ success: true, data: recommendations });
  } catch (err) {
    next(err);
  }
});

router.post('/recommendations', async (req, res, next) => {
  try {
    const data = createRecommendationSchema.parse(req.body);
    await assertProductAccess(req.user!, data.productId);

    const problem = await prisma.productProblem.findUnique({
      where: { id: data.problemId },
      include: { evidences: true },
    });
    if (!problem || problem.productId !== data.productId) {
      throw new BadRequestError('Linked problemId does not belong to this product.');
    }

    // Normalize frequency using log distinct users across product problems when frequencyScore omitted
    let frequencyScore = data.frequencyScore;
    if (frequencyScore === undefined) {
      const allProblems = await prisma.productProblem.findMany({
        where: { productId: data.productId },
        select: { id: true, affectedUsersCount: true },
      });
      const rawCounts = allProblems.map((p) => p.affectedUsersCount);
      const norms = normalizeFrequencyValues(rawCounts, 'LOG_DISTINCT_USERS');
      const idx = allProblems.findIndex((p) => p.id === problem.id);
      frequencyScore = idx >= 0 ? norms[idx] : 50;
    }

    const aiPriorityScore = computeAiScore(
      data.impactScore,
      frequencyScore,
      data.confidenceScore,
      data.effortScore
    );

    const insight = await callAiInsight('prioritization_explanation', {
      feature_name: data.title,
      priority_score: aiPriorityScore,
      impact: data.impactScore,
      frequency: frequencyScore,
      confidence: data.confidenceScore,
      effort: data.effortScore,
      affected_users: problem.affectedUsersCount,
      feedback_frequency: problem.feedbackFrequency,
    });

    const evidenceSummary =
      data.evidenceSummary ||
      `${problem.feedbackFrequency} feedback reports across ${problem.affectedUsersCount} distinct users (${problem.evidences.length} linked evidence items).`;

    const initialStatus = data.submitImmediately ? 'SUBMITTED' : 'DRAFT';

    const created = await prisma.analystRecommendation.create({
      data: {
        productId: data.productId,
        problemId: data.problemId,
        submittedById: req.user!.id,
        title: data.title,
        summary: data.summary,
        recommendedAction: data.recommendedAction,
        evidenceSummary,
        frequencyScore,
        impactScore: data.impactScore,
        effortScore: data.effortScore,
        confidenceScore: data.confidenceScore,
        aiPriorityScore,
        aiExplanation: insight.summary,
        businessImpact: data.businessImpact,
        urgency: data.urgency,
        status: initialStatus,
        submittedAt: data.submitImmediately ? new Date() : null,
        isSynthetic: false,
      },
      include: {
        problem: { select: { id: true, title: true, productArea: true, status: true } },
        submittedBy: { select: { id: true, name: true, role: true } },
      },
    });

    if (data.submitImmediately) {
      await prisma.notification.create({
        data: {
          organizationId: req.user!.organizationId,
          productId: data.productId,
          recipientRole: 'PRODUCT_MANAGER',
          title: 'New Recommendation Submitted for Review',
          message: `${req.user!.name} submitted "${created.title}" (AI Score ${aiPriorityScore}/100).`,
          entityType: 'AnalystRecommendation',
          entityId: created.id,
        },
      });
    }

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId: data.productId,
      userId: req.user!.id,
      action: data.submitImmediately ? 'CREATE_AND_SUBMIT_RECOMMENDATION' : 'CREATE_RECOMMENDATION',
      entityType: 'AnalystRecommendation',
      entityId: created.id,
      details: { aiPriorityScore, status: initialStatus },
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/recommendations/:id', async (req, res, next) => {
  try {
    const data = updateRecommendationSchema.parse(req.body);
    const rec = await prisma.analystRecommendation.findUnique({ where: { id: String(req.params.id) } });
    if (!rec) throw new NotFoundError('Recommendation not found.');
    await assertProductAccess(req.user!, rec.productId);

    if (rec.submittedById !== req.user!.id && req.user!.role !== 'PRODUCT_MANAGER') {
      throw new ForbiddenError('You can only edit your own draft or change-requested recommendations.');
    }
    if (!['DRAFT', 'CHANGES_REQUESTED'].includes(rec.status)) {
      throw new BadRequestError(`Cannot edit recommendation while status is ${rec.status}.`);
    }

    const impact = data.impactScore ?? rec.impactScore;
    const freq = data.frequencyScore ?? rec.frequencyScore;
    const conf = data.confidenceScore ?? rec.confidenceScore;
    const effort = data.effortScore ?? rec.effortScore;
    const aiPriorityScore = computeAiScore(impact, freq, conf, effort);

    const updated = await prisma.analystRecommendation.update({
      where: { id: rec.id },
      data: {
        ...data,
        aiPriorityScore,
      },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/recommendations/:id/submit', async (req, res, next) => {
  try {
    const rec = await prisma.analystRecommendation.findUnique({ where: { id: String(req.params.id) } });
    if (!rec) throw new NotFoundError('Recommendation not found.');
    await assertProductAccess(req.user!, rec.productId);

    if (rec.submittedById !== req.user!.id && req.user!.role !== 'PRODUCT_MANAGER') {
      throw new ForbiddenError('Only the author can submit this recommendation.');
    }
    if (!['DRAFT', 'CHANGES_REQUESTED'].includes(rec.status)) {
      throw new BadRequestError(`Recommendation is already ${rec.status}.`);
    }

    const updated = await prisma.analystRecommendation.update({
      where: { id: rec.id },
      data: {
        status: 'SUBMITTED',
        submittedAt: new Date(),
      },
    });

    await prisma.notification.create({
      data: {
        organizationId: req.user!.organizationId,
        productId: rec.productId,
        recipientRole: 'PRODUCT_MANAGER',
        title: 'Analyst Recommendation Ready for Review',
        message: `${req.user!.name} submitted "${rec.title}" (AI Score ${rec.aiPriorityScore}/100) for approval.`,
        entityType: 'AnalystRecommendation',
        entityId: rec.id,
      },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId: rec.productId,
      userId: req.user!.id,
      action: 'SUBMIT_RECOMMENDATION',
      entityType: 'AnalystRecommendation',
      entityId: rec.id,
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

/**
 * Manager-only review endpoint: APPROVE (with optional override + mandatory justification),
 * REJECT, or REQUEST_CHANGES. Analysts are strictly forbidden from approving/rejecting.
 */
router.post('/recommendations/:id/review', requireRole(['PRODUCT_MANAGER']), async (req, res, next) => {
  try {
    const data = reviewRecommendationSchema.parse(req.body);
    const rec = await prisma.analystRecommendation.findUnique({
      where: { id: String(req.params.id) },
      include: { problem: true },
    });
    if (!rec) throw new NotFoundError('Recommendation not found.');
    await assertProductAccess(req.user!, rec.productId);

    const updated = await prisma.$transaction(async (tx) => {
      let featureId = rec.featureId;
      let nextStatus: 'APPROVED' | 'IN_ROADMAP' | 'REJECTED' | 'CHANGES_REQUESTED' = 'CHANGES_REQUESTED';

      if (data.action === 'APPROVE') {
        nextStatus = data.roadmapQuarter || data.resourceAllocation ? 'IN_ROADMAP' : 'APPROVED';

        // Mark linked problem validated
        await tx.productProblem.update({
          where: { id: rec.problemId },
          data: { status: 'VALIDATED' },
        });

        // Ensure linked FeatureOpportunity exists for roadmap & decision log
        if (!featureId) {
          const feature = await tx.featureOpportunity.create({
            data: {
              productId: rec.productId,
              problemId: rec.problemId,
              createdById: req.user!.id,
              title: rec.title,
              description: rec.recommendedAction,
              targetUsers: `Users impacted by ${rec.problem.productArea}`,
              status: 'IN_DECISION',
              impactScore: rec.impactScore,
              impactSource: 'DATA_DERIVED',
              effortScore: rec.effortScore,
              effortSource: 'MANUAL_ESTIMATE',
              confidenceScore: rec.confidenceScore,
              confidenceSource: 'DATA_DERIVED',
              frequencyRaw: rec.problem.affectedUsersCount,
              evidenceSummary: rec.evidenceSummary,
              isSynthetic: false,
            },
          });
          featureId = feature.id;
        } else {
          await tx.featureOpportunity.update({
            where: { id: featureId },
            data: { status: 'IN_DECISION' },
          });
        }

        // Record formal ProductDecision linking Problem -> Feature -> Recommendation
        await tx.productDecision.create({
          data: {
            productId: rec.productId,
            problemId: rec.problemId,
            featureId,
            ownerId: req.user!.id,
            title: rec.title,
            problemStatement: rec.problem.description,
            rationale:
              (data.reviewNotes || rec.summary) +
              (data.overrideJustification ? ` [Priority Override Justification: ${data.overrideJustification}]` : ''),
            expectedOutcome: rec.recommendedAction,
            supportingEvidence: {
              recommendationId: rec.id,
              aiPriorityScore: rec.aiPriorityScore,
              evidenceSummary: rec.evidenceSummary,
              managerPriorityOverride: data.managerPriorityOverride ?? null,
            },
            status: 'APPROVED',
            isSynthetic: false,
          },
        });
      } else if (data.action === 'REJECT') {
        nextStatus = 'REJECTED';
      } else {
        nextStatus = 'CHANGES_REQUESTED';
      }

      return tx.analystRecommendation.update({
        where: { id: rec.id },
        data: {
          featureId,
          reviewedById: req.user!.id,
          status: nextStatus,
          reviewNotes: data.reviewNotes ?? rec.reviewNotes,
          managerPriorityOverride: data.managerPriorityOverride ?? rec.managerPriorityOverride,
          overrideJustification: data.overrideJustification ?? rec.overrideJustification,
          roadmapQuarter: data.roadmapQuarter ?? rec.roadmapQuarter,
          resourceAllocation: data.resourceAllocation ?? rec.resourceAllocation,
          outcomeStatus: data.action === 'APPROVE' ? 'ON_TRACK' : rec.outcomeStatus,
          reviewedAt: new Date(),
        },
        include: {
          problem: { select: { id: true, title: true, status: true } },
          feature: { select: { id: true, title: true, status: true } },
          submittedBy: { select: { id: true, name: true, role: true } },
          reviewedBy: { select: { id: true, name: true, role: true } },
        },
      });
    });

    await prisma.notification.create({
      data: {
        organizationId: req.user!.organizationId,
        productId: rec.productId,
        recipientUserId: rec.submittedById,
        recipientRole: 'ANALYST',
        title:
          data.action === 'APPROVE'
            ? 'Recommendation Approved for Roadmap'
            : data.action === 'REJECT'
              ? 'Recommendation Rejected'
              : 'Manager Requested Changes',
        message: `${req.user!.name} marked "${rec.title}" as ${updated.status}.${data.reviewNotes ? ` Note: ${data.reviewNotes}` : ''}`,
        entityType: 'AnalystRecommendation',
        entityId: rec.id,
      },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId: rec.productId,
      userId: req.user!.id,
      action: `MANAGER_${data.action}_RECOMMENDATION`,
      entityType: 'AnalystRecommendation',
      entityId: rec.id,
      details: {
        status: updated.status,
        managerPriorityOverride: data.managerPriorityOverride ?? null,
        overrideJustification: data.overrideJustification ?? null,
      },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.patch('/recommendations/:id/roadmap', requireRole(['PRODUCT_MANAGER']), async (req, res, next) => {
  try {
    const data = updateRoadmapAllocationSchema.parse(req.body);
    const rec = await prisma.analystRecommendation.findUnique({ where: { id: String(req.params.id) } });
    if (!rec) throw new NotFoundError('Recommendation not found.');
    await assertProductAccess(req.user!, rec.productId);

    if (!['APPROVED', 'IN_ROADMAP'].includes(rec.status)) {
      throw new BadRequestError('Only approved recommendations can be scheduled on the product roadmap.');
    }

    const updated = await prisma.analystRecommendation.update({
      where: { id: rec.id },
      data: {
        roadmapQuarter: data.roadmapQuarter,
        resourceAllocation: data.resourceAllocation,
        outcomeStatus: data.outcomeStatus,
        status: data.status ?? 'IN_ROADMAP',
      },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId: rec.productId,
      userId: req.user!.id,
      action: 'UPDATE_ROADMAP_ALLOCATION',
      entityType: 'AnalystRecommendation',
      entityId: rec.id,
      details: data,
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

// Shared Notification System
router.get('/notifications', async (req, res, next) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: {
        organizationId: req.user!.organizationId,
        OR: [
          { recipientUserId: req.user!.id },
          { recipientUserId: null, recipientRole: req.user!.role },
          { recipientUserId: null, recipientRole: null },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });

    const unreadCount = notifications.filter((n) => !n.isRead).length;
    res.json({ success: true, data: { notifications, unreadCount } });
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/:id/read', async (req, res, next) => {
  try {
    const notif = await prisma.notification.findUnique({ where: { id: String(req.params.id) } });
    if (!notif || notif.organizationId !== req.user!.organizationId) {
      throw new NotFoundError('Notification not found.');
    }
    const updated = await prisma.notification.update({
      where: { id: notif.id },
      data: { isRead: true },
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/read-all', async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: {
        organizationId: req.user!.organizationId,
        isRead: false,
        OR: [
          { recipientUserId: req.user!.id },
          { recipientUserId: null, recipientRole: req.user!.role },
        ],
      },
      data: { isRead: true },
    });
    res.json({ success: true, data: { markedRead: true } });
  } catch (err) {
    next(err);
  }
});

export default router;
