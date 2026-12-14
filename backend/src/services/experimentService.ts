import { ExperimentType } from '@prisma/client';
import { BadRequestError } from '../utils/errors';

export interface AbTestInput {
  controlSize: number;
  controlConversions: number;
  treatmentSize: number;
  treatmentConversions: number;
}

export interface NonRandomizedInput {
  beforeValue: number;
  afterValue: number;
  qualitativeNotes?: string;
}

/**
 * Standard Normal CDF approximation (Abramowitz & Stegun 7.1.26, max error < 1.5e-7).
 */
export function normalCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * absX);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erf = 1 - (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) * Math.exp(-absX * absX);
  return 0.5 * (1 + sign * erf);
}

export function evaluateAbTest(input: AbTestInput) {
  const { controlSize, controlConversions, treatmentSize, treatmentConversions } = input;
  if (controlSize <= 0 || treatmentSize <= 0) {
    throw new BadRequestError('Control and treatment sample sizes must be greater than zero.');
  }
  if (
    controlConversions < 0 ||
    treatmentConversions < 0 ||
    controlConversions > controlSize ||
    treatmentConversions > treatmentSize
  ) {
    throw new BadRequestError('Conversions cannot be negative or exceed group sample size.');
  }

  const p1 = controlConversions / controlSize;
  const p2 = treatmentConversions / treatmentSize;
  const absoluteDiff = p2 - p1;
  const relativeLift = p1 > 0 ? ((p2 - p1) / p1) * 100 : 0;

  // Check normal approximation assumptions for two-proportion z-test
  const minSampleOk = controlSize >= 30 && treatmentSize >= 30;
  const expectedCountsOk =
    controlConversions >= 5 &&
    controlSize - controlConversions >= 5 &&
    treatmentConversions >= 5 &&
    treatmentSize - treatmentConversions >= 5;
  const assumptionsMet = minSampleOk && expectedCountsOk;

  const assumptionReasons: string[] = [];
  if (!minSampleOk) {
    assumptionReasons.push('Each variant requires at least 30 observations for normal approximation.');
  }
  if (!expectedCountsOk) {
    assumptionReasons.push(
      'Success and failure counts must each be >= 5 in both control and treatment groups.'
    );
  }

  const pooledP = (controlConversions + treatmentConversions) / (controlSize + treatmentSize);
  const sePooled = Math.sqrt(pooledP * (1 - pooledP) * (1 / controlSize + 1 / treatmentSize));
  const seDiff = Math.sqrt((p1 * (1 - p1)) / controlSize + (p2 * (1 - p2)) / treatmentSize);

  const zStatistic = sePooled > 0 ? (p2 - p1) / sePooled : 0;
  const pValue = sePooled > 0 ? 2 * (1 - normalCdf(Math.abs(zStatistic))) : 1;

  const zCrit = 1.959964; // 95% two-sided confidence interval
  const ciLow = absoluteDiff - zCrit * seDiff;
  const ciHigh = absoluteDiff + zCrit * seDiff;

  // Never report statistical significance when assumptions are not met
  const isStatisticallySignificant = assumptionsMet && pValue < 0.05;

  return {
    controlRate: Number((p1 * 100).toFixed(2)),
    treatmentRate: Number((p2 * 100).toFixed(2)),
    absoluteDiff: Number((absoluteDiff * 100).toFixed(2)), // percentage points
    relativeLift: Number(relativeLift.toFixed(2)),
    zStatistic: assumptionsMet ? Number(zStatistic.toFixed(4)) : null,
    pValue: assumptionsMet ? Number(pValue.toFixed(6)) : null,
    confidenceIntervalLow: assumptionsMet ? Number((ciLow * 100).toFixed(2)) : null,
    confidenceIntervalHigh: assumptionsMet ? Number((ciHigh * 100).toFixed(2)) : null,
    isStatisticallySignificant,
    assumptionsMet,
    assumptionsNotes: assumptionsMet
      ? 'Two-proportion z-test assumptions satisfied (n >= 30 and >= 5 successes/failures per group).'
      : `Statistical significance withheld: ${assumptionReasons.join(' ')}`,
  };
}

export function evaluateNonRandomized(
  experimentType: ExperimentType,
  input: NonRandomizedInput
) {
  const { beforeValue, afterValue, qualitativeNotes } = input;
  const absDiff = afterValue - beforeValue;
  const relLift = beforeValue !== 0 ? (absDiff / Math.abs(beforeValue)) * 100 : 0;

  return {
    beforeValue: Number(beforeValue.toFixed(2)),
    afterValue: Number(afterValue.toFixed(2)),
    absoluteDiff: Number(absDiff.toFixed(2)),
    relativeLift: Number(relLift.toFixed(2)),
    isStatisticallySignificant: false,
    assumptionsMet: false,
    assumptionsNotes:
      `Non-randomized evaluation (${experimentType}): p-value and causal significance are intentionally omitted because no randomized control group was used. ` +
      'Observed changes may reflect seasonality, user mix shifts, or concurrent releases.',
    qualitativeNotes: qualitativeNotes ?? null,
  };
}
