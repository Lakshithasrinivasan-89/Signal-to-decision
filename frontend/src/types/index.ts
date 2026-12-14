export type UserRole = 'PRODUCT_MANAGER' | 'ANALYST';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  organizationId: string;
  organizationName: string;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  isDemo: boolean;
  membershipRole?: UserRole;
  _count?: {
    feedbacks: number;
    events: number;
    problems: number;
    features: number;
    decisions: number;
  };
}

export interface DateRange {
  preset: '7d' | '30d' | '60d' | 'all';
  startDate?: string;
  endDate?: string;
}

export interface DashboardData {
  kpis: {
    totalFeedback: number;
    feedbackChangePct: number | null;
    uniqueProblemsIdentified: number;
    highPriorityOpportunities: number;
    funnelConversionRate: number;
    openProductDecisions: number;
  };
  feedbackTrend: Array<{
    date: string;
    total: number;
    negative: number;
    neutral: number;
    positive: number;
  }>;
  topProblems: Array<{
    id: string;
    title: string;
    size: number;
    avgSentiment: number;
    trendDirection: 'UP' | 'STABLE' | 'DOWN';
  }>;
  funnel: {
    steps: Array<{
      stepOrder: number;
      eventName: string;
      usersCount: number;
      conversionRateFromStart: number;
      dropOffRateFromStart: number;
      stepConversionRate: number;
      stepDropOffRate: number;
      absoluteUserLossFromPrev: number;
      medianSecondsFromPrev: number | null;
    }>;
    totalEnteringUsers: number;
    totalCompletedUsers: number;
    overallConversionRate: number;
    conversionWindowHours: number;
  };
  topOpportunities: Array<{
    featureId: string;
    featureName: string;
    problemName: string;
    frequency: number;
    impactScore: number;
    effortScore: number;
    confidence: number;
    priorityScore: number;
    rank: number;
    recommendedAction: string;
  }>;
  recentDecisions: Array<{
    id: string;
    title: string;
    status: string;
    decidedAt: string;
    problem: { title: string };
    feature: { title: string };
    owner: { name: string; role: UserRole };
    supportingEvidence: Record<string, unknown>;
  }>;
  availableCategories: string[];
  datasetHealth?: {
    totalDatasets: number;
    userUploadedCount: number;
    syntheticCount: number;
    totalValidRows: number;
    totalDuplicates: number;
    totalErrors: number;
    datasets: Array<{
      id: string;
      name: string;
      type: string;
      status: string;
      rowCount: number;
      validCount: number;
      duplicateCount: number;
      errorCount: number;
      isSynthetic: boolean;
    }>;
  };
  pendingReviewProblems?: Array<{
    id: string;
    title: string;
    productArea: string;
    affectedUsersCount: number;
    feedbackFrequency: number;
    confidenceLevel: string;
  }>;
  sentimentDistribution?: {
    POSITIVE: number;
    NEUTRAL: number;
    NEGATIVE: number;
  };
  recommendations?: any[];
  experimentsSummary?: any[];
  recentAuditLogs?: any[];
}
