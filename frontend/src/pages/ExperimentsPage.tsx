import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, FlaskConical, Plus } from 'lucide-react';
import { useApp } from '../hooks/useAppContext';
import { api, ApiError } from '../services/api';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  SectionHeader,
  SuccessBanner,
} from '../components/ui';

export function ExperimentsPage() {
  const { activeProduct, user } = useApp();
  const [experiments, setExperiments] = useState<any[]>([]);
  const [decisions, setDecisions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    decisionId: '',
    hypothesis: '',
    targetMetric: '',
    baselineMetric: 0,
    expectedImprovement: 10,
    experimentType: 'AB_TEST',
    startDate: new Date().toISOString().slice(0, 10),
  });

  const [evalTarget, setEvalTarget] = useState<any | null>(null);
  const [evalForm, setEvalForm] = useState({
    controlSize: 500,
    controlConversions: 250,
    treatmentSize: 500,
    treatmentConversions: 310,
    beforeValue: 5.0,
    afterValue: 2.5,
    qualitativeNotes: '',
    outcomeAchieved: true,
    conclusion: '',
    limitations: '',
  });

  const loadData = useCallback(async () => {
    if (!activeProduct) return;
    setLoading(true);
    setError(null);
    try {
      const [expRes, decRes] = await Promise.all([
        api.get<any[]>(`/experiments?productId=${activeProduct.id}`),
        api.get<any[]>(`/decisions?productId=${activeProduct.id}`),
      ]);
      setExperiments(expRes);
      setDecisions(decRes);
      if (decRes[0] && !form.decisionId) {
        setForm((f) => ({ ...f, decisionId: decRes[0].id }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load experiments');
    } finally {
      setLoading(false);
    }
  }, [activeProduct]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct) return;
    try {
      await api.post('/experiments', {
        productId: activeProduct.id,
        ...form,
        baselineMetric: Number(form.baselineMetric),
        expectedImprovement: Number(form.expectedImprovement),
      });
      setCreateOpen(false);
      setNotice('Experiment created and linked to product decision.');
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create experiment');
    }
  };

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evalTarget) return;
    try {
      const payload =
        evalTarget.experimentType === 'AB_TEST'
          ? {
              controlSize: Number(evalForm.controlSize),
              controlConversions: Number(evalForm.controlConversions),
              treatmentSize: Number(evalForm.treatmentSize),
              treatmentConversions: Number(evalForm.treatmentConversions),
              outcomeAchieved: evalForm.outcomeAchieved,
              conclusion: evalForm.conclusion,
              limitations: evalForm.limitations || undefined,
            }
          : {
              beforeValue: Number(evalForm.beforeValue),
              afterValue: Number(evalForm.afterValue),
              qualitativeNotes: evalForm.qualitativeNotes || undefined,
              outcomeAchieved: evalForm.outcomeAchieved,
              conclusion: evalForm.conclusion,
              limitations: evalForm.limitations || undefined,
            };

      await api.post(`/experiments/${evalTarget.id}/evaluate`, payload);
      setEvalTarget(null);
      setNotice('Experiment evaluated and statistical results recorded.');
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Evaluation failed');
    }
  };

  const isPm = user?.role === 'PRODUCT_MANAGER';

  if (!activeProduct) return null;

  return (
    <div>
      <SectionHeader
        title="Experiments & Outcome Evaluation"
        subtitle="Validate shipped decisions via two-proportion z-test A/B evaluations or explicitly bounded non-randomized comparisons."
        actions={
          isPm ? (
            <button
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              New Experiment
            </button>
          ) : (
            <Badge variant="neutral">Analyst View (Read-Only Outcome Evaluation)</Badge>
          )
        }
      />

      {notice && <SuccessBanner message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={loadData} />}

      {loading ? (
        <LoadingState />
      ) : experiments.length === 0 ? (
        <EmptyState title="No experiments yet" description="Create an experiment linked to an approved decision." />
      ) : (
        <div className="space-y-4">
          {experiments.map((exp) => {
            const latest = exp.results?.[0];
            return (
              <Card key={exp.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <FlaskConical className="h-4 w-4 text-indigo-600" />
                      <h3 className="text-base font-semibold text-slate-900">{exp.name}</h3>
                      <Badge variant="indigo">{exp.experimentType}</Badge>
                      <Badge
                        variant={
                          exp.status === 'EVALUATED'
                            ? 'success'
                            : exp.status === 'INCONCLUSIVE'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {exp.status}
                      </Badge>
                      {exp.outcomeAchieved !== null && (
                        <Badge variant={exp.outcomeAchieved ? 'success' : 'danger'}>
                          {exp.outcomeAchieved ? 'Outcome Achieved' : 'Outcome Not Achieved'}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Linked Decision: <strong>{exp.decision?.title}</strong> • Metric: {exp.targetMetric} (Baseline:{' '}
                      {exp.baselineMetric})
                    </p>
                  </div>

                  {isPm && (
                    <button
                      onClick={() => setEvalTarget(exp)}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                    >
                      {latest ? 'Re-evaluate Results' : 'Evaluate Results'}
                    </button>
                  )}
                </div>

                <p className="mt-3 text-sm text-slate-700">
                  <strong>Hypothesis:</strong> {exp.hypothesis}
                </p>

                {latest && exp.experimentType === 'AB_TEST' && (
                  <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-3 lg:grid-cols-6">
                    <div>
                      <div className="text-slate-500">Control Rate</div>
                      <div className="mt-0.5 text-sm font-semibold text-slate-900">
                        {latest.controlRate}% ({latest.controlConversions}/{latest.controlSize})
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Treatment Rate</div>
                      <div className="mt-0.5 text-sm font-semibold text-slate-900">
                        {latest.treatmentRate}% ({latest.treatmentConversions}/{latest.treatmentSize})
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Absolute Diff</div>
                      <div className="mt-0.5 text-sm font-semibold text-indigo-700">
                        {latest.absoluteDiff > 0 ? `+${latest.absoluteDiff}` : latest.absoluteDiff} pp
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Relative Lift</div>
                      <div className="mt-0.5 text-sm font-semibold text-indigo-700">
                        {latest.relativeLift > 0 ? `+${latest.relativeLift}%` : `${latest.relativeLift}%`}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">95% CI (pp)</div>
                      <div className="mt-0.5 text-sm font-semibold text-slate-900">
                        {latest.assumptionsMet
                          ? `[${latest.confidenceIntervalLow}, ${latest.confidenceIntervalHigh}]`
                          : 'Withheld'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Two-Prop z-Test</div>
                      <div className="mt-0.5 text-sm font-semibold text-slate-900">
                        {latest.assumptionsMet ? (
                          <span className={latest.isStatisticallySignificant ? 'text-emerald-700' : 'text-amber-700'}>
                            p = {latest.pValue} ({latest.isStatisticallySignificant ? 'Significant' : 'Not Sig.'})
                          </span>
                        ) : (
                          <span className="text-rose-700">Assumptions Unmet</span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {latest && exp.experimentType !== 'AB_TEST' && (
                  <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-4">
                    <div>
                      <div className="text-slate-500">Before Value</div>
                      <div className="mt-0.5 text-sm font-semibold">{latest.beforeValue}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">After Value</div>
                      <div className="mt-0.5 text-sm font-semibold">{latest.afterValue}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Absolute / Relative Change</div>
                      <div className="mt-0.5 text-sm font-semibold text-indigo-700">
                        {latest.absoluteDiff} ({latest.relativeLift}%)
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Statistical Claim</div>
                      <div className="mt-0.5 font-medium text-amber-800">Non-randomized (no p-value)</div>
                    </div>
                  </div>
                )}

                {exp.conclusion && (
                  <div className="mt-3 text-xs text-slate-700">
                    <CheckCircle2 className="mr-1 inline h-3.5 w-3.5 text-emerald-600" />
                    <strong>Conclusion:</strong> {exp.conclusion}
                  </div>
                )}

                {(latest?.assumptionsNotes || exp.limitations) && (
                  <div className="mt-2 rounded-lg bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900">
                    <AlertCircle className="mr-1 inline h-3.5 w-3.5 text-amber-600" />
                    {latest?.assumptionsNotes} {exp.limitations ? ` • Limitations: ${exp.limitations}` : ''}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Experiment Modal */}
      <Modal open={createOpen} title="Create Experiment" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Experiment Name</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Linked Product Decision</label>
              <select
                value={form.decisionId}
                onChange={(e) => setForm({ ...form, decisionId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2 py-2"
              >
                {decisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Evaluation Type</label>
              <select
                value={form.experimentType}
                onChange={(e) => setForm({ ...form, experimentType: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2 py-2"
              >
                <option value="AB_TEST">A/B Test (Two-Proportion Z-Test)</option>
                <option value="BEFORE_AFTER">Before & After Comparison</option>
                <option value="METRIC_TREND">Metric Trend Comparison</option>
                <option value="QUALITATIVE_VALIDATION">Qualitative Validation</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Hypothesis</label>
            <textarea
              required
              rows={2}
              value={form.hypothesis}
              onChange={(e) => setForm({ ...form, hypothesis: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Target Metric</label>
              <input
                type="text"
                required
                value={form.targetMetric}
                onChange={(e) => setForm({ ...form, targetMetric: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Baseline</label>
              <input
                type="number"
                step="any"
                value={form.baselineMetric}
                onChange={(e) => setForm({ ...form, baselineMetric: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Expected Lift (%)</label>
              <input
                type="number"
                step="any"
                value={form.expectedImprovement}
                onChange={(e) => setForm({ ...form, expectedImprovement: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
              />
            </div>
          </div>
          <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white">
            Launch Experiment
          </button>
        </form>
      </Modal>

      {/* Evaluate Experiment Modal */}
      <Modal
        open={Boolean(evalTarget)}
        title={`Evaluate Experiment: ${evalTarget?.name}`}
        onClose={() => setEvalTarget(null)}
      >
        <form onSubmit={handleEvaluate} className="space-y-3 text-sm">
          {evalTarget?.experimentType === 'AB_TEST' ? (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-slate-700">Control Sample Size</label>
                <input
                  type="number"
                  min={1}
                  value={evalForm.controlSize}
                  onChange={(e) => setEvalForm({ ...evalForm, controlSize: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Control Conversions</label>
                <input
                  type="number"
                  min={0}
                  value={evalForm.controlConversions}
                  onChange={(e) => setEvalForm({ ...evalForm, controlConversions: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Treatment Sample Size</label>
                <input
                  type="number"
                  min={1}
                  value={evalForm.treatmentSize}
                  onChange={(e) => setEvalForm({ ...evalForm, treatmentSize: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Treatment Conversions</label>
                <input
                  type="number"
                  min={0}
                  value={evalForm.treatmentConversions}
                  onChange={(e) => setEvalForm({ ...evalForm, treatmentConversions: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-slate-700">Before Value</label>
                <input
                  type="number"
                  step="any"
                  value={evalForm.beforeValue}
                  onChange={(e) => setEvalForm({ ...evalForm, beforeValue: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">After Value</label>
                <input
                  type="number"
                  step="any"
                  value={evalForm.afterValue}
                  onChange={(e) => setEvalForm({ ...evalForm, afterValue: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={evalForm.outcomeAchieved}
              onChange={(e) => setEvalForm({ ...evalForm, outcomeAchieved: e.target.checked })}
            />
            Expected product outcome was achieved
          </label>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Conclusion</label>
            <textarea
              required
              rows={2}
              value={evalForm.conclusion}
              onChange={(e) => setEvalForm({ ...evalForm, conclusion: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Limitations (Optional)</label>
            <input
              type="text"
              value={evalForm.limitations}
              onChange={(e) => setEvalForm({ ...evalForm, limitations: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white">
            Compute Statistics & Save Evaluation
          </button>
        </form>
      </Modal>
    </div>
  );
}
