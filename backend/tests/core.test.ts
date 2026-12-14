import { describe, it, expect } from 'vitest';
import {
  getCsvPreview,
  parseCsvBuffer,
  validateFeedbackRows,
} from '../src/services/csvService';
import {
  calculateCohortAnalysis,
  calculateFunnelMetrics,
} from '../src/services/analyticsService';
import {
  DEFAULT_WEIGHTS,
  normalizeFrequencyValues,
  runSensitivityComparison,
  scoreFeatures,
  validateWeights,
} from '../src/services/prioritizationService';
import {
  evaluateAbTest,
  evaluateNonRandomized,
} from '../src/services/experimentService';
import {
  cleanTextDeterministic,
  scoreSentimentDeterministic,
} from '../src/services/aiClient';

describe('CSV Validation & Duplicate Detection', () => {
  it('parses CSV preview and detects invalid rows and duplicates', () => {
    const csv = [
      'id,user_id,text,date,source,rating,product_area',
      '1,u1,"Onboarding is very confusing",2026-11-01,survey,2,Onboarding',
      '2,u1,"Onboarding is very confusing",2026-11-02,survey,2,Onboarding',
      '3,u2,"Slow board loading",bad-date,app_review,1,Performance',
      '4,u3,"Missing rating range",2026-11-03,survey,9,General',
    ].join('\n');

    const buf = Buffer.from(csv, 'utf-8');
    const preview = getCsvPreview(buf);
    expect(preview.totalRows).toBe(4);
    expect(preview.headers).toContain('text');

    const { records } = parseCsvBuffer(buf);
    const result = validateFeedbackRows(
      records,
      {
        externalId: 'id',
        userIdRef: 'user_id',
        text: 'text',
        date: 'date',
        source: 'source',
        rating: 'rating',
        productArea: 'product_area',
      },
      new Set()
    );

    expect(result.errors.length).toBe(2); // row 4 bad date, row 5 rating 9
    expect(result.duplicateCount).toBe(1); // row 3 duplicates row 2
    expect(result.validRows.filter((r) => !r.isDuplicate).length).toBe(1);
  });
});

describe('Funnel & Cohort Analytics', () => {
  it('calculates ordered funnel conversion and drop-off rates accurately', () => {
    const t0 = new Date('2026-11-01T10:00:00Z');
    const events = [
      // User 1 completes all 3 steps within window
      { userIdRef: 'u1', eventName: 'signup', timestamp: t0 },
      { userIdRef: 'u1', eventName: 'onboard', timestamp: new Date(t0.getTime() + 600_000) },
      { userIdRef: 'u1', eventName: 'activate', timestamp: new Date(t0.getTime() + 1800_000) },
      // User 2 drops after step 2
      { userIdRef: 'u2', eventName: 'signup', timestamp: t0 },
      { userIdRef: 'u2', eventName: 'onboard', timestamp: new Date(t0.getTime() + 300_000) },
      // User 3 out of order (activate before signup) -> only step 1 counted
      { userIdRef: 'u3', eventName: 'activate', timestamp: new Date(t0.getTime() - 1000) },
      { userIdRef: 'u3', eventName: 'signup', timestamp: t0 },
      // User 4 exceeds 1-hour conversion window between step 1 and 2
      { userIdRef: 'u4', eventName: 'signup', timestamp: t0 },
      { userIdRef: 'u4', eventName: 'onboard', timestamp: new Date(t0.getTime() + 3 * 3600_000) },
    ];

    const res = calculateFunnelMetrics(events, ['signup', 'onboard', 'activate'], 1);
    expect(res.totalEnteringUsers).toBe(4);
    expect(res.steps[0].usersCount).toBe(4);
    expect(res.steps[1].usersCount).toBe(2);
    expect(res.steps[1].conversionRateFromStart).toBe(50);
    expect(res.steps[1].dropOffRateFromStart).toBe(50);
    expect(res.steps[2].usersCount).toBe(1);
    expect(res.overallConversionRate).toBe(25);
    expect(res.steps[1].medianSecondsFromPrev).toBe(450);
  });

  it('computes cohort subsequent activity rate explicitly', () => {
    const w0 = new Date('2026-11-02T10:00:00Z');
    const w1 = new Date('2026-11-09T10:00:00Z');
    const events = [
      { userIdRef: 'u1', eventName: 'signup', timestamp: w0 },
      { userIdRef: 'u1', eventName: 'core', timestamp: w1 },
      { userIdRef: 'u2', eventName: 'signup', timestamp: w0 },
    ];
    const cohorts = calculateCohortAnalysis(events, 3);
    expect(cohorts.cohorts.length).toBe(1);
    expect(cohorts.cohorts[0].cohortSize).toBe(2);
    expect(cohorts.cohorts[0].periods[0].subsequentActivityRate).toBe(100);
    expect(cohorts.cohorts[0].periods[1].subsequentActivityRate).toBe(50);
  });
});

describe('Weighted Prioritization Engine & Sensitivity Analysis', () => {
  it('validates weights must equal 100%', () => {
    expect(() =>
      validateWeights({ impactWeight: 50, frequencyWeight: 30, confidenceWeight: 10, effortWeight: 5 })
    ).toThrow();
    expect(() =>
      validateWeights({ impactWeight: -10, frequencyWeight: 50, confidenceWeight: 40, effortWeight: 20 })
    ).toThrow();
    expect(() => validateWeights(DEFAULT_WEIGHTS)).not.toThrow();
  });

  it('matches known mathematical expected prioritization scores', () => {
    // Expected for Feature A (with max frequency 100 -> LOG_DISTINCT_USERS normalized = 100):
    // Impact 80*0.40 = 32.0
    // Freq 100*0.30 = 30.0
    // Conf 70*0.20 = 14.0
    // Effort (100-20)*0.10 = 8.0
    // Total = 84.0
    const features = [
      {
        id: 'f1',
        title: 'Feature A',
        problemId: 'p1',
        problemTitle: 'Problem 1',
        problemStatus: 'VALIDATED',
        impactScore: 80,
        impactSource: 'DATA_DERIVED' as const,
        frequencyRaw: 100,
        confidenceScore: 70,
        confidenceSource: 'DATA_DERIVED' as const,
        effortScore: 20,
        effortSource: 'MANUAL_ESTIMATE' as const,
        evidenceSummary: 'Observed in 100 users.',
        missingDataNotes: null,
        evidenceCount: 2,
      },
      {
        id: 'f2',
        title: 'Feature B',
        problemId: 'p2',
        problemTitle: 'Problem 2',
        problemStatus: 'UNVALIDATED',
        impactScore: 60,
        impactSource: 'MANUAL_ESTIMATE' as const,
        frequencyRaw: 10,
        confidenceScore: 40,
        confidenceSource: 'MANUAL_ESTIMATE' as const,
        effortScore: 80,
        effortSource: 'MANUAL_ESTIMATE' as const,
        evidenceSummary: 'Manual estimate.',
        missingDataNotes: null,
        evidenceCount: 0,
      },
    ];

    const scores = scoreFeatures(features, DEFAULT_WEIGHTS, 'LOG_DISTINCT_USERS');
    expect(scores[0].featureId).toBe('f1');
    expect(scores[0].frequencyNormalized).toBe(100);
    expect(scores[0].priorityScore).toBe(84);
    expect(scores[1].confidenceWarnings.length).toBeGreaterThan(0);

    const lin = normalizeFrequencyValues([100, 25], 'LINEAR_MIN_MAX');
    expect(lin).toEqual([100, 25]);
  });

  it('detects rank sensitivity when weights shift heavily toward effort', () => {
    const features = [
      {
        id: 'high-effort-high-impact',
        title: 'Big Platform Rewrite',
        problemId: 'p1',
        problemTitle: 'Latency',
        problemStatus: 'VALIDATED',
        impactScore: 95,
        impactSource: 'DATA_DERIVED' as const,
        frequencyRaw: 80,
        confidenceScore: 90,
        confidenceSource: 'DATA_DERIVED' as const,
        effortScore: 95,
        effortSource: 'MANUAL_ESTIMATE' as const,
        evidenceSummary: 'High impact, very high effort',
        missingDataNotes: null,
        evidenceCount: 2,
      },
      {
        id: 'quick-win',
        title: 'Quick UI Fix',
        problemId: 'p2',
        problemTitle: 'Copy',
        problemStatus: 'VALIDATED',
        impactScore: 60,
        impactSource: 'DATA_DERIVED' as const,
        frequencyRaw: 50,
        confidenceScore: 80,
        confidenceSource: 'DATA_DERIVED' as const,
        effortScore: 10,
        effortSource: 'MANUAL_ESTIMATE' as const,
        evidenceSummary: 'Low effort',
        missingDataNotes: null,
        evidenceCount: 1,
      },
    ];

    const sens = runSensitivityComparison(
      features,
      { impactWeight: 60, frequencyWeight: 20, confidenceWeight: 15, effortWeight: 5 },
      { impactWeight: 15, frequencyWeight: 15, confidenceWeight: 10, effortWeight: 60 },
      'LOG_DISTINCT_USERS',
      'Engineering Efficiency Extreme'
    );

    expect(sens.topRecommendationChanged).toBe(true);
    expect(sens.spearmanRho).toBeLessThan(1);
    expect(sens.comparisons[0].newRank).toBe(2);
  });
});

describe('Experiment Statistical Evaluation', () => {
  it('computes accurate two-proportion z-test statistics when assumptions hold', () => {
    const res = evaluateAbTest({
      controlSize: 620,
      controlConversions: 384,
      treatmentSize: 615,
      treatmentConversions: 468,
    });
    expect(res.assumptionsMet).toBe(true);
    expect(res.isStatisticallySignificant).toBe(true);
    expect(res.controlRate).toBeCloseTo(61.94, 1);
    expect(res.treatmentRate).toBeCloseTo(76.1, 1);
    expect(res.pValue!).toBeLessThan(0.001);
    expect(res.confidenceIntervalLow!).toBeGreaterThan(0);
  });

  it('refuses to claim statistical significance when sample assumptions fail', () => {
    const res = evaluateAbTest({
      controlSize: 12,
      controlConversions: 3,
      treatmentSize: 15,
      treatmentConversions: 12,
    });
    expect(res.assumptionsMet).toBe(false);
    expect(res.isStatisticallySignificant).toBe(false);
    expect(res.pValue).toBeNull();
  });

  it('flags non-randomized limitations explicitly', () => {
    const res = evaluateNonRandomized('BEFORE_AFTER', { beforeValue: 10, afterValue: 5 });
    expect(res.isStatisticallySignificant).toBe(false);
    expect(res.relativeLift).toBe(-50);
    expect(res.assumptionsNotes).toContain('Non-randomized');
  });
});

describe('Deterministic NLP Fallback', () => {
  it('cleans HTML/URLs and detects negative vs positive sentiment', () => {
    const cleaned = cleanTextDeterministic('<p>Check https://x.com! Very slow and confusing.</p>');
    expect(cleaned).not.toContain('https://');
    expect(scoreSentimentDeterministic(cleaned).label).toBe('NEGATIVE');
    expect(scoreSentimentDeterministic('Love this clean and intuitive layout').label).toBe('POSITIVE');
  });
});
