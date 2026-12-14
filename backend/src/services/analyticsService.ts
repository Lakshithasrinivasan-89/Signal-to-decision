export interface RawEventRecord {
  userIdRef: string;
  eventName: string;
  timestamp: Date;
  productArea?: string | null;
  deviceType?: string | null;
}

export interface FunnelStepMetric {
  stepOrder: number;
  eventName: string;
  usersCount: number;
  conversionRateFromStart: number; // Users completing step / Users entering funnel (%)
  dropOffRateFromStart: number; // 100 - conversionRateFromStart (%)
  stepConversionRate: number; // Users at step k / Users at step k-1 (%)
  stepDropOffRate: number; // 100 - stepConversionRate (%)
  absoluteUserLossFromPrev: number;
  medianSecondsFromPrev: number | null;
}

export interface FunnelCalculationResult {
  steps: FunnelStepMetric[];
  totalEnteringUsers: number;
  totalCompletedUsers: number;
  overallConversionRate: number;
  conversionWindowHours: number;
}

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(1));
  }
  return Number(sorted[mid].toFixed(1));
}

/**
 * Pure ordered sequential funnel calculator.
 * For each user, finds their earliest occurrence of step 1 (t_0), then sequentially matches
 * step k >= step k-1 within conversionWindowHours of t_0.
 */
export function calculateFunnelMetrics(
  events: RawEventRecord[],
  stepNames: string[],
  conversionWindowHours = 168
): FunnelCalculationResult {
  if (stepNames.length === 0) {
    return {
      steps: [],
      totalEnteringUsers: 0,
      totalCompletedUsers: 0,
      overallConversionRate: 0,
      conversionWindowHours,
    };
  }

  const windowMs = conversionWindowHours * 3600 * 1000;
  const stepSet = new Set(stepNames);

  // Group relevant events per user sorted chronologically
  const eventsByUser = new Map<string, Array<{ eventName: string; ts: number }>>();
  for (const ev of events) {
    if (!stepSet.has(ev.eventName)) continue;
    const list = eventsByUser.get(ev.userIdRef) ?? [];
    list.push({ eventName: ev.eventName, ts: ev.timestamp.getTime() });
    eventsByUser.set(ev.userIdRef, list);
  }

  for (const list of eventsByUser.values()) {
    list.sort((a, b) => a.ts - b.ts);
  }

  const stepCounts = new Array<number>(stepNames.length).fill(0);
  const stepTransitionDurations: number[][] = stepNames.map(() => []);

  for (const userEvents of eventsByUser.values()) {
    const firstStepIdx = userEvents.findIndex((e) => e.eventName === stepNames[0]);
    if (firstStepIdx === -1) continue;

    const startTs = userEvents[firstStepIdx].ts;
    let prevTs = startTs;
    let searchFrom = firstStepIdx + 1;
    stepCounts[0]++;

    for (let s = 1; s < stepNames.length; s++) {
      let matchedTs: number | null = null;
      for (let i = searchFrom; i < userEvents.length; i++) {
        const candidate = userEvents[i];
        if (candidate.ts - startTs > windowMs) break;
        if (candidate.eventName === stepNames[s] && candidate.ts >= prevTs) {
          matchedTs = candidate.ts;
          searchFrom = i + 1;
          break;
        }
      }
      if (matchedTs === null) break;
      stepCounts[s]++;
      stepTransitionDurations[s].push((matchedTs - prevTs) / 1000);
      prevTs = matchedTs;
    }
  }

  const totalEntering = stepCounts[0];
  const steps: FunnelStepMetric[] = stepNames.map((name, idx) => {
    const count = stepCounts[idx];
    const prevCount = idx === 0 ? count : stepCounts[idx - 1];
    const conversionFromStart = totalEntering > 0 ? Number(((count / totalEntering) * 100).toFixed(2)) : 0;
    const dropOffFromStart = totalEntering > 0 ? Number((100 - conversionFromStart).toFixed(2)) : 0;
    const stepConv = prevCount > 0 ? Number(((count / prevCount) * 100).toFixed(2)) : 0;
    const stepDrop = prevCount > 0 ? Number((100 - stepConv).toFixed(2)) : 0;

    return {
      stepOrder: idx + 1,
      eventName: name,
      usersCount: count,
      conversionRateFromStart: conversionFromStart,
      dropOffRateFromStart: dropOffFromStart,
      stepConversionRate: idx === 0 ? 100 : stepConv,
      stepDropOffRate: idx === 0 ? 0 : stepDrop,
      absoluteUserLossFromPrev: idx === 0 ? 0 : Math.max(0, prevCount - count),
      medianSecondsFromPrev: idx === 0 ? null : computeMedian(stepTransitionDurations[idx]),
    };
  });

  const totalCompleted = stepCounts[stepNames.length - 1];
  const overallConversionRate =
    totalEntering > 0 ? Number(((totalCompleted / totalEntering) * 100).toFixed(2)) : 0;

  return {
    steps,
    totalEnteringUsers: totalEntering,
    totalCompletedUsers: totalCompleted,
    overallConversionRate,
    conversionWindowHours,
  };
}

export interface CohortRow {
  cohortLabel: string;
  cohortSize: number;
  periods: Array<{
    periodIndex: number;
    activeUsers: number;
    subsequentActivityRate: number;
  }>;
}

/**
 * Cohort analysis grouped by user's first-activity ISO week (or day).
 * Explicitly reports "subsequentActivityRate" (% of cohort users with >= 1 event in period k).
 */
export function calculateCohortAnalysis(events: RawEventRecord[], maxPeriods = 6): {
  metricDefinition: string;
  granularity: 'week';
  cohorts: CohortRow[];
} {
  const firstActivity = new Map<string, number>();
  const userWeeks = new Map<string, Set<number>>();

  const weekIndex = (date: Date) => {
    const utcDay = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    return Math.floor(utcDay / (7 * 24 * 3600 * 1000));
  };

  for (const ev of events) {
    const w = weekIndex(ev.timestamp);
    const curFirst = firstActivity.get(ev.userIdRef);
    if (curFirst === undefined || w < curFirst) {
      firstActivity.set(ev.userIdRef, w);
    }
    const set = userWeeks.get(ev.userIdRef) ?? new Set<number>();
    set.add(w);
    userWeeks.set(ev.userIdRef, set);
  }

  const cohortUsers = new Map<number, string[]>();
  for (const [userId, firstW] of firstActivity.entries()) {
    const arr = cohortUsers.get(firstW) ?? [];
    arr.push(userId);
    cohortUsers.set(firstW, arr);
  }

  const sortedWeeks = Array.from(cohortUsers.keys()).sort((a, b) => a - b);
  const maxObservedWeek = sortedWeeks.length > 0 ? Math.max(...Array.from(userWeeks.values()).flatMap((s) => Array.from(s))) : 0;

  const cohorts: CohortRow[] = sortedWeeks.slice(-8).map((startW) => {
    const users = cohortUsers.get(startW) ?? [];
    const weekStartDate = new Date(startW * 7 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    const periods: CohortRow['periods'] = [];

    for (let p = 0; p < maxPeriods; p++) {
      if (startW + p > maxObservedWeek) break;
      let active = 0;
      for (const u of users) {
        if (userWeeks.get(u)?.has(startW + p)) active++;
      }
      periods.push({
        periodIndex: p,
        activeUsers: active,
        subsequentActivityRate: users.length > 0 ? Number(((active / users.length) * 100).toFixed(1)) : 0,
      });
    }

    return {
      cohortLabel: `Week of ${weekStartDate}`,
      cohortSize: users.length,
      periods,
    };
  });

  return {
    metricDefinition:
      'Subsequent Activity Rate: Percentage of users first active in the cohort week who recorded at least one product event in subsequent week N.',
    granularity: 'week',
    cohorts,
  };
}

export function compareUserSegments(
  events: RawEventRecord[],
  stepNames: string[],
  conversionWindowHours = 168
) {
  const byDevice = new Map<string, RawEventRecord[]>();
  for (const ev of events) {
    const dev = ev.deviceType?.trim() || 'Unknown';
    const arr = byDevice.get(dev) ?? [];
    arr.push(ev);
    byDevice.set(dev, arr);
  }

  const segments = Array.from(byDevice.entries())
    .map(([segment, segEvents]) => {
      const funnel = calculateFunnelMetrics(segEvents, stepNames, conversionWindowHours);
      return {
        segment,
        uniqueUsers: new Set(segEvents.map((e) => e.userIdRef)).size,
        totalEvents: segEvents.length,
        enteringUsers: funnel.totalEnteringUsers,
        completedUsers: funnel.totalCompletedUsers,
        overallConversionRate: funnel.overallConversionRate,
      };
    })
    .filter((s) => s.uniqueUsers >= 5)
    .sort((a, b) => b.uniqueUsers - a.uniqueUsers);

  return segments;
}
