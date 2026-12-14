import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/utils/prisma';

const app = createApp();

describe('End-to-End API, RBAC, Data Isolation & Acceptance Workflow', () => {
  let pmAgent: ReturnType<typeof request.agent>;
  let analystAgent: ReturnType<typeof request.agent>;
  let outsiderAgent: ReturnType<typeof request.agent>;
  let flowDeskId: string;
  let createdProblemId: string;
  let createdFeatureId: string;
  let createdRunId: string;
  let createdDecisionId: string;
  let createdExperimentId: string;

  beforeAll(async () => {
    pmAgent = request.agent(app);
    analystAgent = request.agent(app);
    outsiderAgent = request.agent(app);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('rejects unauthenticated access to protected routes', async () => {
    const res = await request(app).get('/api/products');
    expect(res.status).toBe(401);
  });

  it('1-3. Logs in as PM and Analyst via HTTP-only cookie and loads FlowDesk dashboard', async () => {
    const pmLogin = await pmAgent
      .post('/api/auth/login')
      .send({ email: 'pm@flowdesk.io', password: 'FlowDeskPM!2026' });
    expect(pmLogin.status).toBe(200);
    expect(pmLogin.headers['set-cookie']?.[0]).toContain('std_token=');
    expect(pmLogin.headers['set-cookie']?.[0]).toContain('HttpOnly');

    const analystLogin = await analystAgent
      .post('/api/auth/login')
      .send({ email: 'analyst@flowdesk.io', password: 'FlowDeskAnalyst!2026' });
    expect(analystLogin.status).toBe(200);

    const productsRes = await pmAgent.get('/api/products');
    expect(productsRes.status).toBe(200);
    const flowDesk = productsRes.body.data.find((p: any) => p.name === 'FlowDesk');
    expect(flowDesk).toBeDefined();
    flowDeskId = flowDesk.id;

    const dashRes = await pmAgent.get(`/api/products/${flowDeskId}/dashboard`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.kpis.totalFeedback).toBeGreaterThanOrEqual(300);
    expect(dashRes.body.data.kpis.uniqueProblemsIdentified).toBeGreaterThanOrEqual(5);
    expect(dashRes.body.data.topOpportunities.length).toBe(5);
  });

  it('enforces organization-level data isolation across tenants', async () => {
    const uniqueEmail = `outsider_${Date.now()}@otherorg.io`;
    const reg = await outsiderAgent.post('/api/auth/register').send({
      email: uniqueEmail,
      password: 'Password123!',
      name: 'Outsider User',
      organizationName: 'Competitor Org',
      role: 'PRODUCT_MANAGER',
    });
    expect(reg.status).toBe(201);

    const forbiddenDash = await outsiderAgent.get(`/api/products/${flowDeskId}/dashboard`);
    expect(forbiddenDash.status).toBe(403);
  });

  it('4-5. Explores feedback clusters and product funnel analytics', async () => {
    const clustersRes = await analystAgent.get(`/api/feedback/clusters?productId=${flowDeskId}`);
    expect(clustersRes.status).toBe(200);
    expect(clustersRes.body.data.clusters.length).toBeGreaterThanOrEqual(6);

    const funnelRes = await analystAgent.post('/api/analytics/funnels').send({
      productId: flowDeskId,
      steps: ['signup_completed', 'onboarding_started', 'activation_workspace_created'],
      conversionWindowHours: 168,
    });
    expect(funnelRes.status).toBe(200);
    expect(funnelRes.body.data.funnel.totalEnteringUsers).toBeGreaterThanOrEqual(250);
    expect(funnelRes.body.data.funnel.steps[1].dropOffRateFromStart).toBeGreaterThan(0);

    const cohortsRes = await analystAgent.get(`/api/analytics/cohorts?productId=${flowDeskId}`);
    expect(cohortsRes.status).toBe(200);
    expect(cohortsRes.body.data.cohorts.length).toBeGreaterThan(0);
  });

  it('imports a real CSV feedback file with duplicate detection and validation', async () => {
    const csvContent = [
      'id,user_id,text,date,source,rating,product_area',
      'ext_1,real_u1,"Export to PDF fails on large boards",2026-12-01,support_ticket,2,Export',
      'ext_2,real_u1,"Export to PDF fails on large boards",2026-12-02,support_ticket,2,Export',
    ].join('\n');

    const res = await analystAgent
      .post('/api/feedback/import')
      .field('productId', flowDeskId)
      .field('datasetName', 'Integration Test CSV')
      .field(
        'columnMapping',
        JSON.stringify({
          externalId: 'id',
          userIdRef: 'user_id',
          text: 'text',
          date: 'date',
          source: 'source',
          rating: 'rating',
          productArea: 'product_area',
        })
      )
      .attach('file', Buffer.from(csvContent), 'test_feedback.csv');

    expect(res.status).toBe(201);
    expect(res.body.data.insertedCount).toBe(1);
    expect(res.body.data.duplicateCount).toBe(1);

    const dsId = res.body.data.dataset.id;
    const cleanRes = await analystAgent.post(`/api/datasets/${dsId}/clean`);
    expect(cleanRes.status).toBe(200);

    const detailRes = await analystAgent.get(`/api/datasets/${dsId}`);
    expect(detailRes.status).toBe(200);

    const analystDelete = await analystAgent.delete(`/api/datasets/${dsId}`);
    expect(analystDelete.status).toBe(403);

    const reportRes = await analystAgent.get(`/api/analytics/report?productId=${flowDeskId}`);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.data.markdown).toContain('Analytical Intelligence Report');
  });

  it('6. Analyst creates a problem and submits for review; RBAC blocks Analyst from marking VALIDATED', async () => {
    const probRes = await analystAgent.post('/api/problems').send({
      productId: flowDeskId,
      title: 'PDF Export Timeout on Large Boards',
      description: 'Users exporting >200 tasks encounter a gateway timeout.',
      productArea: 'Export',
      affectedUsersCount: 28,
      feedbackFrequency: 31,
      confidenceLevel: 'MEDIUM',
    });
    expect(probRes.status).toBe(201);
    expect(probRes.body.data.status).toBe('UNVALIDATED');
    createdProblemId = probRes.body.data.id;

    const analystValidate = await analystAgent
      .patch(`/api/problems/${createdProblemId}`)
      .send({ status: 'VALIDATED' });
    expect(analystValidate.status).toBe(403);

    const pmValidate = await pmAgent
      .patch(`/api/problems/${createdProblemId}`)
      .send({ status: 'VALIDATED' });
    expect(pmValidate.status).toBe(200);
    expect(pmValidate.body.data.status).toBe('VALIDATED');
  });

  it('7-13. Creates feature, runs prioritization, changes weights, runs sensitivity, and records audited override', async () => {
    const analystFeat = await analystAgent.post('/api/features').send({
      productId: flowDeskId,
      problemId: createdProblemId,
      title: 'Unauthorized Analyst Feature',
      description: 'Should be blocked by RBAC.',
      targetUsers: 'All',
      impactScore: 50,
      effortScore: 50,
      confidenceScore: 50,
      frequencyRaw: 10,
      evidenceSummary: 'Test',
    });
    expect(analystFeat.status).toBe(403);

    const featRes = await pmAgent.post('/api/features').send({
      productId: flowDeskId,
      problemId: createdProblemId,
      title: 'Async Background PDF Export Worker',
      description: 'Generate PDFs asynchronously via background job and email download link.',
      targetUsers: 'Operations leads exporting weekly reports',
      impactScore: 76,
      impactSource: 'MANUAL_ESTIMATE',
      effortScore: 34,
      effortSource: 'MANUAL_ESTIMATE',
      confidenceScore: 72,
      confidenceSource: 'DATA_DERIVED',
      frequencyRaw: 28,
      evidenceSummary: '31 support tickets and observed export timeouts.',
    });
    expect(featRes.status).toBe(201);
    createdFeatureId = featRes.body.data.id;

    // Invalid weights rejected
    const badRun = await pmAgent.post('/api/prioritization/run').send({
      productId: flowDeskId,
      impactWeight: 50,
      frequencyWeight: 50,
      confidenceWeight: 10,
      effortWeight: 10,
    });
    expect(badRun.status).toBe(400);

    // Valid run
    const runRes = await pmAgent.post('/api/prioritization/run').send({
      productId: flowDeskId,
      name: 'API Integration Run',
      impactWeight: 45,
      frequencyWeight: 25,
      confidenceWeight: 20,
      effortWeight: 10,
      normalizationMethod: 'LOG_DISTINCT_USERS',
    });
    expect(runRes.status).toBe(201);
    createdRunId = runRes.body.data.id;
    const targetScore = runRes.body.data.scores.find((s: any) => s.featureId === createdFeatureId);
    expect(targetScore).toBeDefined();

    // Sensitivity analysis
    const sensRes = await pmAgent.post('/api/prioritization/sensitivity').send({
      productId: flowDeskId,
      baselineRunId: createdRunId,
      scenarioName: 'Engineering Efficiency Focus',
      impactWeight: 25,
      frequencyWeight: 20,
      confidenceWeight: 15,
      effortWeight: 40,
      normalizationMethod: 'LOG_DISTINCT_USERS',
    });
    expect(sensRes.status).toBe(200);
    expect(sensRes.body.data.comparisons.length).toBeGreaterThanOrEqual(8);

    // Override (Analyst blocked, PM allowed, original preserved)
    const analystOverride = await analystAgent.post('/api/prioritization/overrides').send({
      runId: createdRunId,
      featureId: createdFeatureId,
      newRank: 1,
      newPriorityLabel: 'P0 - Urgent',
      reason: 'Enterprise SLA requirement.',
    });
    expect(analystOverride.status).toBe(403);

    const pmOverride = await pmAgent.post('/api/prioritization/overrides').send({
      runId: createdRunId,
      featureId: createdFeatureId,
      newRank: 1,
      newPriorityLabel: 'P0 - Enterprise Blocker',
      reason: 'Required for upcoming enterprise renewal.',
    });
    expect(pmOverride.status).toBe(201);
    expect(pmOverride.body.data.originalRank).toBe(targetScore.rank);
  });

  it('14-16. Creates product decision, launches experiment, and evaluates statistical outcome', async () => {
    const decRes = await pmAgent.post('/api/decisions').send({
      productId: flowDeskId,
      problemId: createdProblemId,
      featureId: createdFeatureId,
      prioritizationRunId: createdRunId,
      title: 'Implement Async PDF Export Worker',
      problemStatement: 'Synchronous exports time out on boards >200 tasks.',
      rationale: 'Low effort (34/100) and resolves enterprise export blocker.',
      expectedOutcome: 'Achieve >98% export completion rate.',
      status: 'APPROVED',
      alternatives: [{ title: 'Increase HTTP Timeout to 120s', reasonRejected: 'Poor UX and ties up web workers.' }],
    });
    expect(decRes.status).toBe(201);
    createdDecisionId = decRes.body.data.id;

    const expRes = await pmAgent.post('/api/experiments').send({
      productId: flowDeskId,
      decisionId: createdDecisionId,
      name: 'Async PDF Export A/B Test',
      hypothesis: 'Async job worker eliminates timeouts and raises export success rate.',
      targetMetric: 'Export Completion Rate (%)',
      baselineMetric: 71.0,
      expectedImprovement: 25.0,
      experimentType: 'AB_TEST',
      startDate: '2026-12-01',
    });
    expect(expRes.status).toBe(201);
    createdExperimentId = expRes.body.data.id;

    const evalRes = await pmAgent.post(`/api/experiments/${createdExperimentId}/evaluate`).send({
      controlSize: 200,
      controlConversions: 142,
      treatmentSize: 210,
      treatmentConversions: 203,
      outcomeAchieved: true,
      conclusion: 'Async export increased completion rate from 71.0% to 96.67% (p < 0.0001).',
    });
    expect(evalRes.status).toBe(200);
    expect(evalRes.body.data.status).toBe('EVALUATED');
    expect(evalRes.body.data.results[0].isStatisticallySignificant).toBe(true);
    expect(evalRes.body.data.results[0].pValue).toBeLessThan(0.001);
  });

  it('17. Executes shared Analyst -> AI Score -> Submit -> Manager Review -> Roadmap & Notifications workflow', async () => {
    // Analyst creates & AI-scores a draft recommendation
    const recCreate = await analystAgent.post('/api/recommendations').send({
      productId: flowDeskId,
      problemId: createdProblemId,
      title: 'Queued PDF Export with Progress Toast',
      summary: '31 support tickets confirm users abandon when large exports hang.',
      recommendedAction: 'Move PDF rendering to background worker and notify user on completion.',
      impactScore: 82,
      effortScore: 30,
      confidenceScore: 78,
      businessImpact: 'HIGH',
      urgency: 'IMMEDIATE',
      submitImmediately: false,
    });
    expect(recCreate.status).toBe(201);
    expect(recCreate.body.data.status).toBe('DRAFT');
    expect(recCreate.body.data.aiPriorityScore).toBeGreaterThan(50);
    const recId = recCreate.body.data.id;

    // Analyst submits recommendation
    const submitRes = await analystAgent.post(`/api/recommendations/${recId}/submit`);
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.data.status).toBe('SUBMITTED');

    // Analyst MUST NOT be able to approve or reject their own recommendation
    const analystSelfApprove = await analystAgent
      .post(`/api/recommendations/${recId}/review`)
      .send({ action: 'APPROVE' });
    expect(analystSelfApprove.status).toBe(403);

    // Manager receives notification
    const pmNotifs = await pmAgent.get('/api/notifications');
    expect(pmNotifs.status).toBe(200);
    expect(pmNotifs.body.data.notifications.some((n: any) => n.entityId === recId)).toBe(true);

    // Manager priority override without mandatory justification is rejected (400)
    const missingJustification = await pmAgent.post(`/api/recommendations/${recId}/review`).send({
      action: 'APPROVE',
      managerPriorityOverride: 1,
    });
    expect(missingJustification.status).toBe(400);

    // Manager approves with mandatory justification and roadmap allocation
    const approveRes = await pmAgent.post(`/api/recommendations/${recId}/review`).send({
      action: 'APPROVE',
      reviewNotes: 'Approved for immediate sprint capacity.',
      managerPriorityOverride: 1,
      overrideJustification: 'Enterprise customer renewal depends on reliable large-board PDF exports.',
      roadmapQuarter: 'Q1 2027',
      resourceAllocation: 'Platform Squad (1 BE, 1 FE)',
    });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('IN_ROADMAP');
    expect(approveRes.body.data.managerPriorityOverride).toBe(1);

    // Manager updates outcome status
    const outcomeRes = await pmAgent.patch(`/api/recommendations/${recId}/roadmap`).send({
      roadmapQuarter: 'Q1 2027',
      resourceAllocation: 'Platform Squad (1 BE, 1 FE)',
      outcomeStatus: 'ACHIEVED',
    });
    expect(outcomeRes.status).toBe(200);
    expect(outcomeRes.body.data.outcomeStatus).toBe('ACHIEVED');

    // Analyst receives approval notification
    const analystNotifs = await analystAgent.get('/api/notifications');
    expect(analystNotifs.status).toBe(200);
    expect(analystNotifs.body.data.notifications.some((n: any) => n.entityId === recId)).toBe(true);
  });
});
