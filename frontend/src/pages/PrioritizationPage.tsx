import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  History,
  Plus,
  Scale,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../hooks/useAppContext';
import { api, ApiError } from '../services/api';
import {
  Badge,
  Card,
  ErrorState,
  LoadingState,
  Modal,
  SectionHeader,
  SuccessBanner,
} from '../components/ui';

export function PrioritizationPage() {
  const { activeProduct, user } = useApp();
  const [runs, setRuns] = useState<any[]>([]);
  const [selectedRun, setSelectedRun] = useState<any | null>(null);
  const [builtinScenarios, setBuiltinScenarios] = useState<any[]>([]);
  const [problems, setProblems] = useState<any[]>([]);
  const [features, setFeatures] = useState<any[]>([]);
  const [sensitivity, setSensitivity] = useState<any | null>(null);

  const [weights, setWeights] = useState({
    impactWeight: 40,
    frequencyWeight: 30,
    confidenceWeight: 20,
    effortWeight: 10,
  });
  const [normMethod, setNormMethod] = useState<'LOG_DISTINCT_USERS' | 'LINEAR_MIN_MAX' | 'PERCENTILE_RANK'>(
    'LOG_DISTINCT_USERS'
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create Feature modal
  const [featOpen, setFeatOpen] = useState(false);
  const [featForm, setFeatForm] = useState({
    title: '',
    problemId: '',
    description: '',
    targetUsers: '',
    impactScore: 75,
    impactSource: 'MANUAL_ESTIMATE',
    effortScore: 40,
    effortSource: 'MANUAL_ESTIMATE',
    confidenceScore: 65,
    confidenceSource: 'MANUAL_ESTIMATE',
    frequencyRaw: 25,
    evidenceSummary: '',
    missingDataNotes: '',
  });

  // Override modal
  const [overrideTarget, setOverrideTarget] = useState<any | null>(null);
  const [overrideForm, setOverrideForm] = useState({
    newRank: 1,
    newPriorityLabel: 'P1 - Override',
    reason: '',
    supportingEvidence: '',
  });

  const loadData = useCallback(async () => {
    if (!activeProduct) return;
    setLoading(true);
    setError(null);
    try {
      const [runRes, probRes, featRes] = await Promise.all([
        api.get<{ runs: any[]; builtinScenarios: any[] }>(`/prioritization/runs?productId=${activeProduct.id}`),
        api.get<any[]>(`/problems?productId=${activeProduct.id}`),
        api.get<any[]>(`/features?productId=${activeProduct.id}`),
      ]);
      setRuns(runRes.runs);
      setBuiltinScenarios(runRes.builtinScenarios);
      setProblems(probRes);
      setFeatures(featRes);
      const latest = runRes.runs[0] ?? null;
      setSelectedRun(latest);
      if (latest) {
        setWeights({
          impactWeight: latest.impactWeight,
          frequencyWeight: latest.frequencyWeight,
          confidenceWeight: latest.confidenceWeight,
          effortWeight: latest.effortWeight,
        });
        setNormMethod(latest.normalizationMethod);
      }
      if (probRes[0] && !featForm.problemId) {
        setFeatForm((f) => ({ ...f, problemId: probRes[0].id }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load prioritization data');
    } finally {
      setLoading(false);
    }
  }, [activeProduct]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const weightSum =
    weights.impactWeight + weights.frequencyWeight + weights.confidenceWeight + weights.effortWeight;
  const weightsValid = Math.abs(weightSum - 100) < 0.01;

  const handleRunPrioritization = async () => {
    if (!activeProduct || !weightsValid) return;
    setError(null);
    try {
      const created = await api.post<any>('/prioritization/run', {
        productId: activeProduct.id,
        ...weights,
        normalizationMethod: normMethod,
      });
      setNotice(`Executed prioritization run "${created.name}".`);
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Prioritization run failed');
    }
  };

  const handleSensitivity = async (scenarioName: string, w: typeof weights) => {
    if (!activeProduct) return;
    setError(null);
    try {
      const res = await api.post<any>('/prioritization/sensitivity', {
        productId: activeProduct.id,
        baselineRunId: selectedRun?.id,
        scenarioName,
        ...w,
        normalizationMethod: normMethod,
      });
      setSensitivity(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sensitivity analysis failed');
    }
  };

  const handleCreateFeature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct) return;
    try {
      await api.post('/features', {
        productId: activeProduct.id,
        ...featForm,
        impactScore: Number(featForm.impactScore),
        effortScore: Number(featForm.effortScore),
        confidenceScore: Number(featForm.confidenceScore),
        frequencyRaw: Number(featForm.frequencyRaw),
        missingDataNotes: featForm.missingDataNotes || null,
      });
      setFeatOpen(false);
      setNotice('Feature opportunity created. Run prioritization to score and rank it.');
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create feature');
    }
  };

  const handleOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRun || !overrideTarget) return;
    try {
      await api.post('/prioritization/overrides', {
        runId: selectedRun.id,
        featureId: overrideTarget.featureId,
        newRank: Number(overrideForm.newRank),
        newPriorityLabel: overrideForm.newPriorityLabel,
        reason: overrideForm.reason,
        supportingEvidence: overrideForm.supportingEvidence || undefined,
      });
      setOverrideTarget(null);
      setOverrideForm({ newRank: 1, newPriorityLabel: 'P1 - Override', reason: '', supportingEvidence: '' });
      setNotice('Human override recorded in audit log. Original system ranking preserved.');
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Override failed');
    }
  };

  const isPm = user?.role === 'PRODUCT_MANAGER';

  if (!activeProduct) return null;

  return (
    <div>
      <SectionHeader
        title="Feature Prioritization Engine"
        subtitle="Transparent weighted scoring, configurable frequency normalization, sensitivity analysis, and audited human overrides."
        actions={
          isPm ? (
            <button
              onClick={() => setFeatOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              New Feature Opportunity ({features.length})
            </button>
          ) : (
            <Badge variant="warning">Analyst View (Exploratory Sensitivity & Read-Only Rankings)</Badge>
          )
        }
      />

      {notice && <SuccessBanner message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={loadData} />}

      {loading ? (
        <LoadingState />
      ) : (
        <div className="space-y-6">
          {/* Weight Configuration & Formula */}
          <Card>
            <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
                <h2 className="text-base font-semibold text-slate-900">Scoring Formula & Weights</h2>
              </div>
              <Badge variant={weightsValid ? 'success' : 'danger'}>
                Weight Total: {weightSum}% {weightsValid ? '(Valid)' : '(Must equal 100%)'}
              </Badge>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {[
                { key: 'impactWeight', label: 'Impact Weight (%)' },
                { key: 'frequencyWeight', label: 'Frequency Weight (%)' },
                { key: 'confidenceWeight', label: 'Confidence Weight (%)' },
                { key: 'effortWeight', label: 'Effort Weight (%)' },
              ].map((w) => (
                <div key={w.key}>
                  <label className="mb-1 block text-xs font-medium text-slate-700">{w.label}</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={(weights as any)[w.key]}
                    onChange={(e) => setWeights({ ...weights, [w.key]: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              ))}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Frequency Normalization
                </label>
                <select
                  value={normMethod}
                  onChange={(e) => setNormMethod(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  <option value="LOG_DISTINCT_USERS">Log Distinct Users</option>
                  <option value="LINEAR_MIN_MAX">Linear Min-Max</option>
                  <option value="PERCENTILE_RANK">Percentile Rank</option>
                </select>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs">
              <div className="font-mono text-slate-700">
                <Calculator className="mr-1.5 inline h-3.5 w-3.5 text-indigo-600" />
                Score = ({weights.impactWeight}% × Impact) + ({weights.frequencyWeight}% × Freq[{normMethod}]) + ({weights.confidenceWeight}% × Confidence) + ({weights.effortWeight}% × (100 - Effort))
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => handleSensitivity('Custom What-If Weights', weights)}
                  disabled={!weightsValid}
                  className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                >
                  Test Sensitivity
                </button>
                {isPm ? (
                  <button
                    onClick={handleRunPrioritization}
                    disabled={!weightsValid}
                    className="rounded-lg bg-indigo-600 px-3.5 py-1.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    Save & Run Prioritization
                  </button>
                ) : (
                  <span className="self-center text-[11px] text-slate-500">
                    PM role required to persist official run
                  </span>
                )}
              </div>
            </div>
          </Card>

          {/* Ranked Features Table */}
          {selectedRun && (
            <Card>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Ranked Feature Opportunities — {selectedRun.name}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Run stored independently of human overrides • {selectedRun.formulaText}
                  </p>
                </div>
                <select
                  value={selectedRun.id}
                  onChange={(e) => setSelectedRun(runs.find((r) => r.id === e.target.value) ?? selectedRun)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                >
                  {runs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({new Date(r.createdAt).toLocaleDateString()})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-3">
                {selectedRun.scores.map((s: any) => {
                  const override = selectedRun.overrides?.find((o: any) => o.featureId === s.featureId);
                  return (
                    <div key={s.id} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-sm font-bold text-indigo-700">
                            #{s.rank}
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-semibold text-slate-900">{s.feature.title}</h3>
                              <Badge variant="indigo">Score: {s.priorityScore}</Badge>
                              {override && (
                                <Badge variant="warning">
                                  Human Override → Rank #{override.newRank} ({override.newPriorityLabel})
                                </Badge>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500">
                              Problem: {s.feature.problem.title} ({s.feature.problem.status})
                            </p>
                          </div>
                        </div>

                        {isPm && (
                          <button
                            onClick={() => {
                              setOverrideTarget(s);
                              setOverrideForm({ ...overrideForm, newRank: s.rank });
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Override Rank
                          </button>
                        )}
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                        <div className="rounded bg-slate-50 p-2">
                          Impact: <strong>{s.impactNormalized}</strong>{' '}
                          <span className="text-[10px] text-slate-500">
                            ({s.feature.impactSource === 'MANUAL_ESTIMATE' ? 'Manual' : 'Data'})
                          </span>
                        </div>
                        <div className="rounded bg-slate-50 p-2">
                          Frequency: <strong>{s.frequencyNormalized}</strong>{' '}
                          <span className="text-[10px] text-slate-500">({s.feature.frequencyRaw} users)</span>
                        </div>
                        <div className="rounded bg-slate-50 p-2">
                          Confidence: <strong>{s.confidenceNormalized}</strong>{' '}
                          <span className="text-[10px] text-slate-500">
                            ({s.feature.confidenceSource === 'MANUAL_ESTIMATE' ? 'Manual' : 'Data'})
                          </span>
                        </div>
                        <div className="rounded bg-slate-50 p-2">
                          Effort: <strong>{s.effortNormalized}</strong>{' '}
                          <span className="text-[10px] text-slate-500">(Inverse {100 - s.effortNormalized})</span>
                        </div>
                      </div>

                      <p className="mt-2.5 text-xs text-slate-700">{s.explanation}</p>

                      {(s.confidenceWarnings?.length > 0 || s.missingDataFlags?.length > 0) && (
                        <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-amber-800">
                          {[...(s.confidenceWarnings || []), ...(s.missingDataFlags || [])].map((flag, i) => (
                            <span key={i} className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5">
                              <AlertTriangle className="h-3 w-3" /> {flag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* Sensitivity Analysis */}
          <Card>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-indigo-600" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Sensitivity Analysis Scenarios</h2>
                  <p className="text-xs text-slate-500">
                    Test how rankings shift under alternative strategic assumptions (rankings are model-dependent, not absolute truth)
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {builtinScenarios.map((sc) => (
                  <button
                    key={sc.name}
                    onClick={() => handleSensitivity(sc.name, sc.weights)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:border-indigo-300 hover:bg-indigo-50"
                  >
                    {sc.name}
                  </button>
                ))}
              </div>
            </div>

            {sensitivity && (
              <div className="space-y-4">
                <div
                  className={`rounded-xl border p-3 text-xs ${
                    sensitivity.topRecommendationChanged
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : 'border-indigo-200 bg-indigo-50 text-indigo-900'
                  }`}
                >
                  <strong>{sensitivity.scenarioName}:</strong> {sensitivity.stabilityAssessment}
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="h-64 lg:col-span-6">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={sensitivity.comparisons}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="title" hide />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="originalScore" name="Baseline Score" fill="#94A3B8" />
                        <Bar dataKey="newScore" name={sensitivity.scenarioName} fill="#4F46E5" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="overflow-x-auto lg:col-span-6">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-2">Feature</th>
                          <th className="py-2 pr-2">Orig → New</th>
                          <th className="py-2 pr-2">Δ Score</th>
                          <th className="py-2">Stability</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {sensitivity.comparisons.map((c: any) => (
                          <tr key={c.featureId}>
                            <td className="py-2 pr-2 font-medium text-slate-900">{c.title}</td>
                            <td className="py-2 pr-2">
                              #{c.originalRank} → #{c.newRank}
                            </td>
                            <td className="py-2 pr-2">
                              {c.scoreDiff > 0 ? `+${c.scoreDiff}` : c.scoreDiff}
                            </td>
                            <td className="py-2">
                              <Badge variant={c.isSensitive ? 'warning' : 'success'}>
                                {c.isSensitive ? 'Rank-Sensitive' : 'Stable'}
                              </Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </Card>

          {/* Override Audit History */}
          {selectedRun?.overrides?.length > 0 && (
            <Card>
              <div className="mb-3 flex items-center gap-2">
                <History className="h-4 w-4 text-indigo-600" />
                <h2 className="text-base font-semibold text-slate-900">Human Override Audit History</h2>
              </div>
              <div className="space-y-2 text-xs">
                {selectedRun.overrides.map((ov: any) => (
                  <div key={ov.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {ov.feature.title}: System Rank #{ov.originalRank} ({ov.originalScore}) → Approved Rank #{ov.newRank} ({ov.newPriorityLabel})
                      </span>
                      <span className="text-slate-500">
                        {ov.user.name} • {new Date(ov.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-700">Reason: {ov.reason}</p>
                    {ov.supportingEvidence && (
                      <p className="mt-0.5 text-slate-500">Evidence: {ov.supportingEvidence}</p>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Create Feature Modal */}
      <Modal open={featOpen} title="Create Feature Opportunity" onClose={() => setFeatOpen(false)}>
        <form onSubmit={handleCreateFeature} className="space-y-3 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Feature Name</label>
            <input
              type="text"
              required
              value={featForm.title}
              onChange={(e) => setFeatForm({ ...featForm, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Linked Problem</label>
            <select
              required
              value={featForm.problemId}
              onChange={(e) => setFeatForm({ ...featForm, problemId: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            >
              {problems.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
            <textarea
              required
              rows={2}
              value={featForm.description}
              onChange={(e) => setFeatForm({ ...featForm, description: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Target Users</label>
            <input
              type="text"
              required
              value={featForm.targetUsers}
              onChange={(e) => setFeatForm({ ...featForm, targetUsers: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Impact (0-100)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={featForm.impactScore}
                onChange={(e) => setFeatForm({ ...featForm, impactScore: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Effort (0-100)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={featForm.effortScore}
                onChange={(e) => setFeatForm({ ...featForm, effortScore: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Confidence (0-100)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={featForm.confidenceScore}
                onChange={(e) => setFeatForm({ ...featForm, confidenceScore: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Distinct Affected Users</label>
              <input
                type="number"
                min={0}
                value={featForm.frequencyRaw}
                onChange={(e) => setFeatForm({ ...featForm, frequencyRaw: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Evidence Summary</label>
            <input
              type="text"
              required
              value={featForm.evidenceSummary}
              onChange={(e) => setFeatForm({ ...featForm, evidenceSummary: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white">
            Save Feature Opportunity
          </button>
        </form>
      </Modal>

      {/* Human Override Modal */}
      <Modal
        open={Boolean(overrideTarget)}
        title="Override System Prioritization Rank"
        onClose={() => setOverrideTarget(null)}
      >
        <form onSubmit={handleOverride} className="space-y-3 text-sm">
          <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
            System assigned <strong>{overrideTarget?.feature?.title}</strong> Rank #{overrideTarget?.rank} (Score:{' '}
            {overrideTarget?.priorityScore}). The original score will remain preserved in the audit record.
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-slate-700">New Approved Rank</label>
              <input
                type="number"
                min={1}
                required
                value={overrideForm.newRank}
                onChange={(e) => setOverrideForm({ ...overrideForm, newRank: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Priority Label</label>
              <input
                type="text"
                required
                value={overrideForm.newPriorityLabel}
                onChange={(e) => setOverrideForm({ ...overrideForm, newPriorityLabel: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Reason for Override (Required)</label>
            <textarea
              required
              rows={3}
              value={overrideForm.reason}
              onChange={(e) => setOverrideForm({ ...overrideForm, reason: e.target.value })}
              placeholder="Explain why strategic, contractual, or risk context requires adjusting rank..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Supporting Evidence (Optional)</label>
            <input
              type="text"
              value={overrideForm.supportingEvidence}
              onChange={(e) => setOverrideForm({ ...overrideForm, supportingEvidence: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white">
            Record Audited Override
          </button>
        </form>
      </Modal>
    </div>
  );
}
