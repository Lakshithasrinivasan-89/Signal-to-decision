import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  ClipboardCheck,
  FlaskConical,
  GitBranch,
  History,
  Layers,
  ShieldAlert,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { useApp } from '../hooks/useAppContext';
import { api, ApiError } from '../services/api';
import { DashboardData } from '../types';
import {
  AiBadge,
  Badge,
  Card,
  EmptyState,
  ErrorState,
  KpiCard,
  LoadingState,
  Modal,
  SectionHeader,
  SuccessBanner,
} from '../components/ui';

export function ManagerDashboardPage() {
  const { activeProduct, dateRange } = useApp();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [reviewTarget, setReviewTarget] = useState<any | null>(null);
  const [reviewAction, setReviewAction] = useState<'APPROVE' | 'REJECT' | 'REQUEST_CHANGES'>('APPROVE');
  const [reviewForm, setReviewForm] = useState({
    reviewNotes: '',
    applyOverride: false,
    managerPriorityOverride: 1,
    overrideJustification: '',
    roadmapQuarter: 'Q1 2027',
    resourceAllocation: 'Core Product Squad (2 FE, 1 BE)',
  });

  const [roadmapTarget, setRoadmapTarget] = useState<any | null>(null);
  const [roadmapForm, setRoadmapForm] = useState({
    roadmapQuarter: 'Q1 2027',
    resourceAllocation: '',
    outcomeStatus: 'ON_TRACK',
  });

  const loadData = useCallback(async () => {
    if (!activeProduct) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (dateRange.startDate) params.set('startDate', dateRange.startDate);
      if (dateRange.endDate) params.set('endDate', dateRange.endDate);
      const res = await api.get<DashboardData>(`/products/${activeProduct.id}/dashboard?${params}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load manager dashboard');
    } finally {
      setLoading(false);
    }
  }, [activeProduct, dateRange]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setError(null);
    try {
      const payload: any = {
        action: reviewAction,
        reviewNotes: reviewForm.reviewNotes || undefined,
      };
      if (reviewAction === 'APPROVE') {
        payload.roadmapQuarter = reviewForm.roadmapQuarter || undefined;
        payload.resourceAllocation = reviewForm.resourceAllocation || undefined;
        if (reviewForm.applyOverride) {
          payload.managerPriorityOverride = Number(reviewForm.managerPriorityOverride);
          payload.overrideJustification = reviewForm.overrideJustification;
        }
      }
      const updated = await api.post<any>(`/recommendations/${reviewTarget.id}/review`, payload);
      setReviewTarget(null);
      setNotice(`Recommendation "${updated.title}" marked as ${updated.status} and recorded in Decision & Audit Log.`);
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Review submission failed');
    }
  };

  const handleRoadmapSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roadmapTarget) return;
    try {
      await api.patch(`/recommendations/${roadmapTarget.id}/roadmap`, roadmapForm);
      setRoadmapTarget(null);
      setNotice('Updated roadmap resource allocation and outcome tracking.');
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Roadmap update failed');
    }
  };

  if (!activeProduct) {
    return <EmptyState title="No product selected" description="Select a product workspace to manage decisions." />;
  }

  const recs = data?.recommendations ?? [];
  const pendingReview = recs.filter((r) => r.status === 'SUBMITTED');
  const roadmapItems = recs.filter((r) => r.status === 'IN_ROADMAP' || r.status === 'APPROVED');
  const experiments = data?.experimentsSummary ?? [];
  const achievedOutcomes = experiments.filter((e) => e.outcomeAchieved === true).length;

  return (
    <div>
      <SectionHeader
        title="Manager Executive & Decision Cockpit"
        subtitle="Review analyst recommendations, apply justified priority overrides, allocate roadmap capacity, and track product outcomes."
        actions={
          <>
            <Link
              to="/prioritization"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Prioritization Weights
            </Link>
            <Link
              to="/decisions"
              className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
            >
              Decision & Audit Log
            </Link>
          </>
        }
      />

      {notice && <SuccessBanner message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={loadData} />}

      {loading ? (
        <LoadingState />
      ) : data ? (
        <div className="space-y-6">
          {/* Executive KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <KpiCard
              label="Pending Review Queue"
              value={pendingReview.length}
              helper="Analyst recommendations awaiting decision"
              icon={<ClipboardCheck className="h-4 w-4" />}
            />
            <KpiCard
              label="High-Priority Opportunities"
              value={data.kpis.highPriorityOpportunities}
              helper="Score >= 65/100"
              icon={<TrendingUp className="h-4 w-4" />}
            />
            <KpiCard
              label="Active Roadmap Items"
              value={roadmapItems.length}
              helper="Approved & resourced initiatives"
              icon={<CalendarRange className="h-4 w-4" />}
            />
            <KpiCard
              label="Funnel Conversion"
              value={`${data.kpis.funnelConversionRate}%`}
              helper="End-to-end journey completion"
              icon={<Layers className="h-4 w-4" />}
            />
            <KpiCard
              label="Outcomes Achieved"
              value={`${achievedOutcomes}/${experiments.length}`}
              helper="Verified via experiment evaluation"
              icon={<FlaskConical className="h-4 w-4" />}
            />
          </div>

          {/* Analyst-Submitted Recommendations Queue */}
          <Card>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Analyst-Submitted Recommendations ({pendingReview.length} awaiting action)
                </h2>
                <p className="text-xs text-slate-500">
                  Review evidence, approve for roadmap, request further analysis, or reject with documented rationale
                </p>
              </div>
              <Link to="/recommendations" className="text-xs font-medium text-indigo-600 hover:underline">
                View all recommendations ({recs.length}) →
              </Link>
            </div>

            {pendingReview.length === 0 ? (
              <p className="rounded-lg bg-slate-50 p-4 text-xs text-slate-600">
                No analyst recommendations currently awaiting review. All submitted items have been processed.
              </p>
            ) : (
              <div className="space-y-3">
                {pendingReview.map((rec) => (
                  <div key={rec.id} className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900">{rec.title}</h3>
                          <Badge variant={rec.businessImpact === 'CRITICAL' ? 'danger' : 'warning'}>
                            Impact: {rec.businessImpact}
                          </Badge>
                          <Badge variant={rec.urgency === 'IMMEDIATE' ? 'danger' : 'indigo'}>
                            Urgency: {rec.urgency}
                          </Badge>
                          <AiBadge label={`AI Score: ${rec.aiPriorityScore}/100`} />
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          Submitted by <strong>{rec.submittedBy?.name}</strong> • Problem:{' '}
                          <strong>{rec.problem?.title}</strong> ({rec.problem?.affectedUsersCount} affected users)
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => {
                            setReviewTarget(rec);
                            setReviewAction('APPROVE');
                            setReviewForm({ ...reviewForm, reviewNotes: '' });
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                        </button>
                        <button
                          onClick={() => {
                            setReviewTarget(rec);
                            setReviewAction('REQUEST_CHANGES');
                            setReviewForm({ ...reviewForm, reviewNotes: '' });
                          }}
                          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
                        >
                          Request Analysis
                        </button>
                        <button
                          onClick={() => {
                            setReviewTarget(rec);
                            setReviewAction('REJECT');
                            setReviewForm({ ...reviewForm, reviewNotes: '' });
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </button>
                      </div>
                    </div>

                    <p className="mt-2 text-xs text-slate-700">{rec.summary}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      <strong>Evidence:</strong> {rec.evidenceSummary}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Resource Allocation & Roadmap + High-Priority Problems */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Approved Roadmap & Resource Allocation
                  </h2>
                  <p className="text-xs text-slate-500">Quarter assignment, squad capacity, and outcome tracking</p>
                </div>
                <Link to="/experiments" className="text-xs font-medium text-indigo-600 hover:underline">
                  Experiment Outcomes →
                </Link>
              </div>
              <div className="space-y-3">
                {roadmapItems.map((item) => (
                  <div key={item.id} className="rounded-xl border border-slate-200 p-3.5 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">{item.title}</span>
                          {item.managerPriorityOverride && (
                            <Badge variant="warning">
                              <ShieldAlert className="h-3 w-3" /> Override Rank #{item.managerPriorityOverride}
                            </Badge>
                          )}
                          <Badge
                            variant={
                              item.outcomeStatus === 'ACHIEVED'
                                ? 'success'
                                : item.outcomeStatus === 'AT_RISK'
                                  ? 'danger'
                                  : 'indigo'
                            }
                          >
                            Outcome: {item.outcomeStatus}
                          </Badge>
                        </div>
                        <div className="mt-1 text-slate-600">
                          Quarter: <strong>{item.roadmapQuarter || 'Unscheduled'}</strong> • Allocation:{' '}
                          <strong>{item.resourceAllocation || 'Pending squad'}</strong>
                        </div>
                        {item.overrideJustification && (
                          <div className="mt-1 text-[11px] text-amber-800">
                            Override Justification: {item.overrideJustification}
                          </div>
                        )}
                      </div>
                      <button
                        onClick={() => {
                          setRoadmapTarget(item);
                          setRoadmapForm({
                            roadmapQuarter: item.roadmapQuarter || 'Q1 2027',
                            resourceAllocation: item.resourceAllocation || 'Core Experience Squad',
                            outcomeStatus: item.outcomeStatus || 'ON_TRACK',
                          });
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Allocate / Track
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="lg:col-span-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">High-Priority Product Problems</h2>
                  <p className="text-xs text-slate-500">Top weighted opportunities & problem clusters</p>
                </div>
                <Link to="/problems" className="text-xs font-medium text-indigo-600 hover:underline">
                  All problems →
                </Link>
              </div>
              <div className="space-y-2.5">
                {data.topOpportunities.map((opp) => (
                  <div key={opp.featureId} className="rounded-lg border border-slate-200 p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">
                        #{opp.rank} {opp.featureName}
                      </span>
                      <Badge variant="indigo">{opp.priorityScore}</Badge>
                    </div>
                    <div className="mt-1 text-slate-500">
                      Problem: {opp.problemName} • {opp.frequency} affected users
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Decision History, Audit Trail & Outcome Tracking */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-6">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <GitBranch className="h-4 w-4 text-indigo-600" />
                  <h2 className="text-base font-semibold text-slate-900">Decision History</h2>
                </div>
                <Link to="/decisions" className="text-xs font-medium text-indigo-600 hover:underline">
                  Full log →
                </Link>
              </div>
              <div className="space-y-2.5">
                {data.recentDecisions.map((dec) => (
                  <Link
                    key={dec.id}
                    to={`/decisions/${dec.id}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs hover:bg-slate-50"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{dec.title}</div>
                      <div className="mt-0.5 text-slate-500">
                        {dec.owner.name} • {new Date(dec.decidedAt).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={dec.status === 'COMPLETED' ? 'success' : 'indigo'}>{dec.status}</Badge>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </Link>
                ))}
              </div>
            </Card>

            <Card className="lg:col-span-6">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-indigo-600" />
                  <h2 className="text-base font-semibold text-slate-900">Governance & Audit Trail</h2>
                </div>
              </div>
              <div className="max-h-64 space-y-2 overflow-y-auto text-xs">
                {(data.recentAuditLogs ?? []).map((log) => (
                  <div key={log.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                    <div>
                      <span className="font-semibold text-slate-900">{log.action}</span>
                      <span className="ml-2 text-slate-500">
                        by {log.user?.name} ({log.entityType})
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {new Date(log.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      {/* Review & Override Modal */}
      <Modal
        open={Boolean(reviewTarget)}
        title={`Manager Review: ${reviewTarget?.title}`}
        onClose={() => setReviewTarget(null)}
      >
        <form onSubmit={handleReviewSubmit} className="space-y-4 text-sm">
          <div className="flex gap-2 text-xs">
            {(['APPROVE', 'REQUEST_CHANGES', 'REJECT'] as const).map((act) => (
              <button
                key={act}
                type="button"
                onClick={() => setReviewAction(act)}
                className={`flex-1 rounded-lg border py-2 font-medium ${
                  reviewAction === act
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                {act.replace('_', ' ')}
              </button>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Review Notes {reviewAction !== 'APPROVE' && '(Required)'}
            </label>
            <textarea
              required={reviewAction !== 'APPROVE'}
              rows={3}
              value={reviewForm.reviewNotes}
              onChange={(e) => setReviewForm({ ...reviewForm, reviewNotes: e.target.value })}
              placeholder="Document decision rationale, evidence assessment, or requested follow-up..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {reviewAction === 'APPROVE' && (
            <>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Roadmap Quarter</label>
                  <input
                    type="text"
                    value={reviewForm.roadmapQuarter}
                    onChange={(e) => setReviewForm({ ...reviewForm, roadmapQuarter: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Resource Allocation</label>
                  <input
                    type="text"
                    value={reviewForm.resourceAllocation}
                    onChange={(e) => setReviewForm({ ...reviewForm, resourceAllocation: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-xs space-y-2">
                <label className="flex items-center gap-2 font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={reviewForm.applyOverride}
                    onChange={(e) => setReviewForm({ ...reviewForm, applyOverride: e.target.checked })}
                  />
                  Apply Manual Priority Override (requires mandatory justification)
                </label>
                {reviewForm.applyOverride && (
                  <div className="space-y-2 pt-1">
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={reviewForm.managerPriorityOverride}
                      onChange={(e) =>
                        setReviewForm({ ...reviewForm, managerPriorityOverride: Number(e.target.value) })
                      }
                      placeholder="Override Priority Rank (e.g., 1)"
                      className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                    />
                    <textarea
                      required
                      rows={2}
                      value={reviewForm.overrideJustification}
                      onChange={(e) => setReviewForm({ ...reviewForm, overrideJustification: e.target.value })}
                      placeholder="Mandatory justification for overriding AI score..."
                      className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                    />
                  </div>
                )}
              </div>
            </>
          )}

          <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white">
            Confirm Decision & Notify Analyst
          </button>
        </form>
      </Modal>

      {/* Roadmap Allocation Modal */}
      <Modal
        open={Boolean(roadmapTarget)}
        title={`Roadmap & Outcome Tracking: ${roadmapTarget?.title}`}
        onClose={() => setRoadmapTarget(null)}
      >
        <form onSubmit={handleRoadmapSave} className="space-y-3 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Roadmap Quarter</label>
            <input
              type="text"
              required
              value={roadmapForm.roadmapQuarter}
              onChange={(e) => setRoadmapForm({ ...roadmapForm, roadmapQuarter: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Resource Allocation</label>
            <input
              type="text"
              required
              value={roadmapForm.resourceAllocation}
              onChange={(e) => setRoadmapForm({ ...roadmapForm, resourceAllocation: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Outcome Status</label>
            <select
              value={roadmapForm.outcomeStatus}
              onChange={(e) => setRoadmapForm({ ...roadmapForm, outcomeStatus: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            >
              <option value="PENDING">PENDING</option>
              <option value="ON_TRACK">ON_TRACK</option>
              <option value="ACHIEVED">ACHIEVED</option>
              <option value="AT_RISK">AT_RISK</option>
            </select>
          </div>
          <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white">
            Save Roadmap Allocation
          </button>
        </form>
      </Modal>
    </div>
  );
}
