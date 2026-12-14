import { EstimateSource, NormalizationMethod } from '@prisma/client';
import { BadRequestError } from '../utils/errors';

export interface PrioritizationWeights {
  impactWeight: number;
  frequencyWeight: number;
  confidenceWeight: number;
  effortWeight: number;
}

export interface FeatureInputForScoring {
  id: string;
  title: string;
  problemId: string;
  problemTitle: string;
  problemStatus: string;
  impactScore: number;
  impactSource: EstimateSource;
  frequencyRaw: number;
  confidenceScore: number;
  confidenceSource: EstimateSource;
  effortScore: number;
  effortSource: EstimateSource;
  evidenceSummary: string;
  missingDataNotes: string | null;
  evidenceCount: number;
}

export interface ScoredFeatureResult {
  featureId: string;
  title: string;
  rank: number;
  impactNormalized: number;
  frequencyNormalized: number;
  confidenceNormalized: number;
  effortNormalized: number;
  priorityScore: number;
  explanation: string;
  confidenceWarnings: string[];
  missingDataFlags: string[];
  scoreBreakdown: {
    impactContribution: number;
    frequencyContribution: number;
    confidenceContribution: number;
    effortContribution: number;
    frequencyRaw: number;
    normalizationMethod: NormalizationMethod;
    sources: {
      impact: EstimateSource;
      confidence: EstimateSource;
      effort: EstimateSource;
    };
  };
}

export const DEFAULT_WEIGHTS: PrioritizationWeights = {
  impactWeight: 40,
  frequencyWeight: 30,
  confidenceWeight: 20,
  effortWeight: 10,
};

export const BUILTIN_SENSITIVITY_SCENARIOS: Array<{ name: string; description: string; weights: PrioritizationWeights }> = [
  {
    name: 'User Impact Focus',
    description: 'Maximizes severity & customer outcome improvement (55% Impact).',
    weights: { impactWeight: 55, frequencyWeight: 20, confidenceWeight: 15, effortWeight: 10 },
  },
  {
    name: 'Growth Focus',
    description: 'Prioritizes issues affecting the largest number of distinct users (50% Frequency).',
    weights: { impactWeight: 25, frequencyWeight: 50, confidenceWeight: 15, effortWeight: 10 },
  },
  {
    name: 'Engineering Efficiency Focus',
    description: 'Favors lower-effort quick wins to ship improvements rapidly (40% Effort).',
    weights: { impactWeight: 25, frequencyWeight: 20, confidenceWeight: 15, effortWeight: 40 },
  },
];

export function validateWeights(weights: PrioritizationWeights): void {
  const { impactWeight, frequencyWeight, confidenceWeight, effortWeight } = weights;
  const all = [impactWeight, frequencyWeight, confidenceWeight, effortWeight];
  if (all.some((w) => !Number.isFinite(w) || w < 0 || w > 100)) {
    throw new BadRequestError('Each prioritization weight must be a finite number between 0 and 100.');
  }
  const sum = impactWeight + frequencyWeight + confidenceWeight + effortWeight;
  if (Math.abs(sum - 100) > 0.01) {
    throw new BadRequestError(`Prioritization weights must total 100% (currently ${sum.toFixed(2)}%).`);
  }
}

export function buildFormulaText(weights: PrioritizationWeights, method: NormalizationMethod): string {
  return (
    `Priority = (${weights.impactWeight}% × Impact) + ` +
    `(${weights.frequencyWeight}% × Frequency[${method}]) + ` +
    `(${weights.confidenceWeight}% × Confidence) + ` +
    `(${weights.effortWeight}% × (100 - Effort))`
  );
}

export function normalizeFrequencyValues(
  rawValues: number[],
  method: NormalizationMethod
): number[] {
  if (rawValues.length === 0) return [];
  const maxVal = Math.max(...rawValues, 0);

  if (method === 'LOG_DISTINCT_USERS') {
    const denom = Math.log(1 + Math.max(maxVal, 10));
    return rawValues.map((v) => {
      if (v <= 0) return 0;
      return Number(Math.min(100, (Math.log(1 + v) / denom) * 100).toFixed(2));
    });
  }

  if (method === 'LINEAR_MIN_MAX') {
    if (maxVal <= 0) return rawValues.map(() => 0);
    return rawValues.map((v) => Number(Math.min(100, Math.max(0, (v / maxVal) * 100)).toFixed(2)));
  }

  // PERCENTILE_RANK
  if (rawValues.length === 1) return [rawValues[0] > 0 ? 100 : 0];
  const sorted = [...rawValues].sort((a, b) => a - b);
  return rawValues.map((v) => {
    const idx = sorted.lastIndexOf(v);
    return Number(((idx / (rawValues.length - 1)) * 100).toFixed(2));
  });
}

function clamp0100(val: number): number {
  return Number(Math.max(0, Math.min(100, val)).toFixed(2));
}

export function scoreFeatures(
  features: FeatureInputForScoring[],
  weights: PrioritizationWeights,
  normalizationMethod: NormalizationMethod = 'LOG_DISTINCT_USERS'
): ScoredFeatureResult[] {
  validateWeights(weights);
  if (features.length === 0) return [];

  const freqNorms = normalizeFrequencyValues(
    features.map((f) => f.frequencyRaw),
    normalizationMethod
  );

  const rawResults = features.map((f, idx) => {
    const impact = clamp0100(f.impactScore);
    const freq = clamp0100(freqNorms[idx]);
    const conf = clamp0100(f.confidenceScore);
    const effort = clamp0100(f.effortScore);

    const impactContribution = Number(((impact * weights.impactWeight) / 100).toFixed(2));
    const frequencyContribution = Number(((freq * weights.frequencyWeight) / 100).toFixed(2));
    const confidenceContribution = Number(((conf * weights.confidenceWeight) / 100).toFixed(2));
    const effortContribution = Number((((100 - effort) * weights.effortWeight) / 100).toFixed(2));

    const priorityScore = Number(
      (impactContribution + frequencyContribution + confidenceContribution + effortContribution).toFixed(2)
    );

    const confidenceWarnings: string[] = [];
    const missingDataFlags: string[] = [];

    if (f.confidenceScore < 50) {
      confidenceWarnings.push(`Low evidence confidence (${conf}/100).`);
    }
    if (f.problemStatus === 'UNVALIDATED') {
      confidenceWarnings.push('Linked problem is currently marked UNVALIDATED.');
    }
    if (f.evidenceCount === 0) {
      confidenceWarnings.push('No formal problem evidence items linked yet.');
    }

    if (f.impactSource === 'MANUAL_ESTIMATE') missingDataFlags.push('Impact uses a manual estimate.');
    if (f.confidenceSource === 'MANUAL_ESTIMATE') missingDataFlags.push('Confidence uses a manual estimate.');
    if (f.effortSource === 'MANUAL_ESTIMATE') missingDataFlags.push('Effort uses a manual engineering estimate.');
    if (f.frequencyRaw === 0) missingDataFlags.push('Observed user frequency is 0 (no linked occurrences).');
    if (f.missingDataNotes) missingDataFlags.push(f.missingDataNotes);

    const explanation =
      `Scored ${priorityScore}/100 for problem "${f.problemTitle}". ` +
      `Contributions: Impact ${impact}×${weights.impactWeight}%=${impactContribution}, ` +
      `Frequency ${freq}×${weights.frequencyWeight}%=${frequencyContribution} (from ${f.frequencyRaw} distinct affected users via ${normalizationMethod}), ` +
      `Confidence ${conf}×${weights.confidenceWeight}%=${confidenceContribution}, ` +
      `Inverse Effort (100-${effort})×${weights.effortWeight}%=${effortContribution}. ` +
      `Evidence: ${f.evidenceSummary}`;

    return {
      featureId: f.id,
      title: f.title,
      rank: 0,
      impactNormalized: impact,
      frequencyNormalized: freq,
      confidenceNormalized: conf,
      effortNormalized: effort,
      priorityScore,
      explanation,
      confidenceWarnings,
      missingDataFlags,
      scoreBreakdown: {
        impactContribution,
        frequencyContribution,
        confidenceContribution,
        effortContribution,
        frequencyRaw: f.frequencyRaw,
        normalizationMethod,
        sources: {
          impact: f.impactSource,
          confidence: f.confidenceSource,
          effort: f.effortSource,
        },
      },
    };
  });

  rawResults.sort((a, b) => b.priorityScore - a.priorityScore || a.title.localeCompare(b.title));
  rawResults.forEach((item, index) => {
    item.rank = index + 1;
  });

  return rawResults;
}

export function runSensitivityComparison(
  features: FeatureInputForScoring[],
  baselineWeights: PrioritizationWeights,
  scenarioWeights: PrioritizationWeights,
  normalizationMethod: NormalizationMethod,
  scenarioName: string
) {
  const baseline = scoreFeatures(features, baselineWeights, normalizationMethod);
  const scenario = scoreFeatures(features, scenarioWeights, normalizationMethod);

  const scenarioById = new Map(scenario.map((s) => [s.featureId, s]));
  const comparisons = baseline.map((baseItem) => {
    const scenItem = scenarioById.get(baseItem.featureId)!;
    const rankMovement = baseItem.rank - scenItem.rank; // + means moved higher in rank
    const scoreDiff = Number((scenItem.priorityScore - baseItem.priorityScore).toFixed(2));
    const isSensitive = Math.abs(rankMovement) >= 2 || Math.abs(scoreDiff) >= 6;
    return {
      featureId: baseItem.featureId,
      title: baseItem.title,
      originalRank: baseItem.rank,
      newRank: scenItem.rank,
      rankMovement,
      originalScore: baseItem.priorityScore,
      newScore: scenItem.priorityScore,
      scoreDiff,
      isSensitive,
    };
  });

  // Compute Spearman rank correlation rho = 1 - (6 * sum(d^2)) / (n * (n^2 - 1))
  const n = comparisons.length;
  let spearmanRho = 1;
  if (n > 1) {
    const sumD2 = comparisons.reduce((acc, c) => acc + Math.pow(c.originalRank - c.newRank, 2), 0);
    spearmanRho = Number((1 - (6 * sumD2) / (n * (n * n - 1))).toFixed(4));
  }

  const topChanged = comparisons[0] && comparisons[0].newRank !== 1;
  const sensitiveCount = comparisons.filter((c) => c.isSensitive).length;
  const stabilityAssessment = topChanged
    ? `High sensitivity: Under "${scenarioName}", the #1 recommendation changes (Spearman ρ = ${spearmanRho}). Treat the top ranking as assumption-dependent rather than definitive.`
    : sensitiveCount > 0
      ? `Moderate sensitivity: ${sensitiveCount} feature(s) shifted noticeably (Spearman ρ = ${spearmanRho}), though the #1 candidate remained stable.`
      : `Low sensitivity: Rankings are robust under "${scenarioName}" (Spearman ρ = ${spearmanRho}).`;

  return {
    scenarioName,
    baselineWeights,
    scenarioWeights,
    normalizationMethod,
    spearmanRho,
    topRecommendationChanged: Boolean(topChanged),
    stabilityAssessment,
    comparisons,
  };
}
