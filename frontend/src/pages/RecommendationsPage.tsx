import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useApp } from '../hooks/useAppContext';
import { api, ApiError } from '../services/api';
import {
  AiBadge,
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  SectionHeader,
  SuccessBanner,
} from '../components/ui';

export function RecommendationsPage() {
  const { activeProduct, user } = useApp();
  const [recs, setRecs] = useState<any[]>([]);
  const [problems, setProblems] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isPm = user?.role === 'PRODUCT_MANAGER';

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    problemId: '',
    title: '',
    summary: '',
    recommendedAction: '',
    impactScore: 75,
    effortScore: 35,
    confidenceScore: 75,
    businessImpact: 'HIGH',
    urgency: 'THIS_QUARTER',
    submitImmediately: true,
  });

  const [reviewTarget, setReviewTarget] = useState<any | null>(null);
  const [reviewForm, setReviewForm] = useState({
    action: 'APPROVE' as 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES',
    reviewNotes: '',
    applyOverride: false,
    managerPriorityOverride: 1,
    overrideJustification: '',
    roadmapQuarter: 'Q1 2027',
    resourceAllocation: 'Core Product Squad',
  });

  const loadData = useCallback(async () => {
    if (!activeProduct) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ productId: activeProduct.id });
      if (statusFilter) params.set('status', statusFilter);
      const [recRes, probRes] = await Promise.all([
        api.get<any[]>(`/recommendations?${params}`),
        api.get<any[]>(`/problems?productId=${activeProduct.id}`),
      ]);
      setRecs(recRes);
      setProblems(probRes);
      if (probRes[0] && !form.problemId) {
        setForm((f) => ({ ...f, problemId: probRes[0].id }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load recommendations');
    } finally {
      setLoading(false);
    }
  }, [activeProduct, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct) return;
    try {
      const created = await api.post<any>('/recommendations', {
        productId: activeProduct.id,
        ...form,
        impactScore: Number(form.impactScore),
        effortScore: Number(form.effortScore),
        confidenceScore: Number(form.confidenceScore),
      });
      setCreateOpen(false);
      setNotice(`Created recommendation "${created.title}" with AI Score ${created.aiPriorityScore}/100.`);
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create recommendation');
    }
  };

  const handleSubmitForReview = async (id: string) => {
    await api.post(`/recommendations/${id}/submit`);
    setNotice('Submitted recommendation for Product Manager review.');
    loadData();
  };

  const handleReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setError(null);
    try {
      const payload: any = {
        action: reviewForm.action,
        reviewNotes: reviewForm.reviewNotes || undefined,
      };
      if (reviewForm.action === 'APPROVE') {
        payload.roadmapQuarter = reviewForm.roadmapQuarter;
        payload.resourceAllocation = reviewForm.resourceAllocation;
        if (reviewForm.applyOverride) {
          payload.managerPriorityOverride = Number(reviewForm.managerPriorityOverride);
          payload.overrideJustification = reviewForm.overrideJustification;
        }
      }
      const res = await api.post<any>(`/recommendations/${reviewTarget.id}/review`, payload);
      setReviewTarget(null);
      setNotice(`Updated "${res.title}" to ${res.status}.`);
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Review action failed');
    }
  };

  if (!activeProduct) return null;

  return (
    <div>
      <SectionHeader
        title={isPm ? 'Manager Recommendation Review Queue' : 'Analyst Recommendations & AI Evaluation'}
        subtitle={
          isPm
            ? 'Review analyst submissions, inspect supporting evidence, approve into roadmap, or request deeper analysis.'
            : 'Evaluate discovered problems with AI prioritization and submit evidence-backed recommendations for managerial approval.'
        }
        actions={
          <button
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            New AI-Scored Recommendation
          </button>
        }
      />

      {notice && <SuccessBanner message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* Workflow Ribbon */}
      <Card className="mb-6 bg-slate-50/70 p-3.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
          <ClipboardList className="h-4 w-4 text-indigo-600" />
          <span className="font-semibold">Shared Workflow:</span>
          <span>1. Problem Identified</span> → <span>2. AI Scored (Freq/Impact/Effort/Conf)</span> →{' '}
          <span>3. Analyst Submits</span> → <span>4. Manager Approves / Rejects / Requests Changes</span> →{' '}
          <span>5. Roadmap & Outcomes Tracked</span>
        </div>
      </Card>

      <div className="mb-4 flex gap-2">
        {['', 'DRAFT', 'SUBMITTED', 'CHANGES_REQUESTED', 'IN_ROADMAP', 'APPROVED', 'REJECTED'].map((st) => (
          <button
            key={st || 'ALL'}
            onClick={() => setStatusFilter(st)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
              statusFilter === st
                ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {st || 'All Statuses'}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState />
      ) : recs.length === 0 ? (
        <EmptyState title="No recommendations found" description="Create an AI-evaluated recommendation from a problem." />
      ) : (
        <div className="space-y-4">
          {recs.map((rec) => (
            <Card key={rec.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-slate-900">{rec.title}</h3>
                    <Badge
                      variant={
                        rec.status === 'IN_ROADMAP' || rec.status === 'APPROVED'
                          ? 'success'
                          : rec.status === 'SUBMITTED'
                            ? 'indigo'
                            : rec.status === 'CHANGES_REQUESTED'
                              ? 'warning'
                              : rec.status === 'REJECTED'
                                ? 'danger'
                                : 'neutral'
                      }
                    >
                      {rec.status}
                    </Badge>
                    <AiBadge label={`AI Score: ${rec.aiPriorityScore}/100`} />
                    <Badge variant={rec.businessImpact === 'CRITICAL' ? 'danger' : 'neutral'}>
                      {rec.businessImpact} Impact
                    </Badge>
                    <Badge variant="neutral">{rec.urgency}</Badge>
                    {rec.managerPriorityOverride && (
                      <Badge variant="warning">
                        <ShieldAlert className="h-3 w-3" /> Manager Override #{rec.managerPriorityOverride}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Author: {rec.submittedBy?.name} • Problem: <strong>{rec.problem?.title}</strong> • Area:{' '}
                    {rec.problem?.productArea}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {!isPm && ['DRAFT', 'CHANGES_REQUESTED'].includes(rec.status) && (
                    <button
                      onClick={() => handleSubmitForReview(rec.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                    >
                      <Send className="h-3.5 w-3.5" /> Submit for Review
                    </button>
                  )}
                  {isPm && ['SUBMITTED', 'CHANGES_REQUESTED', 'DRAFT'].includes(rec.status) && (
                    <button
                      onClick={() => {
                        setReviewTarget(rec);
                        setReviewForm({ ...reviewForm, action: 'APPROVE', reviewNotes: '' });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Review Decision
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div className="rounded bg-slate-50 p-2">Frequency: <strong>{rec.frequencyScore}</strong></div>
                <div className="rounded bg-slate-50 p-2">Impact: <strong>{rec.impactScore}</strong></div>
                <div className="rounded bg-slate-50 p-2">Effort: <strong>{rec.effortScore}</strong></div>
                <div className="rounded bg-slate-50 p-2">Confidence: <strong>{rec.confidenceScore}</strong></div>
              </div>

              <p className="mt-3 text-sm text-slate-700">{rec.summary}</p>
              <p className="mt-1 text-xs text-slate-600">
                <strong>Recommended Action:</strong> {rec.recommendedAction}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                <strong>AI Explanation:</strong> {rec.aiExplanation}
              </p>

              {(rec.roadmapQuarter || rec.resourceAllocation) && (
                <div className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                  <strong>Roadmap Allocation:</strong> {rec.roadmapQuarter} • {rec.resourceAllocation} • Outcome:{' '}
                  <strong>{rec.outcomeStatus}</strong>
                </div>
              )}

              {rec.reviewNotes && (
                <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <strong>Review Note ({rec.reviewedBy?.name || 'Manager'}):</strong> {rec.reviewNotes}
                  {rec.overrideJustification && ` • Override Justification: ${rec.overrideJustification}`}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* Create Recommendation Modal */}
      <Modal open={createOpen} title="Create AI-Scored Recommendation" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Linked Problem</label>
            <select
              value={form.problemId}
              onChange={(e) => setForm({ ...form, problemId: e.target.value })}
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
            <label className="mb-1 block text-xs font-medium text-slate-700">Recommendation Title</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Summary</label>
            <textarea
              required
              rows={2}
              value={form.summary}
              onChange={(e) => setForm({ ...form, summary: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Recommended Action</label>
            <input
              type="text"
              required
              value={form.recommendedAction}
              onChange={(e) => setForm({ ...form, recommendedAction: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Impact</label>
              <input
                type="number"
                min={0}
                max={100}
                value={form.impactScore}
                onChange={(e) => setForm({ ...form, impactScore: Number(e.target.value) })}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Effort</label>
              <input
                type="number"
                min={0}
                max={100}
                value={form.effortScore}
                onChange={(e) => setForm({ ...form, effortScore: Number(e.target.value) })}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Confidence</label>
              <input
                type="number"
                min={0}
                max={100}
                value={form.confidenceScore}
                onChange={(e) => setForm({ ...form, confidenceScore: Number(e.target.value) })}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={form.submitImmediately}
              onChange={(e) => setForm({ ...form, submitImmediately: e.target.checked })}
            />
            Submit immediately for Manager Review
          </label>
          <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white">
            <Sparkles className="mr-1 inline h-4 w-4" /> Evaluate & Save
          </button>
        </form>
      </Modal>

      {/* Manager Review Modal */}
      <Modal
        open={Boolean(reviewTarget)}
        title={`Review Recommendation: ${reviewTarget?.title}`}
        onClose={() => setReviewTarget(null)}
      >
        <form onSubmit={handleReview} className="space-y-4 text-sm">
          <div className="flex gap-2 text-xs">
            {(['APPROVE', 'REQUEST_CHANGES', 'REJECT'] as const).map((act) => (
              <button
                key={act}
                type="button"
                onClick={() => setReviewForm({ ...reviewForm, action: act })}
                className={`flex-1 rounded-lg border py-2 font-medium ${
                  reviewForm.action === act
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                {act.replace('_', ' ')}
              </button>
            ))}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Review Notes</label>
            <textarea
              required={reviewForm.action !== 'APPROVE'}
              rows={3}
              value={reviewForm.reviewNotes}
              onChange={(e) => setReviewForm({ ...reviewForm, reviewNotes: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          {reviewForm.action === 'APPROVE' && (
            <>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Roadmap Quarter</label>
                  <input
                    type="text"
                    value={reviewForm.roadmapQuarter}
                    onChange={(e) => setReviewForm({ ...reviewForm, roadmapQuarter: e.target.value })}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Resource Allocation</label>
                  <input
                    type="text"
                    value={reviewForm.resourceAllocation}
                    onChange={(e) => setReviewForm({ ...reviewForm, resourceAllocation: e.target.value })}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={reviewForm.applyOverride}
                  onChange={(e) => setReviewForm({ ...reviewForm, applyOverride: e.target.checked })}
                />
                Apply Manual Priority Override (mandatory justification)
              </label>
              {reviewForm.applyOverride && (
                <div className="space-y-2 text-xs">
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={reviewForm.managerPriorityOverride}
                    onChange={(e) =>
                      setReviewForm({ ...reviewForm, managerPriorityOverride: Number(e.target.value) })
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                  />
                  <textarea
                    required
                    rows={2}
                    placeholder="Mandatory override justification..."
                    value={reviewForm.overrideJustification}
                    onChange={(e) => setReviewForm({ ...reviewForm, overrideJustification: e.target.value })}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
              )}
            </>
          )}
          <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white">
            Submit Managerial Decision
          </button>
        </form>
      </Modal>
    </div>
  );
}
