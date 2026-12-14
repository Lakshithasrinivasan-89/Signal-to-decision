import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BookOpenCheck, CheckCircle2, Plus, Search } from 'lucide-react';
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

export function DecisionsPage() {
  const { activeProduct, user } = useApp();
  const [decisions, setDecisions] = useState<any[]>([]);
  const [problems, setProblems] = useState<any[]>([]);
  const [features, setFeatures] = useState<any[]>([]);
  const [runs, setRuns] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    problemId: '',
    featureId: '',
    prioritizationRunId: '',
    problemStatement: '',
    rationale: '',
    expectedOutcome: '',
    status: 'APPROVED',
    altTitle: '',
    altReason: '',
  });

  const loadDecisions = useCallback(async () => {
    if (!activeProduct) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ productId: activeProduct.id });
      if (statusFilter) params.set('status', statusFilter);
      if (search) params.set('search', search);

      const [decRes, probRes, featRes, runRes] = await Promise.all([
        api.get<any[]>(`/decisions?${params}`),
        api.get<any[]>(`/problems?productId=${activeProduct.id}`),
        api.get<any[]>(`/features?productId=${activeProduct.id}`),
        api.get<{ runs: any[] }>(`/prioritization/runs?productId=${activeProduct.id}`),
      ]);
      setDecisions(decRes);
      setProblems(probRes);
      setFeatures(featRes);
      setRuns(runRes.runs);
      if (probRes[0] && !form.problemId) {
        setForm((f) => ({
          ...f,
          problemId: probRes[0].id,
          featureId: featRes[0]?.id || '',
          prioritizationRunId: runRes.runs[0]?.id || '',
        }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load decisions');
    } finally {
      setLoading(false);
    }
  }, [activeProduct, statusFilter, search]);

  useEffect(() => {
    loadDecisions();
  }, [loadDecisions]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct) return;
    try {
      await api.post('/decisions', {
        productId: activeProduct.id,
        problemId: form.problemId,
        featureId: form.featureId,
        prioritizationRunId: form.prioritizationRunId || undefined,
        title: form.title,
        problemStatement: form.problemStatement,
        rationale: form.rationale,
        expectedOutcome: form.expectedOutcome,
        status: form.status,
        supportingEvidence: { recordedVia: 'Decision Log UI' },
        alternatives:
          form.altTitle && form.altReason
            ? [{ title: form.altTitle, reasonRejected: form.altReason }]
            : [],
      });
      setCreateOpen(false);
      setNotice('Product decision logged and linked to problem and feature.');
      loadDecisions();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create decision');
    }
  };

  if (!activeProduct) return null;

  return (
    <div>
      <SectionHeader
        title="Product Decision Log"
        subtitle="Traceable record of what was chosen, why alternatives were rejected, and what evidence supported the call."
        actions={
          user?.role === 'PRODUCT_MANAGER' ? (
            <button
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              New Decision
            </button>
          ) : (
            <Badge variant="neutral">Analyst View (Read-Only Decision Reference)</Badge>
          )
        }
      />

      {notice && <SuccessBanner message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={loadDecisions} />}

      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search decisions, rationale, or problem statements..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Statuses</option>
          {['DRAFT', 'UNDER_REVIEW', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : decisions.length === 0 ? (
        <EmptyState title="No decisions match" description="Create a product decision linked to a prioritized feature." />
      ) : (
        <div className="space-y-4 border-l-2 border-slate-200 pl-5">
          {decisions.map((dec) => (
            <Card key={dec.id} className="relative">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/decisions/${dec.id}`}
                      className="text-base font-semibold text-slate-900 hover:text-indigo-700"
                    >
                      {dec.title}
                    </Link>
                    <Badge
                      variant={
                        dec.status === 'COMPLETED'
                          ? 'success'
                          : dec.status === 'APPROVED' || dec.status === 'IN_PROGRESS'
                            ? 'indigo'
                            : dec.status === 'REJECTED'
                              ? 'danger'
                              : 'neutral'
                      }
                    >
                      {dec.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Owner: {dec.owner.name} • Decided {new Date(dec.decidedAt).toLocaleDateString()} • Feature:{' '}
                    <strong>{dec.feature.title}</strong>
                  </p>
                </div>
                <Link
                  to={`/decisions/${dec.id}`}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  View Full Reasoning →
                </Link>
              </div>
              <p className="mt-3 text-sm text-slate-700">{dec.rationale}</p>
              <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-600">
                <span>Problem: {dec.problem.title}</span>
                <span>• Rejected alternatives: {dec.alternatives?.length || 0}</span>
                <span>• Linked experiments: {dec.experiments?.length || 0}</span>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Create Decision Modal */}
      <Modal open={createOpen} title="Record Product Decision" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Decision Title</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Linked Problem</label>
              <select
                value={form.problemId}
                onChange={(e) => setForm({ ...form, problemId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2 py-2"
              >
                {problems.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Selected Feature</label>
              <select
                value={form.featureId}
                onChange={(e) => setForm({ ...form, featureId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2 py-2"
              >
                {features.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Problem Statement</label>
            <textarea
              required
              rows={2}
              value={form.problemStatement}
              onChange={(e) => setForm({ ...form, problemStatement: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Decision Rationale</label>
            <textarea
              required
              rows={2}
              value={form.rationale}
              onChange={(e) => setForm({ ...form, rationale: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Expected Outcome</label>
              <input
                type="text"
                required
                value={form.expectedOutcome}
                onChange={(e) => setForm({ ...form, expectedOutcome: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2 py-2"
              >
                {['DRAFT', 'UNDER_REVIEW', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 text-xs space-y-2">
            <div className="font-semibold text-slate-700">Rejected Alternative (Optional)</div>
            <input
              type="text"
              placeholder="Alternative title"
              value={form.altTitle}
              onChange={(e) => setForm({ ...form, altTitle: e.target.value })}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5"
            />
            <input
              type="text"
              placeholder="Reason rejected"
              value={form.altReason}
              onChange={(e) => setForm({ ...form, altReason: e.target.value })}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5"
            />
          </div>
          <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white">
            Save Decision
          </button>
        </form>
      </Modal>
    </div>
  );
}

export function DecisionDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useApp();
  const [decision, setDecision] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await api.get<any>(`/decisions/${id}`);
      setDecision(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load decision');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const updateStatus = async (status: string) => {
    if (!decision) return;
    await api.patch(`/decisions/${decision.id}`, { status });
    load();
  };

  if (loading) return <LoadingState />;
  if (error || !decision) return <ErrorState message={error || 'Decision not found'} />;

  return (
    <div className="space-y-6">
      <button
        onClick={() => navigate('/decisions')}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Decision Log
      </button>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <BookOpenCheck className="h-5 w-5 text-indigo-600" />
              <h1 className="text-xl font-semibold text-slate-900">{decision.title}</h1>
              <Badge variant="indigo">{decision.status}</Badge>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Owner: {decision.owner.name} • Decided {new Date(decision.decidedAt).toLocaleString()}
            </p>
          </div>

          {user?.role === 'PRODUCT_MANAGER' && (
            <select
              value={decision.status}
              onChange={(e) => updateStatus(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium"
            >
              {['DRAFT', 'UNDER_REVIEW', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 text-sm">
          <div className="rounded-xl bg-slate-50 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Problem Statement</h3>
            <p className="mt-1 text-slate-900">{decision.problemStatement}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Expected Outcome</h3>
            <p className="mt-1 text-slate-900">{decision.expectedOutcome}</p>
          </div>
        </div>

        <div className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Decision Rationale</h3>
          <p className="mt-1 text-sm text-slate-800">{decision.rationale}</p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-900">
              Rejected Alternatives ({decision.alternatives?.length || 0})
            </h3>
            <div className="space-y-2">
              {(decision.alternatives || []).map((alt: any) => (
                <div key={alt.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                  <div className="font-semibold text-slate-900">{alt.title}</div>
                  <p className="mt-1 text-slate-600">{alt.reasonRejected}</p>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-900">
              Linked Experiments & Outcomes ({decision.experiments?.length || 0})
            </h3>
            <div className="space-y-2">
              {(decision.experiments || []).map((exp: any) => (
                <div key={exp.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{exp.name}</span>
                    <Badge variant={exp.outcomeAchieved ? 'success' : 'neutral'}>
                      {exp.status}
                    </Badge>
                  </div>
                  {exp.conclusion && <p className="mt-1 text-slate-600">{exp.conclusion}</p>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
