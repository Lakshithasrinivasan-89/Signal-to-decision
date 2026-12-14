import { PrismaClient, FeedbackSource, SentimentLabel, TrendDirection } from '@prisma/client';
import bcrypt from 'bcryptjs';
import {
  cleanTextDeterministic,
  scoreSentimentDeterministic,
} from '../src/services/aiClient';
import {
  buildFormulaText,
  DEFAULT_WEIGHTS,
  scoreFeatures,
} from '../src/services/prioritizationService';
import {
  evaluateAbTest,
  evaluateNonRandomized,
} from '../src/services/experimentService';

const prisma = new PrismaClient();

// Deterministic PRNG (Mulberry32) for reproducible synthetic demo data
function createRng(seed: number) {
  let a = seed;
  return function next(): number {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const THEMES = [
  {
    key: 'onboarding',
    title: 'Difficult Onboarding & Empty Workspace',
    area: 'Onboarding',
    keywords: ['onboarding', 'setup', 'empty', 'confusing', 'tutorial'],
    samples: [
      'The onboarding flow drops me into an empty workspace with no checklist or sample tasks.',
      'New team members get confused during first-time setup and abandon before creating a board.',
      'First-time onboarding tutorial is missing clear steps to invite teammates and start a workflow.',
      'Too many setup screens during onboarding; I had no idea what button creates my first project.',
      'Confusing onboarding experience — spent 15 minutes trying to figure out how templates work.',
      'Onboarding checklist disappears when refreshed and leaves users stuck on a blank screen.',
    ],
  },
  {
    key: 'navigation',
    title: 'Confusing Navigation & Workspace Switching',
    area: 'Navigation',
    keywords: ['navigation', 'sidebar', 'switch', 'workspace', 'buried'],
    samples: [
      'Navigation sidebar feels cluttered and switching between nested workspaces takes too many clicks.',
      'I constantly lose where my saved views live because the left navigation hierarchy is confusing.',
      'Project settings and filters are buried deep inside menus with unintuitive icons.',
      'Navigating back from a task detail drawer resets my scroll and loses the active project filter.',
      'Workspace switcher is hard to find on smaller screens and slows down daily navigation.',
    ],
  },
  {
    key: 'performance',
    title: 'Slow Loading on Large Project Boards',
    area: 'Performance',
    keywords: ['slow', 'loading', 'lag', 'sluggish', 'freeze'],
    samples: [
      'Board loading takes 6 to 8 seconds whenever a project has more than 200 tasks.',
      'Switching views between Kanban and Table is sluggish and freezes the browser briefly.',
      'Slow loading spinner appears on every workspace switch even on fast fiber internet.',
      'Search autocomplete lags badly when filtering across archived tasks and comments.',
      'Timeline view becomes laggy and unresponsive when scrolling across multiple sprints.',
    ],
  },
  {
    key: 'integrations',
    title: 'Missing Slack & Calendar Integrations',
    area: 'Integrations',
    keywords: ['integration', 'slack', 'calendar', 'sync', 'webhook'],
    samples: [
      'Missing two-way Google Calendar sync forces our team to copy deadlines manually.',
      'We need a real Slack integration so task mentions and status updates post automatically.',
      'Cannot connect GitHub pull requests or Jira tickets directly to FlowDesk task cards.',
      'No calendar feed or Outlook integration makes sprint deadline tracking very difficult.',
      'Missing webhook support and Zapier triggers blocks our automated reporting pipeline.',
    ],
  },
  {
    key: 'notifications',
    title: 'Notification Overload & Missing Digests',
    area: 'Notifications',
    keywords: ['notification', 'overload', 'alerts', 'digest', 'spam'],
    samples: [
      'Notification overload is unbearable — every minor field edit sends both email and push alerts.',
      'Need a daily digest mode instead of 40 separate notification emails every morning.',
      'Cannot mute noisy project channels without disabling critical @mention alerts everywhere.',
      'Constant notification popups distract our engineers during focused work blocks.',
      'Notification center has no bulk mark-as-read button and mixes urgent mentions with noise.',
    ],
  },
  {
    key: 'organization',
    title: 'Poor Task Organization & Bulk Triage',
    area: 'Task Management',
    keywords: ['subtasks', 'bulk', 'organize', 'tags', 'hierarchy'],
    samples: [
      'Poor task organization: we need nested subtasks and multi-select bulk editing for sprint triage.',
      'Grouping tasks by priority or custom tags is clunky when managing large backlogs.',
      'Cannot bulk assign owners or move multiple tasks across columns at the same time.',
      'Missing recurring task templates forces us to duplicate weekly checklists manually.',
      'Hard to organize cross-team dependencies without parent-child task grouping.',
    ],
  },
  {
    key: 'positive',
    title: 'Clean UI & Fast Quick-Add Praise',
    area: 'Core UX',
    keywords: ['clean', 'fast', 'intuitive', 'keyboard', 'love'],
    samples: [
      'Love the clean visual layout and keyboard shortcut to capture tasks in seconds.',
      'Quick-add modal is super intuitive and makes daily standup updates effortless.',
      'Great minimalist aesthetic compared to bloated legacy project tools.',
      'Clean typography and reliable markdown notes make FlowDesk pleasant for solo planning.',
    ],
  },
];

const SOURCES: FeedbackSource[] = [
  'SURVEY',
  'APP_REVIEW',
  'SUPPORT_TICKET',
  'FEATURE_REQUEST',
  'USER_INTERVIEW',
];

export async function runSeed() {
  const rng = createRng(20261209);

  // Clean existing demo data if re-seeded idempotently
  await prisma.notification.deleteMany({});
  await prisma.analystRecommendation.deleteMany({});
  await prisma.auditLog.deleteMany({});
  await prisma.experimentResult.deleteMany({});
  await prisma.experiment.deleteMany({});
  await prisma.decisionAlternative.deleteMany({});
  await prisma.productDecision.deleteMany({});
  await prisma.prioritizationOverride.deleteMany({});
  await prisma.prioritizationScore.deleteMany({});
  await prisma.prioritizationRun.deleteMany({});
  await prisma.featureOpportunity.deleteMany({});
  await prisma.problemEvidence.deleteMany({});
  await prisma.productProblem.deleteMany({});
  await prisma.clusterFeedback.deleteMany({});
  await prisma.feedbackCluster.deleteMany({});
  await prisma.funnelDefinition.deleteMany({});
  await prisma.productEvent.deleteMany({});
  await prisma.feedback.deleteMany({});
  await prisma.dataset.deleteMany({});
  await prisma.productMembership.deleteMany({});
  await prisma.product.deleteMany({});
  await prisma.user.deleteMany({});
  await prisma.organization.deleteMany({});

  const org = await prisma.organization.create({
    data: {
      name: 'FlowDesk Inc.',
      slug: 'flowdesk-inc',
    },
  });

  const pmHash = await bcrypt.hash('FlowDeskPM!2026', 10);
  const analystHash = await bcrypt.hash('FlowDeskAnalyst!2026', 10);

  const pmUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: 'pm@flowdesk.io',
      passwordHash: pmHash,
      name: 'Maya Lin',
      role: 'PRODUCT_MANAGER',
    },
  });

  const analystUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: 'analyst@flowdesk.io',
      passwordHash: analystHash,
      name: 'Liam Patel',
      role: 'ANALYST',
    },
  });

  const product = await prisma.product.create({
    data: {
      organizationId: org.id,
      name: 'FlowDesk',
      slug: 'flowdesk',
      description: 'Collaborative workspace and task productivity SaaS (Synthetic Demo Product).',
      isDemo: true,
    },
  });

  await prisma.productMembership.createMany({
    data: [
      { userId: pmUser.id, productId: product.id, role: 'PRODUCT_MANAGER' },
      { userId: analystUser.id, productId: product.id, role: 'ANALYST' },
    ],
  });

  const now = new Date('2026-12-08T12:00:00Z');
  const daysAgo = (d: number, hourOffset = 0) =>
    new Date(now.getTime() - d * 24 * 3600 * 1000 + hourOffset * 3600 * 1000);

  // Create synthetic datasets
  const feedbackDataset = await prisma.dataset.create({
    data: {
      productId: product.id,
      uploadedById: analystUser.id,
      name: 'FlowDesk Q4 Multi-Channel Feedback (Synthetic)',
      type: 'FEEDBACK',
      status: 'COMPLETED',
      fileName: 'flowdesk_feedback_synthetic_q4.csv',
      rowCount: 336,
      validCount: 336,
      duplicateCount: 0,
      errorCount: 0,
      progress: 100,
      isSynthetic: true,
    },
  });

  const interviewDataset = await prisma.dataset.create({
    data: {
      productId: product.id,
      uploadedById: analystUser.id,
      name: 'FlowDesk User Interview Observations (Synthetic)',
      type: 'INTERVIEWS',
      status: 'COMPLETED',
      fileName: 'flowdesk_interviews_synthetic_q4.csv',
      rowCount: 36,
      validCount: 36,
      duplicateCount: 0,
      errorCount: 0,
      progress: 100,
      isSynthetic: true,
    },
  });

  const eventsDataset = await prisma.dataset.create({
    data: {
      productId: product.id,
      uploadedById: analystUser.id,
      name: 'FlowDesk Product Telemetry Events (Synthetic)',
      type: 'EVENTS',
      status: 'COMPLETED',
      fileName: 'flowdesk_events_synthetic_60d.csv',
      rowCount: 1380,
      validCount: 1380,
      duplicateCount: 0,
      errorCount: 0,
      progress: 100,
      isSynthetic: true,
    },
  });

  // Generate 336 feedback records (300 general feedback + 36 user interviews)
  const themeWeights = [68, 54, 56, 46, 46, 42, 24]; // sums to 336
  const themeFeedbackMap = new Map<string, Array<{ id: string; score: number; label: SentimentLabel; isPrimary: boolean }>>();

  let fbCounter = 1;
  for (let tIdx = 0; tIdx < THEMES.length; tIdx++) {
    const theme = THEMES[tIdx];
    const count = themeWeights[tIdx];
    const clusterRecords: Array<{ id: string; score: number; label: SentimentLabel; isPrimary: boolean }> = [];

    for (let i = 0; i < count; i++) {
      const sample = theme.samples[i % theme.samples.length];
      const suffix =
        i % 3 === 0
          ? ' Happens on Chrome desktop.'
          : i % 3 === 1
            ? ' Multiple teammates reported this too.'
            : ' Please prioritize fixing this.';
      const rawText = theme.key === 'positive' ? sample : `${sample}${suffix}`;
      const cleaned = cleanTextDeterministic(rawText);
      const sent = scoreSentimentDeterministic(cleaned);

      // Ensure at least 36 records are USER_INTERVIEW across themes
      const isInterview = fbCounter <= 36;
      const source: FeedbackSource = isInterview
        ? 'USER_INTERVIEW'
        : SOURCES[Math.floor(rng() * 4)]; // non-interview sources for rest

      const rating =
        theme.key === 'positive'
          ? 4 + Math.floor(rng() * 2)
          : 1 + Math.floor(rng() * 3);
      const dayOffset = Math.floor(rng() * 58);
      const userNum = 100 + Math.floor(rng() * 220);

      const created = await prisma.feedback.create({
        data: {
          productId: product.id,
          datasetId: isInterview ? interviewDataset.id : feedbackDataset.id,
          externalId: `FD-FB-${String(fbCounter).padStart(4, '0')}`,
          userIdRef: `usr_${userNum}`,
          text: rawText,
          cleanedText: cleaned,
          date: daysAgo(dayOffset, Math.floor(rng() * 10)),
          source,
          rating,
          productArea: theme.area,
          sentimentLabel: sent.label,
          sentimentScore: sent.score,
          isDuplicate: false,
          isSynthetic: true,
        },
      });

      clusterRecords.push({
        id: created.id,
        score: sent.score,
        label: sent.label,
        isPrimary: i < 3,
      });
      fbCounter++;
    }
    themeFeedbackMap.set(theme.key, clusterRecords);
  }

  // Create 7 FeedbackClusters linked to those feedback records
  const createdClusters = new Map<string, string>();
  const trends: Record<string, TrendDirection> = {
    onboarding: 'UP',
    performance: 'UP',
    notifications: 'UP',
    navigation: 'STABLE',
    integrations: 'STABLE',
    organization: 'DOWN',
    positive: 'STABLE',
  };

  for (const theme of THEMES) {
    const members = themeFeedbackMap.get(theme.key) ?? [];
    const dist = { POSITIVE: 0, NEUTRAL: 0, NEGATIVE: 0 };
    let sentSum = 0;
    for (const m of members) {
      dist[m.label]++;
      sentSum += m.score;
    }
    const avgSent = members.length ? Number((sentSum / members.length).toFixed(4)) : 0;

    const cluster = await prisma.feedbackCluster.create({
      data: {
        productId: product.id,
        title: theme.title,
        description: `Semantic cluster of ${members.length} feedback records in ${theme.area}. Themes: ${theme.keywords.join(', ')}.`,
        keywords: theme.keywords,
        size: members.length,
        avgSentiment: avgSent,
        sentimentDist: dist,
        confidence: theme.key === 'positive' ? 86.4 : Number((78 + rng() * 14).toFixed(1)),
        trendDirection: trends[theme.key] ?? 'STABLE',
        isIrrelevant: false,
        aiGenerated: true,
        engineMetadata: {
          engine: 'deterministic-tfidf-svd-lsa',
          seeded: true,
          isSynthetic: true,
        },
      },
    });
    createdClusters.set(theme.key, cluster.id);

    await prisma.clusterFeedback.createMany({
      data: members.map((m, idx) => ({
        clusterId: cluster.id,
        feedbackId: m.id,
        similarityScore: Number((0.92 - Math.min(0.28, idx * 0.004)).toFixed(4)),
        isRepresentative: m.isPrimary,
      })),
    });
  }

  // Generate >= 1,200 realistic product usage events across 300 users over 56 days
  const eventBatch: Array<{
    productId: string;
    datasetId: string;
    externalId: string;
    userIdRef: string;
    eventName: string;
    timestamp: Date;
    sessionId: string;
    productArea: string;
    deviceType: string;
    isSynthetic: boolean;
  }> = [];

  let evSeq = 1;
  const devices = ['Desktop', 'Web', 'Mobile'];

  for (let u = 1; u <= 300; u++) {
    const userIdRef = `usr_${u + 99}`;
    const device = devices[u % 10 < 5 ? 1 : u % 10 < 8 ? 0 : 2];
    const signupDay = Math.floor(rng() * 50) + 5; // 5 to 54 days ago
    const t0 = daysAgo(signupDay, 9);
    const sess1 = `sess_${u}_1`;

    eventBatch.push({
      productId: product.id,
      datasetId: eventsDataset.id,
      externalId: `FD-EV-${evSeq++}`,
      userIdRef,
      eventName: 'signup_completed',
      timestamp: t0,
      sessionId: sess1,
      productArea: 'Onboarding',
      deviceType: device,
      isSynthetic: true,
    });

    // ~86% start onboarding
    if (rng() < 0.86) {
      const t1 = new Date(t0.getTime() + (3 + Math.floor(rng() * 20)) * 60 * 1000);
      eventBatch.push({
        productId: product.id,
        datasetId: eventsDataset.id,
        externalId: `FD-EV-${evSeq++}`,
        userIdRef,
        eventName: 'onboarding_started',
        timestamp: t1,
        sessionId: sess1,
        productArea: 'Onboarding',
        deviceType: device,
        isSynthetic: true,
      });

      // ~62% of onboarding starters complete activation (significant drop-off!)
      if (rng() < 0.62) {
        const t2 = new Date(t1.getTime() + (8 + Math.floor(rng() * 90)) * 60 * 1000);
        eventBatch.push({
          productId: product.id,
          datasetId: eventsDataset.id,
          externalId: `FD-EV-${evSeq++}`,
          userIdRef,
          eventName: 'activation_workspace_created',
          timestamp: t2,
          sessionId: sess1,
          productArea: 'Onboarding',
          deviceType: device,
          isSynthetic: true,
        });

        // ~76% complete core action
        if (rng() < 0.76) {
          const t3 = new Date(t2.getTime() + (2 + Math.floor(rng() * 24)) * 3600 * 1000);
          eventBatch.push({
            productId: product.id,
            datasetId: eventsDataset.id,
            externalId: `FD-EV-${evSeq++}`,
            userIdRef,
            eventName: 'core_task_completed',
            timestamp: t3,
            sessionId: `sess_${u}_2`,
            productArea: 'Task Management',
            deviceType: device,
            isSynthetic: true,
          });

          // Extra realistic usage events for active users
          eventBatch.push({
            productId: product.id,
            datasetId: eventsDataset.id,
            externalId: `FD-EV-${evSeq++}`,
            userIdRef,
            eventName: 'board_loaded',
            timestamp: new Date(t3.getTime() + 1800 * 1000),
            sessionId: `sess_${u}_2`,
            productArea: 'Performance',
            deviceType: device,
            isSynthetic: true,
          });

          if (rng() < 0.65) {
            eventBatch.push({
              productId: product.id,
              datasetId: eventsDataset.id,
              externalId: `FD-EV-${evSeq++}`,
              userIdRef,
              eventName: 'notification_settings_opened',
              timestamp: new Date(t3.getTime() + 48 * 3600 * 1000),
              sessionId: `sess_${u}_3`,
              productArea: 'Notifications',
              deviceType: device,
              isSynthetic: true,
            });
          }

          // ~70% return in week 2
          if (rng() < 0.70) {
            const t4 = new Date(t0.getTime() + (7 + Math.floor(rng() * 6)) * 24 * 3600 * 1000);
            if (t4 < now) {
              eventBatch.push({
                productId: product.id,
                datasetId: eventsDataset.id,
                externalId: `FD-EV-${evSeq++}`,
                userIdRef,
                eventName: 'retained_week_2',
                timestamp: t4,
                sessionId: `sess_${u}_4`,
                productArea: 'Core UX',
                deviceType: device,
                isSynthetic: true,
              });
            }
          }
        }
      }
    }
  }

  // Update dataset rowCount to match actual generated events
  await prisma.productEvent.createMany({ data: eventBatch });
  await prisma.dataset.update({
    where: { id: eventsDataset.id },
    data: { rowCount: eventBatch.length, validCount: eventBatch.length },
  });

  await prisma.funnelDefinition.create({
    data: {
      productId: product.id,
      createdById: analystUser.id,
      name: 'FlowDesk Core Activation Funnel',
      steps: [
        'signup_completed',
        'onboarding_started',
        'activation_workspace_created',
        'core_task_completed',
        'retained_week_2',
      ],
      conversionWindowHours: 336,
    },
  });

  // Create 6 ProductProblems with Evidence
  const problemSpecs = [
    {
      key: 'onboarding',
      title: 'Steep Onboarding Drop-off & Blank Workspace Confusion',
      description:
        'New users abandon during workspace setup because they land on an empty board without guided templates or a progress checklist.',
      productArea: 'Onboarding',
      status: 'VALIDATED' as const,
      affectedUsersCount: 64,
      feedbackFrequency: 68,
      funnelDropOffRate: 38.2,
      confidenceLevel: 'HIGH' as const,
      evidences: [
        {
          type: 'QUANTITATIVE_FEEDBACK' as const,
          evidenceKind: 'OBSERVED' as const,
          title: 'Onboarding Cluster Volume',
          summary: '68 feedback records (20.2% of total feedback) cite empty workspace and setup confusion.',
          metricValue: 68,
          metricUnit: 'feedback items',
        },
        {
          type: 'USAGE_BEHAVIOR' as const,
          evidenceKind: 'OBSERVED' as const,
          title: 'Funnel Step 2 -> 3 Drop-off',
          summary: 'Approximately 38% of users starting onboarding fail to create their first workspace.',
          metricValue: 38.2,
          metricUnit: '% step drop-off',
        },
        {
          type: 'QUALITATIVE_INTERVIEW' as const,
          evidenceKind: 'OBSERVED' as const,
          title: 'Interview Cohort Observation',
          summary: '7 of 10 interviewed new signups could not locate sample templates within 3 minutes.',
          metricValue: 70,
          metricUnit: '% struggling',
        },
      ],
    },
    {
      key: 'performance',
      title: 'Slow Board Loading on Workspaces > 200 Tasks',
      description:
        'Client-side full-board hydration causes 6-8s delays when switching views or filtering large project backlogs.',
      productArea: 'Performance',
      status: 'VALIDATED' as const,
      affectedUsersCount: 52,
      feedbackFrequency: 56,
      funnelDropOffRate: 18.5,
      confidenceLevel: 'HIGH' as const,
      evidences: [
        {
          type: 'QUANTITATIVE_FEEDBACK' as const,
          evidenceKind: 'OBSERVED' as const,
          title: 'Performance Cluster Feedback',
          summary: '56 negative reports highlight board freeze and loading spinners on large boards.',
          metricValue: 56,
          metricUnit: 'feedback items',
        },
        {
          type: 'EXPERIMENT_RESULT' as const,
          evidenceKind: 'OBSERVED' as const,
          title: 'Before/After Virtualized Table Benchmark',
          summary: 'Observed p95 load latency dropped after pagination prototype in staging.',
          metricValue: 6.4,
          metricUnit: 'seconds baseline',
        },
      ],
    },
    {
      key: 'notifications',
      title: 'Notification Overload Without Digest Controls',
      description:
        'Granular field edits trigger immediate email and push alerts, causing users to disable notifications altogether.',
      productArea: 'Notifications',
      status: 'VALIDATED' as const,
      affectedUsersCount: 44,
      feedbackFrequency: 46,
      funnelDropOffRate: 14.0,
      confidenceLevel: 'HIGH' as const,
      evidences: [
        {
          type: 'QUANTITATIVE_FEEDBACK' as const,
          evidenceKind: 'OBSERVED' as const,
          title: 'Notification Spam Complaints',
          summary: '46 records report alert fatigue and lack of daily digest bundling.',
          metricValue: 46,
          metricUnit: 'feedback items',
        },
        {
          type: 'USAGE_BEHAVIOR' as const,
          evidenceKind: 'INFERRED' as const,
          title: 'Notification Settings Visits',
          summary: 'High frequency of notification_settings_opened events within 48h of activation suggests alert friction.',
          metricValue: 65,
          metricUnit: '% active users visiting settings',
        },
      ],
    },
    {
      key: 'navigation',
      title: 'Navigation Friction Across Nested Workspaces',
      description:
        'Users struggle to switch workspaces quickly and lose active filters when returning from task detail drawers.',
      productArea: 'Navigation',
      status: 'UNDER_REVIEW' as const,
      affectedUsersCount: 49,
      feedbackFrequency: 54,
      funnelDropOffRate: 12.1,
      confidenceLevel: 'MEDIUM' as const,
      evidences: [
        {
          type: 'QUANTITATIVE_FEEDBACK' as const,
          evidenceKind: 'OBSERVED' as const,
          title: 'Navigation Cluster Reports',
          summary: '54 reports across surveys and support tickets cite buried menus and lost filter state.',
          metricValue: 54,
          metricUnit: 'feedback items',
        },
      ],
    },
    {
      key: 'integrations',
      title: 'Missing Two-Way Slack & Calendar Integrations',
      description:
        'Teams manually duplicate deadlines and status updates due to lack of bidirectional Slack and Google Calendar sync.',
      productArea: 'Integrations',
      status: 'UNDER_REVIEW' as const,
      affectedUsersCount: 41,
      feedbackFrequency: 46,
      funnelDropOffRate: 9.4,
      confidenceLevel: 'MEDIUM' as const,
      evidences: [
        {
          type: 'QUANTITATIVE_FEEDBACK' as const,
          evidenceKind: 'OBSERVED' as const,
          title: 'Integration Requests',
          summary: '46 feature requests and interview notes request Slack & Calendar two-way sync.',
          metricValue: 46,
          metricUnit: 'feedback items',
        },
      ],
    },
    {
      key: 'organization',
      title: 'Lack of Subtasks & Bulk Task Triage',
      description:
        'Project leads spend excessive time updating individual cards due to missing multi-select bulk actions and subtasks.',
      productArea: 'Task Management',
      status: 'UNVALIDATED' as const,
      affectedUsersCount: 38,
      feedbackFrequency: 42,
      funnelDropOffRate: null,
      confidenceLevel: 'LOW' as const,
      evidences: [
        {
          type: 'QUANTITATIVE_FEEDBACK' as const,
          evidenceKind: 'OBSERVED' as const,
          title: 'Task Organization Cluster',
          summary: '42 feedback entries ask for subtasks and bulk editing; telemetry validation pending.',
          metricValue: 42,
          metricUnit: 'feedback items',
        },
      ],
    },
  ];

  const createdProblems = new Map<string, string>();
  for (const spec of problemSpecs) {
    const prob = await prisma.productProblem.create({
      data: {
        productId: product.id,
        createdById: analystUser.id,
        title: spec.title,
        description: spec.description,
        productArea: spec.productArea,
        status: spec.status,
        affectedUsersCount: spec.affectedUsersCount,
        feedbackFrequency: spec.feedbackFrequency,
        funnelDropOffRate: spec.funnelDropOffRate,
        confidenceLevel: spec.confidenceLevel,
        isSynthetic: true,
      },
    });
    createdProblems.set(spec.key, prob.id);

    for (const ev of spec.evidences) {
      await prisma.problemEvidence.create({
        data: {
          problemId: prob.id,
          clusterId: createdClusters.get(spec.key) ?? null,
          datasetId: feedbackDataset.id,
          createdById: analystUser.id,
          type: ev.type,
          evidenceKind: ev.evidenceKind,
          title: ev.title,
          summary: ev.summary,
          metricValue: ev.metricValue,
          metricUnit: ev.metricUnit,
          sourceRef: 'FlowDesk Q4 Synthetic Dataset',
        },
      });
    }
  }

  // Create 8 FeatureOpportunities
  const featureSpecs = [
    {
      title: 'Guided Onboarding Checklist & Starter Templates',
      problemKey: 'onboarding',
      description: 'Interactive 4-step workspace setup checklist with industry-ready template seeding.',
      targetUsers: 'New workspace creators and invited team members',
      status: 'SHIPPED' as const,
      impactScore: 90,
      impactSource: 'DATA_DERIVED' as const,
      effortScore: 32,
      effortSource: 'MANUAL_ESTIMATE' as const,
      confidenceScore: 88,
      confidenceSource: 'DATA_DERIVED' as const,
      frequencyRaw: 64,
      evidenceSummary: '68 feedback items, 38.2% funnel drop-off at activation, 7/10 interview validation.',
      missingDataNotes: null,
    },
    {
      title: 'Virtualized Board & Incremental Query Caching',
      problemKey: 'performance',
      description: 'Paginate large task boards (>100 cards) and cache workspace metadata client-side.',
      targetUsers: 'Power teams with >200 active tasks per project',
      status: 'SHIPPED' as const,
      impactScore: 86,
      impactSource: 'DATA_DERIVED' as const,
      effortScore: 54,
      effortSource: 'MANUAL_ESTIMATE' as const,
      confidenceScore: 84,
      confidenceSource: 'DATA_DERIVED' as const,
      frequencyRaw: 52,
      evidenceSummary: '56 latency complaints and verified 6.4s baseline p95 load time.',
      missingDataNotes: null,
    },
    {
      title: 'Smart Notification Digest & Quiet Hours',
      problemKey: 'notifications',
      description: 'Batch non-mention updates into configurable hourly/daily digests with instant mute.',
      targetUsers: 'Cross-functional teams receiving high daily card volume',
      status: 'IN_DECISION' as const,
      impactScore: 78,
      impactSource: 'DATA_DERIVED' as const,
      effortScore: 28,
      effortSource: 'MANUAL_ESTIMATE' as const,
      confidenceScore: 82,
      confidenceSource: 'DATA_DERIVED' as const,
      frequencyRaw: 44,
      evidenceSummary: '46 alert-fatigue complaints and 65% active user settings visits.',
      missingDataNotes: null,
    },
    {
      title: 'Command-K Quick Switcher & Preserved Filter State',
      problemKey: 'navigation',
      description: 'Unified keyboard command palette and persistent URL-backed board filters.',
      targetUsers: 'Multi-project managers switching workspaces daily',
      status: 'PRIORITIZED' as const,
      impactScore: 74,
      impactSource: 'DATA_DERIVED' as const,
      effortScore: 36,
      effortSource: 'MANUAL_ESTIMATE' as const,
      confidenceScore: 70,
      confidenceSource: 'DATA_DERIVED' as const,
      frequencyRaw: 49,
      evidenceSummary: '54 navigation friction reports across surveys and support tickets.',
      missingDataNotes: 'Click-path telemetry on nested menus not yet instrumented.',
    },
    {
      title: 'Two-Way Google Calendar & Slack Sync',
      problemKey: 'integrations',
      description: 'Bidirectional task due-date sync with Google Calendar and @mention threads in Slack.',
      targetUsers: 'Engineering and ops teams using Slack as primary hub',
      status: 'PRIORITIZED' as const,
      impactScore: 82,
      impactSource: 'MANUAL_ESTIMATE' as const,
      effortScore: 72,
      effortSource: 'MANUAL_ESTIMATE' as const,
      confidenceScore: 68,
      confidenceSource: 'DATA_DERIVED' as const,
      frequencyRaw: 41,
      evidenceSummary: '46 integration feature requests; OAuth maintenance adds effort.',
      missingDataNotes: 'Retention lift from external integrations is manually estimated.',
    },
    {
      title: 'Multi-Select Bulk Task Actions Bar',
      problemKey: 'organization',
      description: 'Select multiple cards to batch update assignee, priority, tags, or column.',
      targetUsers: 'Team leads running weekly sprint triage',
      status: 'CANDIDATE' as const,
      impactScore: 66,
      impactSource: 'MANUAL_ESTIMATE' as const,
      effortScore: 30,
      effortSource: 'MANUAL_ESTIMATE' as const,
      confidenceScore: 54,
      confidenceSource: 'MANUAL_ESTIMATE' as const,
      frequencyRaw: 38,
      evidenceSummary: '42 feedback mentions; problem still unvalidated by telemetry.',
      missingDataNotes: 'Problem status is UNVALIDATED; no funnel impact data.',
    },
    {
      title: 'Nested Subtasks & Parent Progress Rollup',
      problemKey: 'organization',
      description: 'Support 2-level subtasks with automatic completion percentage on parent cards.',
      targetUsers: 'Product and engineering squads breaking down epics',
      status: 'CANDIDATE' as const,
      impactScore: 72,
      impactSource: 'MANUAL_ESTIMATE' as const,
      effortScore: 68,
      effortSource: 'MANUAL_ESTIMATE' as const,
      confidenceScore: 48,
      confidenceSource: 'MANUAL_ESTIMATE' as const,
      frequencyRaw: 34,
      evidenceSummary: 'Requested alongside bulk triage; schema migration increases complexity.',
      missingDataNotes: 'Confidence below 50 pending qualitative validation.',
    },
    {
      title: 'Template Gallery & Community Blueprints',
      problemKey: 'onboarding',
      description: 'Curated public gallery of 25+ workflow blueprints for marketing, eng, and ops.',
      targetUsers: 'Self-serve new signups evaluating use cases',
      status: 'SHIPPED' as const,
      impactScore: 68,
      impactSource: 'DATA_DERIVED' as const,
      effortScore: 42,
      effortSource: 'MANUAL_ESTIMATE' as const,
      confidenceScore: 74,
      confidenceSource: 'DATA_DERIVED' as const,
      frequencyRaw: 40,
      evidenceSummary: 'Supports onboarding templates discovery for non-technical teams.',
      missingDataNotes: null,
    },
  ];

  const createdFeatures: Array<{
    id: string;
    title: string;
    problemId: string;
    problemTitle: string;
    problemStatus: string;
    impactScore: number;
    impactSource: 'DATA_DERIVED' | 'MANUAL_ESTIMATE';
    effortScore: number;
    effortSource: 'DATA_DERIVED' | 'MANUAL_ESTIMATE';
    confidenceScore: number;
    confidenceSource: 'DATA_DERIVED' | 'MANUAL_ESTIMATE';
    frequencyRaw: number;
    evidenceSummary: string;
    missingDataNotes: string | null;
    evidenceCount: number;
  }> = [];

  for (const fs of featureSpecs) {
    const probId = createdProblems.get(fs.problemKey)!;
    const probSpec = problemSpecs.find((p) => p.key === fs.problemKey)!;
    const feat = await prisma.featureOpportunity.create({
      data: {
        productId: product.id,
        problemId: probId,
        createdById: pmUser.id,
        title: fs.title,
        description: fs.description,
        targetUsers: fs.targetUsers,
        status: fs.status,
        impactScore: fs.impactScore,
        impactSource: fs.impactSource,
        effortScore: fs.effortScore,
        effortSource: fs.effortSource,
        confidenceScore: fs.confidenceScore,
        confidenceSource: fs.confidenceSource,
        frequencyRaw: fs.frequencyRaw,
        evidenceSummary: fs.evidenceSummary,
        missingDataNotes: fs.missingDataNotes,
        isSynthetic: true,
      },
    });
    createdFeatures.push({
      id: feat.id,
      title: feat.title,
      problemId: probId,
      problemTitle: probSpec.title,
      problemStatus: probSpec.status,
      impactScore: feat.impactScore,
      impactSource: feat.impactSource,
      effortScore: feat.effortScore,
      effortSource: feat.effortSource,
      confidenceScore: feat.confidenceScore,
      confidenceSource: feat.confidenceSource,
      frequencyRaw: feat.frequencyRaw,
      evidenceSummary: feat.evidenceSummary,
      missingDataNotes: feat.missingDataNotes,
      evidenceCount: probSpec.evidences.length,
    });
  }

  // Create initial baseline PrioritizationRun
  const scores = scoreFeatures(createdFeatures, DEFAULT_WEIGHTS, 'LOG_DISTINCT_USERS');
  const baselineRun = await prisma.prioritizationRun.create({
    data: {
      productId: product.id,
      createdById: pmUser.id,
      name: 'Q4 Baseline Prioritization (40/30/20/10)',
      impactWeight: DEFAULT_WEIGHTS.impactWeight,
      frequencyWeight: DEFAULT_WEIGHTS.frequencyWeight,
      confidenceWeight: DEFAULT_WEIGHTS.confidenceWeight,
      effortWeight: DEFAULT_WEIGHTS.effortWeight,
      normalizationMethod: 'LOG_DISTINCT_USERS',
      formulaText: buildFormulaText(DEFAULT_WEIGHTS, 'LOG_DISTINCT_USERS'),
      scenarioName: 'Default Balanced Model',
    },
  });

  await prisma.prioritizationScore.createMany({
    data: scores.map((s) => ({
      runId: baselineRun.id,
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
      scoreBreakdown: s.scoreBreakdown,
    })),
  });

  // Record 1 transparent PM override example on Smart Notification Digest
  const digestScore = scores.find((s) => s.title.includes('Smart Notification Digest'));
  if (digestScore) {
    await prisma.prioritizationOverride.create({
      data: {
        runId: baselineRun.id,
        featureId: digestScore.featureId,
        userId: pmUser.id,
        originalRank: digestScore.rank,
        newRank: 2,
        originalScore: digestScore.priorityScore,
        newPriorityLabel: 'P1 - Fast-Tracked',
        reason:
          'Elevated ahead of larger integrations due to rising week-over-week alert fatigue trend and low 28/100 engineering effort.',
        supportingEvidence: '46 negative feedback records + 65% active user settings visits.',
      },
    });
  }

  // Create 4 ProductDecisions (3 COMPLETED, 1 APPROVED)
  const featOnboarding = createdFeatures[0];
  const featPerf = createdFeatures[1];
  const featDigest = createdFeatures[2];
  const featNav = createdFeatures[3];

  const dec1 = await prisma.productDecision.create({
    data: {
      productId: product.id,
      problemId: featOnboarding.problemId,
      featureId: featOnboarding.id,
      prioritizationRunId: baselineRun.id,
      ownerId: pmUser.id,
      title: 'Ship Guided Onboarding Checklist & Starter Templates',
      problemStatement:
        '38.2% of new users drop off between onboarding_started and activation_workspace_created.',
      rationale:
        'Ranked #1 in Q4 Baseline Prioritization. Addressing empty-state confusion directly targets our largest funnel bottleneck with moderate effort (32/100).',
      expectedOutcome: 'Increase onboarding-to-activation rate by at least +12 percentage points.',
      supportingEvidence: {
        clusterSize: 68,
        funnelDropOffPct: 38.2,
        interviewValidation: '7/10 participants struggled with blank workspace',
      },
      status: 'COMPLETED',
      decidedAt: daysAgo(28),
      isSynthetic: true,
      alternatives: {
        create: [
          {
            title: 'Live 1-on-1 Onboarding Concierge Calls',
            reasonRejected: 'Does not scale for self-serve signups and requires dedicated CS headcount.',
            estimatedScore: 54.0,
          },
          {
            title: 'Video Walkthrough Modal Only',
            reasonRejected: 'Passive video tutorials showed low completion in prior benchmarks.',
            estimatedScore: 61.5,
          },
        ],
      },
    },
  });

  const dec2 = await prisma.productDecision.create({
    data: {
      productId: product.id,
      problemId: featPerf.problemId,
      featureId: featPerf.id,
      prioritizationRunId: baselineRun.id,
      ownerId: pmUser.id,
      title: 'Implement Virtualized Board Rendering & Incremental Cache',
      problemStatement:
        'Teams managing >200 tasks experience 6-8s board loads, causing negative reviews and workflow abandonment.',
      rationale:
        'High severity across retained accounts (56 feedback records, high confidence). Prevents churn among power teams.',
      expectedOutcome: 'Reduce p95 board load time from 6.4s to under 1.8s.',
      supportingEvidence: {
        clusterSize: 56,
        baselineLatencySeconds: 6.4,
      },
      status: 'COMPLETED',
      decidedAt: daysAgo(21),
      isSynthetic: true,
      alternatives: {
        create: [
          {
            title: 'Hard Cap Active Board Tasks at 150',
            reasonRejected: 'Unacceptable restriction for enterprise engineering backlogs.',
            estimatedScore: 39.2,
          },
        ],
      },
    },
  });

  const dec3 = await prisma.productDecision.create({
    data: {
      productId: product.id,
      problemId: createdFeatures[7].problemId,
      featureId: createdFeatures[7].id,
      prioritizationRunId: baselineRun.id,
      ownerId: pmUser.id,
      title: 'Launch Self-Serve Template Gallery Blueprints',
      problemStatement: 'Self-serve teams lack industry-specific starting workflows.',
      rationale: 'Complements onboarding checklist with zero engineering lock-in.',
      expectedOutcome: 'Lift week-2 retention for non-engineering workspaces by 5%.',
      supportingEvidence: { clusterSize: 40 },
      status: 'COMPLETED',
      decidedAt: daysAgo(15),
      isSynthetic: true,
      alternatives: {
        create: [
          {
            title: 'PDF Setup Guides in Help Center',
            reasonRejected: 'Requires leaving the product canvas; weak engagement.',
            estimatedScore: 44.0,
          },
        ],
      },
    },
  });

  await prisma.productDecision.create({
    data: {
      productId: product.id,
      problemId: featDigest.problemId,
      featureId: featDigest.id,
      prioritizationRunId: baselineRun.id,
      ownerId: pmUser.id,
      title: 'Roll Out Smart Notification Digest & Quiet Hours',
      problemStatement: 'Excessive alert volume triggers notification fatigue and disabled channels.',
      rationale: 'Fast-tracked via PM override due to rising negative trend and low implementation effort (28/100).',
      expectedOutcome: 'Reduce notification opt-out rate by 30% and improve weekly retention.',
      supportingEvidence: { clusterSize: 46, settingsVisitPct: 65 },
      status: 'APPROVED',
      decidedAt: daysAgo(5),
      isSynthetic: true,
      alternatives: {
        create: [
          {
            title: 'Disable Email Alerts Globally by Default',
            reasonRejected: 'Risk of users missing critical @mention deadlines.',
            estimatedScore: 52.0,
          },
        ],
      },
    },
  });

  await prisma.productDecision.create({
    data: {
      productId: product.id,
      problemId: featNav.problemId,
      featureId: featNav.id,
      prioritizationRunId: baselineRun.id,
      ownerId: pmUser.id,
      title: 'Design Command-K Quick Switcher & Persistent Filters',
      problemStatement: 'Users lose filter state across nested project views.',
      rationale: 'Scheduled for next sprint discovery.',
      expectedOutcome: 'Reduce workspace navigation time by 25%.',
      supportingEvidence: { clusterSize: 54 },
      status: 'UNDER_REVIEW',
      decidedAt: daysAgo(2),
      isSynthetic: true,
    },
  });

  // Create 3 Experiments with real statistical evaluations
  const ab1Stats = evaluateAbTest({
    controlSize: 620,
    controlConversions: 384, // 61.94%
    treatmentSize: 615,
    treatmentConversions: 468, // 76.10%
  });

  const exp1 = await prisma.experiment.create({
    data: {
      productId: product.id,
      decisionId: dec1.id,
      createdById: pmUser.id,
      name: 'Guided Onboarding Checklist A/B Test',
      hypothesis:
        'Showing a 4-step interactive checklist with starter templates increases workspace activation rate over the blank state.',
      targetMetric: 'Onboarding -> Workspace Activation Rate (%)',
      baselineMetric: 61.94,
      expectedImprovement: 12.0,
      experimentType: 'AB_TEST',
      status: 'EVALUATED',
      startDate: daysAgo(26),
      endDate: daysAgo(12),
      sampleSize: 1235,
      outcomeAchieved: true,
      conclusion:
        'Treatment outperformed control by +14.16 percentage points (22.86% relative lift, p < 0.0001). Outcome achieved; rolled out to 100% of new signups.',
      limitations: 'Evaluated over a 14-day window; long-term 90-day retention continues to be monitored.',
      isSynthetic: true,
    },
  });

  await prisma.experimentResult.create({
    data: {
      experimentId: exp1.id,
      controlSize: 620,
      controlConversions: 384,
      treatmentSize: 615,
      treatmentConversions: 468,
      ...ab1Stats,
      evaluatedAt: daysAgo(11),
    },
  });

  const ab2Stats = evaluateAbTest({
    controlSize: 310,
    controlConversions: 128,
    treatmentSize: 305,
    treatmentConversions: 136,
  });

  const exp2 = await prisma.experiment.create({
    data: {
      productId: product.id,
      decisionId: dec3.id,
      createdById: analystUser.id,
      name: 'Template Gallery Blueprints Week-2 Retention Test',
      hypothesis:
        'Surfacing community workflow blueprints during week 1 increases week-2 user return rate.',
      targetMetric: 'Week-2 Subsequent Activity Rate (%)',
      baselineMetric: 41.29,
      expectedImprovement: 5.0,
      experimentType: 'AB_TEST',
      status: 'INCONCLUSIVE',
      startDate: daysAgo(14),
      endDate: daysAgo(3),
      sampleSize: 615,
      outcomeAchieved: false,
      conclusion:
        'Observed +3.30pp difference (p = 0.405), which is not statistically significant at alpha = 0.05. Experiment remains inconclusive.',
      limitations: 'Sample size underpowered to detect lifts smaller than 6 percentage points.',
      isSynthetic: true,
    },
  });

  await prisma.experimentResult.create({
    data: {
      experimentId: exp2.id,
      controlSize: 310,
      controlConversions: 128,
      treatmentSize: 305,
      treatmentConversions: 136,
      ...ab2Stats,
      evaluatedAt: daysAgo(2),
    },
  });

  const baStats = evaluateNonRandomized('BEFORE_AFTER', {
    beforeValue: 6.4,
    afterValue: 1.55,
    qualitativeNotes: 'Measured across 14 days pre- and post-virtualization release on boards >200 tasks.',
  });

  const exp3 = await prisma.experiment.create({
    data: {
      productId: product.id,
      decisionId: dec2.id,
      createdById: pmUser.id,
      name: 'Virtualized Board Load Latency Before/After Evaluation',
      hypothesis: 'Row virtualization & incremental caching reduces p95 board load time below 1.8s.',
      targetMetric: 'p95 Board Load Time (seconds)',
      baselineMetric: 6.4,
      expectedImprovement: -70.0,
      experimentType: 'BEFORE_AFTER',
      status: 'EVALUATED',
      startDate: daysAgo(20),
      endDate: daysAgo(7),
      sampleSize: 480,
      outcomeAchieved: true,
      conclusion:
        'p95 load time decreased from 6.40s to 1.55s (-75.78%). Target threshold (<1.8s) achieved.',
      limitations:
        'Non-randomized before/after comparison; concurrent CDN cache tuning may partially contribute to improvement.',
      isSynthetic: true,
    },
  });

  await prisma.experimentResult.create({
    data: {
      experimentId: exp3.id,
      ...baStats,
      evaluatedAt: daysAgo(6),
    },
  });

  // Seed AnalystRecommendations spanning full lifecycle (SUBMITTED, CHANGES_REQUESTED, IN_ROADMAP, REJECTED)
  const navRec = await prisma.analystRecommendation.create({
    data: {
      productId: product.id,
      problemId: createdProblems.get('navigation')!,
      featureId: featNav.id,
      submittedById: analystUser.id,
      title: 'Introduce Command-K Switcher & URL-Persisted Board Filters',
      summary:
        '54 feedback reports and 49 affected users cite disorienting nested navigation and lost filter states across workspace switches.',
      recommendedAction: 'Ship Command-K quick workspace switcher and preserve active board filters in URL query state.',
      evidenceSummary: '54 quantitative feedback items (Navigation cluster), 12.1% funnel drop-off.',
      frequencyScore: 86,
      impactScore: 74,
      effortScore: 36,
      confidenceScore: 70,
      aiPriorityScore: 75.8,
      aiExplanation:
        'AI score 75.8/100 weighted from Impact (74×40%=29.6), Frequency (86×30%=25.8), Confidence (70×20%=14.0), Effort (100-36×10%=6.4).',
      businessImpact: 'HIGH',
      urgency: 'IMMEDIATE',
      status: 'SUBMITTED',
      isSynthetic: true,
      submittedAt: daysAgo(2),
    },
  });

  const intRec = await prisma.analystRecommendation.create({
    data: {
      productId: product.id,
      problemId: createdProblems.get('integrations')!,
      featureId: createdFeatures[4].id,
      submittedById: analystUser.id,
      reviewedById: pmUser.id,
      title: 'Add Two-Way Google Calendar & Slack Notification Sync',
      summary: '46 integration requests from engineering and ops teams manually copying deadlines.',
      recommendedAction: 'Build OAuth Slack status threads and bidirectional Google Calendar sync.',
      evidenceSummary: '46 feature requests and interview observations; retention lift not yet instrumented.',
      frequencyScore: 79,
      impactScore: 82,
      effortScore: 72,
      confidenceScore: 68,
      aiPriorityScore: 72.9,
      aiExplanation:
        'AI score 72.9/100; confidence moderated (68/100) pending retention telemetry breakdown by team size.',
      businessImpact: 'HIGH',
      urgency: 'THIS_QUARTER',
      status: 'CHANGES_REQUESTED',
      reviewNotes:
        'Please separate Slack vs Google Calendar demand counts and estimate retention impact for >10-seat workspaces before roadmap approval.',
      isSynthetic: true,
      submittedAt: daysAgo(6),
      reviewedAt: daysAgo(4),
    },
  });

  await prisma.analystRecommendation.create({
    data: {
      productId: product.id,
      problemId: createdProblems.get('onboarding')!,
      featureId: featOnboarding.id,
      submittedById: analystUser.id,
      reviewedById: pmUser.id,
      title: 'Guided 4-Step Onboarding Checklist & Starter Templates',
      summary: '68 feedback items and 38.2% funnel drop-off between onboarding_started and activation_workspace_created.',
      recommendedAction: 'Replace empty workspace state with guided setup checklist and role templates.',
      evidenceSummary: '68 feedback records, 38.2% funnel step drop-off, 7/10 user interview failures.',
      frequencyScore: 100,
      impactScore: 90,
      effortScore: 32,
      confidenceScore: 88,
      aiPriorityScore: 90.4,
      aiExplanation: 'Highest evidence-backed opportunity across both quantitative telemetry and qualitative interviews.',
      businessImpact: 'CRITICAL',
      urgency: 'IMMEDIATE',
      status: 'IN_ROADMAP',
      reviewNotes: 'Approved for immediate rollout and A/B validation.',
      roadmapQuarter: 'Q4 2026',
      resourceAllocation: 'Activation Squad (2 FE, 1 BE, 1 Design)',
      outcomeStatus: 'ACHIEVED',
      isSynthetic: true,
      submittedAt: daysAgo(30),
      reviewedAt: daysAgo(28),
    },
  });

  await prisma.analystRecommendation.create({
    data: {
      productId: product.id,
      problemId: createdProblems.get('notifications')!,
      featureId: featDigest.id,
      submittedById: analystUser.id,
      reviewedById: pmUser.id,
      title: 'Smart Notification Digest & Quiet Hours',
      summary: '46 alert fatigue reports and 65% of active users opening notification settings within 48h.',
      recommendedAction: 'Introduce hourly/daily digest bundling and channel-level mute.',
      evidenceSummary: '46 negative feedback items + 65% settings visit rate.',
      frequencyScore: 81,
      impactScore: 78,
      effortScore: 28,
      confidenceScore: 82,
      aiPriorityScore: 79.1,
      aiExplanation: 'Strong ROI due to low 28/100 engineering effort and rising negative alert trend.',
      businessImpact: 'HIGH',
      urgency: 'IMMEDIATE',
      status: 'IN_ROADMAP',
      managerPriorityOverride: 2,
      overrideJustification: 'Fast-tracked to #2 ahead of integrations due to rising week-over-week alert fatigue.',
      reviewNotes: 'Approved with priority override #2 for Core Experience squad.',
      roadmapQuarter: 'Q1 2027',
      resourceAllocation: 'Core Experience Squad (1 FE, 1 BE)',
      outcomeStatus: 'ON_TRACK',
      isSynthetic: true,
      submittedAt: daysAgo(7),
      reviewedAt: daysAgo(5),
    },
  });

  await prisma.analystRecommendation.create({
    data: {
      productId: product.id,
      problemId: createdProblems.get('organization')!,
      featureId: createdFeatures[6].id,
      submittedById: analystUser.id,
      reviewedById: pmUser.id,
      title: 'Deep Nested Subtasks with Parent Rollup',
      summary: 'Requested in 42 task organization comments, though usage telemetry shows minimal epic hierarchy usage.',
      recommendedAction: 'Add 2-level subtasks and completion progress rollup.',
      evidenceSummary: '42 feedback items; problem remains UNVALIDATED in telemetry.',
      frequencyScore: 68,
      impactScore: 72,
      effortScore: 68,
      confidenceScore: 48,
      aiPriorityScore: 62.0,
      aiExplanation: 'Low confidence (48/100) and high schema complexity (68/100 effort).',
      businessImpact: 'MEDIUM',
      urgency: 'BACKLOG',
      status: 'REJECTED',
      reviewNotes: 'Rejected for current cycle: problem unvalidated and multi-select bulk triage delivers faster value.',
      isSynthetic: true,
      submittedAt: daysAgo(12),
      reviewedAt: daysAgo(10),
    },
  });

  // Seed shared notifications
  await prisma.notification.createMany({
    data: [
      {
        organizationId: org.id,
        productId: product.id,
        recipientRole: 'PRODUCT_MANAGER',
        title: 'New Analyst Recommendation Submitted',
        message: `Liam Patel submitted "${navRec.title}" (AI Score ${navRec.aiPriorityScore}/100) for your review.`,
        entityType: 'AnalystRecommendation',
        entityId: navRec.id,
        isRead: false,
      },
      {
        organizationId: org.id,
        productId: product.id,
        recipientUserId: analystUser.id,
        recipientRole: 'ANALYST',
        title: 'Manager Requested Changes on Recommendation',
        message: `Maya Lin requested further breakdown on "${intRec.title}".`,
        entityType: 'AnalystRecommendation',
        entityId: intRec.id,
        isRead: false,
      },
    ],
  });

  await prisma.auditLog.create({
    data: {
      organizationId: org.id,
      productId: product.id,
      userId: pmUser.id,
      action: 'SEED_DEMO_PRODUCT',
      entityType: 'Product',
      entityId: product.id,
      details: {
        feedbackCount: 336,
        eventCount: eventBatch.length,
        problemCount: problemSpecs.length,
        featureCount: featureSpecs.length,
      },
    },
  });

  console.log(
    `Seeded FlowDesk demo environment: 336 feedback, ${eventBatch.length} events, 7 clusters, 6 problems, 8 features, 5 decisions, 3 experiments.`
  );
}

if (require.main === module) {
  runSeed()
    .catch((err) => {
      console.error('Seed error:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
