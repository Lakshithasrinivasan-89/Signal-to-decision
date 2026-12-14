import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Eye, FileText, Plus, ShieldCheck } from 'lucide-react';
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

export function ProblemsPage() {
  const { activeProduct, user } = useApp();
  const [problems, setProblems] = useState<any[]>([]);
  const [clusters, setClusters] = useState<any[]>([]);
  const [selectedProblem, setSelectedProblem] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    productArea: 'Onboarding',
    affectedUsersCount: 0,
    feedbackFrequency: 0,
    funnelDropOffRate: '',
    confidenceLevel: 'MEDIUM',
    clusterId: '',
  });

  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [evForm, setEvForm] = useState({
    type: 'QUALITATIVE_INTERVIEW',
    evidenceKind: 'OBSERVED',
    title: '',
    summary: '',
    metricValue: '',
    metricUnit: '',
    clusterId: '',
  });

  const loadProblems = useCallback(async () => {
    if (!activeProduct) return;
    setLoading(true);
    setError(null);
    try {
      const [probRes, clRes] = await Promise.all([
        api.get<any[]>(`/problems?productId=${activeProduct.id}`),
        api.get<{ clusters: any[] }>(`/feedback/clusters?productId=${activeProduct.id}`),
      ]);
      setProblems(probRes);
      setClusters(clRes.clusters);
      setSelectedProblem((prev: any) =>
        prev ? probRes.find((p) => p.id === prev.id) ?? probRes[0] ?? null : probRes[0] ?? null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load problems');
    } finally {
      setLoading(false);
    }
  }, [activeProduct]);

  useEffect(() => {
    loadProblems();
  }, [loadProblems]);

  const handleCreateProblem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct) return;
    try {
      await api.post('/problems', {
        productId: activeProduct.id,
        title: form.title,
        description: form.description,
        productArea: form.productArea,
        affectedUsersCount: Number(form.affectedUsersCount),
        feedbackFrequency: Number(form.feedbackFrequency),
        funnelDropOffRate: form.funnelDropOffRate ? Number(form.funnelDropOffRate) : null,
        confidenceLevel: form.confidenceLevel,
        clusterId: form.clusterId || undefined,
      });
      setCreateOpen(false);
      setNotice('Problem created as UNVALIDATED. Link supporting evidence before validation.');
      loadProblems();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create problem');
    }
  };

  const handleStatusChange = async (problemId: string, status: string) => {
    try {
      await api.patch(`/problems/${problemId}`, { status });
      setNotice(`Problem status updated to ${status}.`);
      loadProblems();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Status update failed');
    }
  };

  const handleAddEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProblem) return;
    try {
      await api.post(`/problems/${selectedProblem.id}/evidence`, {
        type: evForm.type,
        evidenceKind: evForm.evidenceKind,
        title: evForm.title,
        summary: evForm.summary,
        metricValue: evForm.metricValue ? Number(evForm.metricValue) : null,
        metricUnit: evForm.metricUnit || undefined,
        clusterId: evForm.clusterId || undefined,
      });
      setEvidenceOpen(false);
      setEvForm({
        type: 'QUALITATIVE_INTERVIEW',
        evidenceKind: 'OBSERVED',
        title: '',
        summary: '',
        metricValue: '',
        metricUnit: '',
        clusterId: '',
      });
      setNotice('Supporting evidence added to problem.');
      loadProblems();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to attach evidence');
    }
  };

  if (!activeProduct) return null;

  return (
    <div>
      <SectionHeader
        title="Problem Discovery"
        subtitle="Synthesize quantitative feedback, product telemetry, and qualitative interviews into evidence-backed problems."
        actions={
          <button
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            New Problem
          </button>
        }
      />

      {notice && <SuccessBanner message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={loadProblems} />}

      {loading ? (
        <LoadingState />
      ) : problems.length === 0 ? (
        <EmptyState
          title="No problems identified yet"
          description="Create a problem from feedback clusters and product analytics drop-offs."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Problem List */}
          <div className="space-y-3 lg:col-span-5">
            {problems.map((p) => (
              <div
                key={p.id}
                onClick={() => setSelectedProblem(p)}
                className={`card-surface cursor-pointer p-4 transition ${
                  selectedProblem?.id === p.id ? 'border-indigo-500 ring-1 ring-indigo-500' : 'hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{p.title}</h3>
                  <Badge
                    variant={
                      p.status === 'VALIDATED'
                        ? 'success'
                        : p.status === 'UNDER_REVIEW'
                          ? 'warning'
                          : 'neutral'
                    }
                  >
                    {p.status}
                  </Badge>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-slate-600">{p.description}</p>
                <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-slate-600">
                  <span>Area: <strong>{p.productArea}</strong></span>
                  <span>• {p.affectedUsersCount} affected users</span>
                  <span>• {p.feedbackFrequency} reports</span>
                  {p.funnelDropOffRate !== null && <span>• {p.funnelDropOffRate}% drop-off</span>}
                </div>
              </div>
            ))}
          </div>

          {/* Evidence Panel */}
          <div className="lg:col-span-7">
            {selectedProblem && (
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="indigo">{selectedProblem.productArea}</Badge>
                      <Badge
                        variant={
                          selectedProblem.confidenceLevel === 'HIGH'
                            ? 'success'
                            : selectedProblem.confidenceLevel === 'MEDIUM'
                              ? 'warning'
                              : 'danger'
                        }
                      >
                        Confidence: {selectedProblem.confidenceLevel}
                      </Badge>
                      <Badge
                        variant={
                          selectedProblem.status === 'VALIDATED'
                            ? 'success'
                            : selectedProblem.status === 'UNDER_REVIEW'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {selectedProblem.status}
                      </Badge>
                    </div>
                    <h2 className="mt-2 text-lg font-semibold text-slate-900">
                      {selectedProblem.title}
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">{selectedProblem.description}</p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {selectedProblem.status !== 'UNDER_REVIEW' && (
                      <button
                        onClick={() => handleStatusChange(selectedProblem.id, 'UNDER_REVIEW')}
                        className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
                      >
                        Submit for PM Review
                      </button>
                    )}
                    {user?.role === 'PRODUCT_MANAGER' && selectedProblem.status !== 'VALIDATED' && (
                      <button
                        onClick={() => handleStatusChange(selectedProblem.id, 'VALIDATED')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Mark Validated
                      </button>
                    )}
                    {user?.role === 'PRODUCT_MANAGER' && selectedProblem.status === 'VALIDATED' && (
                      <button
                        onClick={() => handleStatusChange(selectedProblem.id, 'UNVALIDATED')}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Mark Unvalidated
                      </button>
                    )}
                  </div>
                </div>

                {/* Metric Provenance */}
                <div className="mt-4 grid grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3 text-xs">
                  <div>
                    <div className="text-slate-500">Distinct Affected Users</div>
                    <div className="mt-0.5 text-base font-semibold text-slate-900">
                      {selectedProblem.affectedUsersCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Feedback Frequency</div>
                    <div className="mt-0.5 text-base font-semibold text-slate-900">
                      {selectedProblem.feedbackFrequency}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Funnel Drop-off</div>
                    <div className="mt-0.5 text-base font-semibold text-slate-900">
                      {selectedProblem.funnelDropOffRate !== null
                        ? `${selectedProblem.funnelDropOffRate}%`
                        : 'Not linked'}
                    </div>
                  </div>
                </div>

                {/* Evidence Items */}
                <div className="mt-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Problem Evidence Provenance ({selectedProblem.evidences?.length || 0})
                    </h3>
                    <button
                      onClick={() => setEvidenceOpen(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Link Evidence
                    </button>
                  </div>

                  <div className="space-y-3">
                    {(selectedProblem.evidences || []).map((ev: any) => (
                      <div key={ev.id} className="rounded-xl border border-slate-200 p-3.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Badge variant="neutral">{ev.type}</Badge>
                            <Badge variant={ev.evidenceKind === 'OBSERVED' ? 'success' : 'warning'}>
                              {ev.evidenceKind === 'OBSERVED' ? (
                                <span className="inline-flex items-center gap-1">
                                  <Eye className="h-3 w-3" /> Observed Data
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1">
                                  <FileText className="h-3 w-3" /> Inferred Conclusion
                                </span>
                              )}
                            </Badge>
                          </div>
                          {ev.metricValue !== null && (
                            <span className="font-semibold text-indigo-700">
                              {ev.metricValue} {ev.metricUnit}
                            </span>
                          )}
                        </div>
                        <div className="mt-2 font-semibold text-slate-900">{ev.title}</div>
                        <p className="mt-1 text-slate-600">{ev.summary}</p>
                        {ev.cluster?.clusterFeedback?.length > 0 && (
                          <div className="mt-2 space-y-1 rounded bg-slate-50 p-2 text-[11px] text-slate-600">
                            <div className="font-semibold text-slate-700">Supporting User Quotes:</div>
                            {ev.cluster.clusterFeedback.slice(0, 2).map((cf: any) => (
                              <div key={cf.feedback.id}>“{cf.feedback.text}”</div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* Create Problem Modal */}
      <Modal open={createOpen} title="Identify New Product Problem" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreateProblem} className="space-y-3 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Problem Title</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
            <textarea
              required
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Product Area</label>
              <input
                type="text"
                required
                value={form.productArea}
                onChange={(e) => setForm({ ...form, productArea: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Link Feedback Cluster</label>
              <select
                value={form.clusterId}
                onChange={(e) => {
                  const cl = clusters.find((c) => c.id === e.target.value);
                  setForm({
                    ...form,
                    clusterId: e.target.value,
                    feedbackFrequency: cl ? cl.size : form.feedbackFrequency,
                    affectedUsersCount: cl ? cl.size : form.affectedUsersCount,
                  });
                }}
                className="w-full rounded-lg border border-slate-300 px-2 py-2"
              >
                <option value="">-- Optional --</option>
                {clusters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.size})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Affected Users</label>
              <input
                type="number"
                min={0}
                value={form.affectedUsersCount}
                onChange={(e) => setForm({ ...form, affectedUsersCount: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Feedback Frequency</label>
              <input
                type="number"
                min={0}
                value={form.feedbackFrequency}
                onChange={(e) => setForm({ ...form, feedbackFrequency: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
          </div>
          <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white">
            Create Problem (Unvalidated)
          </button>
        </form>
      </Modal>

      {/* Link Evidence Modal */}
      <Modal open={evidenceOpen} title="Add Supporting Problem Evidence" onClose={() => setEvidenceOpen(false)}>
        <form onSubmit={handleAddEvidence} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Evidence Type</label>
              <select
                value={evForm.type}
                onChange={(e) => setEvForm({ ...evForm, type: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2 py-2"
              >
                <option value="QUANTITATIVE_FEEDBACK">Quantitative Feedback</option>
                <option value="USAGE_BEHAVIOR">Product Usage Behavior</option>
                <option value="QUALITATIVE_INTERVIEW">Qualitative Interview</option>
                <option value="EXPERIMENT_RESULT">Experiment Result</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Epistemic Kind</label>
              <select
                value={evForm.evidenceKind}
                onChange={(e) => setEvForm({ ...evForm, evidenceKind: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2 py-2"
              >
                <option value="OBSERVED">Observed Evidence</option>
                <option value="INFERRED">Inferred Conclusion</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Title</label>
            <input
              type="text"
              required
              value={evForm.title}
              onChange={(e) => setEvForm({ ...evForm, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Summary</label>
            <textarea
              required
              rows={3}
              value={evForm.summary}
              onChange={(e) => setEvForm({ ...evForm, summary: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Metric Value (optional)</label>
              <input
                type="number"
                step="any"
                value={evForm.metricValue}
                onChange={(e) => setEvForm({ ...evForm, metricValue: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Metric Unit</label>
              <input
                type="text"
                value={evForm.metricUnit}
                onChange={(e) => setEvForm({ ...evForm, metricUnit: e.target.value })}
                placeholder="e.g., % drop-off"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
          </div>
          <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white">
            Attach Evidence
          </button>
        </form>
      </Modal>
    </div>
  );
}
