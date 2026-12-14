import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Download,
  FileText,
  Layers,
  MessageSquare,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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

const STATUS_VARIANT: Record<string, 'neutral' | 'indigo' | 'success' | 'warning' | 'danger'> = {
  DRAFT: 'neutral',
  SUBMITTED: 'indigo',
  CHANGES_REQUESTED: 'warning',
  APPROVED: 'success',
  IN_ROADMAP: 'success',
  REJECTED: 'danger',
};

export function AnalystDashboardPage() {
  const { activeProduct, dateRange } = useApp();
  const [data, setData] = useState<DashboardData | null>(null);
  const [problems, setProblems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [reportModal, setReportModal] = useState<{ markdown: string } | null>(null);
  const [evalOpen, setEvalOpen] = useState(false);
  const [evalForm, setEvalForm] = useState({
    problemId: '',
    title: '',
    summary: '',
    recommendedAction: '',
    impactScore: 78,
    effortScore: 35,
    confidenceScore: 76,
    businessImpact: 'HIGH',
    urgency: 'THIS_QUARTER',
    submitImmediately: true,
  });

  const loadData = useCallback(async () => {
    if (!activeProduct) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (dateRange.startDate) params.set('startDate', dateRange.startDate);
      if (dateRange.endDate) params.set('endDate', dateRange.endDate);

      const [dash, probs] = await Promise.all([
        api.get<DashboardData>(`/products/${activeProduct.id}/dashboard?${params}`),
        api.get<any[]>(`/problems?productId=${activeProduct.id}`),
      ]);
      setData(dash);
      setProblems(probs);
      if (probs[0] && !evalForm.problemId) {
        setEvalForm((f) => ({ ...f, problemId: probs[0].id }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analyst dashboard');
    } finally {
      setLoading(false);
    }
  }, [activeProduct, dateRange]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleGenerateReport = async () => {
    if (!activeProduct) return;
    const res = await api.get<{ markdown: string }>(`/analytics/report?productId=${activeProduct.id}`);
    setReportModal(res);
  };

  const handleCreateRecommendation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct) return;
    try {
      const created = await api.post<any>('/recommendations', {
        productId: activeProduct.id,
        ...evalForm,
        impactScore: Number(evalForm.impactScore),
        effortScore: Number(evalForm.effortScore),
        confidenceScore: Number(evalForm.confidenceScore),
      });
      setEvalOpen(false);
      setNotice(
        evalForm.submitImmediately
          ? `AI evaluated "${created.title}" (${created.aiPriorityScore}/100) and submitted it for managerial review.`
          : `Saved draft recommendation "${created.title}" (AI Score ${created.aiPriorityScore}/100).`
      );
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not submit recommendation');
    }
  };

  const handleSubmitDraft = async (id: string) => {
    await api.post(`/recommendations/${id}/submit`);
    setNotice('Submitted recommendation to Product Manager for review.');
    loadData();
  };

  if (!activeProduct) {
    return <EmptyState title="No product selected" description="Select a product workspace to begin analysis." />;
  }

  const recs = data?.recommendations ?? [];
  const pendingRecs = recs.filter((r) => r.status === 'SUBMITTED' || r.status === 'CHANGES_REQUESTED');
  const sent = data?.sentimentDistribution ?? { POSITIVE: 0, NEUTRAL: 0, NEGATIVE: 0 };
  const sentTotal = sent.POSITIVE + sent.NEUTRAL + sent.NEGATIVE;
  const negPct = sentTotal > 0 ? Math.round((sent.NEGATIVE / sentTotal) * 100) : 0;
  const sentimentPie = [
    { name: 'Negative', value: sent.NEGATIVE, color: '#E11D48' },
    { name: 'Neutral', value: sent.NEUTRAL, color: '#94A3B8' },
    { name: 'Positive', value: sent.POSITIVE, color: '#10B981' },
  ];

  return (
    <div>
      <SectionHeader
        title="Analyst Signal & Intelligence Dashboard"
        subtitle="Clean datasets, cluster customer feedback, analyze conversion drop-offs, score problems with AI, and submit recommendations for review."
        actions={
          <>
            <button
              onClick={handleGenerateReport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FileText className="h-3.5 w-3.5" />
              Analytical Report
            </button>
            <button
              onClick={() => setEvalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI Evaluate & Submit Recommendation
            </button>
          </>
        }
      />

      {notice && <SuccessBanner message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={loadData} />}

      {loading ? (
        <LoadingState />
      ) : data ? (
        <div className="space-y-6">
          {/* Analyst KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <KpiCard
              label="Feedback Analyzed"
              value={data.kpis.totalFeedback}
              deltaPct={data.kpis.feedbackChangePct}
              helper={`${data.topProblems.length} AI clusters active`}
              icon={<MessageSquare className="h-4 w-4" />}
            />
            <KpiCard
              label="Negative Sentiment Share"
              value={`${negPct}%`}
              helper={`${sent.NEGATIVE} negative / ${sent.POSITIVE} positive`}
              icon={<ThumbsDown className="h-4 w-4" />}
            />
            <KpiCard
              label="Funnel Conversion"
              value={`${data.kpis.funnelConversionRate}%`}
              helper={`${data.funnel.totalEnteringUsers} entering users`}
              icon={<Layers className="h-4 w-4" />}
            />
            <KpiCard
              label="Identified Problems"
              value={data.kpis.uniqueProblemsIdentified}
              helper={`${data.datasetHealth?.totalDuplicates ?? 0} duplicates cleaned`}
              icon={<AlertTriangle className="h-4 w-4" />}
            />
            <KpiCard
              label="In Manager Review"
              value={pendingRecs.length}
              helper={`${recs.filter((r) => r.status === 'IN_ROADMAP' || r.status === 'APPROVED').length} approved`}
              icon={<Send className="h-4 w-4" />}
            />
          </div>

          {/* Feedback Trends + Sentiment + AI Clustering */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-5">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Feedback Volume & Sentiment Trend</h2>
                  <p className="text-xs text-slate-500">Customer feedback signal over time</p>
                </div>
                <Link to="/feedback" className="text-xs font-medium text-indigo-600 hover:underline">
                  Manage feedback →
                </Link>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.feedbackTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#64748B" />
                    <YAxis tick={{ fontSize: 11 }} stroke="#64748B" />
                    <Tooltip />
                    <Line type="monotone" dataKey="total" name="Total" stroke="#4F46E5" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="negative" name="Negative" stroke="#E11D48" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="lg:col-span-3">
              <h2 className="text-base font-semibold text-slate-900">User Sentiment Split</h2>
              <p className="mb-2 text-xs text-slate-500">NLP-classified distribution</p>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={sentimentPie} dataKey="value" nameKey="name" innerRadius={38} outerRadius={62}>
                      {sentimentPie.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex justify-center gap-3 text-[11px] text-slate-600">
                <span className="flex items-center gap-1">
                  <ThumbsDown className="h-3 w-3 text-rose-600" /> {sent.NEGATIVE}
                </span>
                <span>• Neutral: {sent.NEUTRAL}</span>
                <span className="flex items-center gap-1">
                  <ThumbsUp className="h-3 w-3 text-emerald-600" /> {sent.POSITIVE}
                </span>
              </div>
            </Card>

            <Card className="lg:col-span-4">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">AI Feedback Clusters</h2>
                  <p className="text-xs text-slate-500">Semantic problem discovery</p>
                </div>
                <AiBadge label="NLP" />
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.topProblems.slice(0, 6)} layout="vertical" margin={{ left: 5, right: 15 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis type="number" tick={{ fontSize: 10 }} />
                    <YAxis type="category" dataKey="title" width={120} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="size" name="Records" fill="#4F46E5" radius={[0, 5, 5, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Conversion Funnel & Dataset Quality */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-8">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Conversion Funnel Bottlenecks</h2>
                  <p className="text-xs text-slate-500">
                    Ordered journey ({data.funnel.conversionWindowHours}h window)
                  </p>
                </div>
                <Link to="/analytics" className="text-xs font-medium text-indigo-600 hover:underline">
                  Open Funnel & Cohort Lab →
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-5">
                {data.funnel.steps.map((s) => (
                  <div key={s.eventName} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="text-[10px] font-semibold text-slate-500">STEP {s.stepOrder}</div>
                    <div className="mt-0.5 truncate text-xs font-semibold text-slate-900" title={s.eventName}>
                      {s.eventName}
                    </div>
                    <div className="mt-2 text-lg font-bold text-slate-900">{s.usersCount}</div>
                    <div className="mt-1 flex justify-between text-[11px]">
                      <span className="text-emerald-700">{s.conversionRateFromStart}%</span>
                      <span className="text-rose-700">-{s.dropOffRateFromStart}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="lg:col-span-4">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Dataset Hygiene</h2>
                <Link to="/data-sources" className="text-xs font-medium text-indigo-600 hover:underline">
                  Clean data →
                </Link>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between rounded bg-slate-50 p-2">
                  <span>Active Datasets</span>
                  <strong>{data.datasetHealth?.totalDatasets ?? 0}</strong>
                </div>
                <div className="flex justify-between rounded bg-slate-50 p-2">
                  <span>Valid Records</span>
                  <strong className="text-emerald-700">{data.datasetHealth?.totalValidRows ?? 0}</strong>
                </div>
                <div className="flex justify-between rounded bg-slate-50 p-2">
                  <span>Duplicates Flagged</span>
                  <strong className="text-amber-700">{data.datasetHealth?.totalDuplicates ?? 0}</strong>
                </div>
                <div className="flex justify-between rounded bg-slate-50 p-2">
                  <span>Validation Errors</span>
                  <strong className="text-rose-700">{data.datasetHealth?.totalErrors ?? 0}</strong>
                </div>
              </div>
            </Card>
          </div>

          {/* Evidence-Backed Recommendations & Submissions Tracker */}
          <Card>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Evidence-Backed Recommendations & Review Status
                </h2>
                <p className="text-xs text-slate-500">
                  AI-scored problems submitted for Product Manager approval (Analysts cannot self-approve)
                </p>
              </div>
              <Link to="/recommendations" className="text-xs font-medium text-indigo-600 hover:underline">
                Open Full Recommendation Workspace →
              </Link>
            </div>

            {recs.length === 0 ? (
              <EmptyState
                title="No recommendations created yet"
                description="Click 'AI Evaluate & Submit Recommendation' to score a discovered problem and send it for managerial review."
              />
            ) : (
              <div className="space-y-3">
                {recs.map((rec) => (
                  <div key={rec.id} className="rounded-xl border border-slate-200 p-4 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">{rec.title}</span>
                          <Badge variant={STATUS_VARIANT[rec.status] || 'neutral'}>{rec.status}</Badge>
                          <AiBadge label={`AI Score: ${rec.aiPriorityScore}/100`} />
                        </div>
                        <p className="mt-1 text-slate-600">
                          Problem: <strong>{rec.problem?.title}</strong> ({rec.problem?.productArea}) • Freq:{' '}
                          {rec.frequencyScore} • Impact: {rec.impactScore} • Effort: {rec.effortScore} • Conf:{' '}
                          {rec.confidenceScore}
                        </p>
                      </div>

                      {['DRAFT', 'CHANGES_REQUESTED'].includes(rec.status) && (
                        <button
                          onClick={() => handleSubmitDraft(rec.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700"
                        >
                          <Send className="h-3 w-3" />
                          Submit for Review
                        </button>
                      )}
                    </div>
                    <p className="mt-2 text-slate-700">{rec.summary}</p>
                    {rec.reviewNotes && (
                      <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                        <strong>Manager Feedback ({rec.reviewedBy?.name || 'PM'}):</strong> {rec.reviewNotes}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : null}

      {/* AI Problem Evaluator & Submit Recommendation Modal */}
      <Modal
        open={evalOpen}
        title="AI-Assisted Problem Scoring & Recommendation Submission"
        onClose={() => setEvalOpen(false)}
      >
        <form onSubmit={handleCreateRecommendation} className="space-y-3 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Select Discovered Problem</label>
            <select
              required
              value={evalForm.problemId}
              onChange={(e) => {
                const p = problems.find((x) => x.id === e.target.value);
                setEvalForm({
                  ...evalForm,
                  problemId: e.target.value,
                  title: p ? `Address: ${p.title}` : evalForm.title,
                });
              }}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            >
              {problems.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.affectedUsersCount} users, {p.feedbackFrequency} reports)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Recommendation Title</label>
            <input
              type="text"
              required
              value={evalForm.title}
              onChange={(e) => setEvalForm({ ...evalForm, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Evidence-Backed Summary</label>
            <textarea
              required
              rows={2}
              value={evalForm.summary}
              onChange={(e) => setEvalForm({ ...evalForm, summary: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Recommended Action</label>
            <input
              type="text"
              required
              value={evalForm.recommendedAction}
              onChange={(e) => setEvalForm({ ...evalForm, recommendedAction: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Impact (0-100)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={evalForm.impactScore}
                onChange={(e) => setEvalForm({ ...evalForm, impactScore: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Effort (0-100)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={evalForm.effortScore}
                onChange={(e) => setEvalForm({ ...evalForm, effortScore: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Confidence (0-100)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={evalForm.confidenceScore}
                onChange={(e) => setEvalForm({ ...evalForm, confidenceScore: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Business Impact</label>
              <select
                value={evalForm.businessImpact}
                onChange={(e) => setEvalForm({ ...evalForm, businessImpact: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
              >
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Urgency</label>
              <select
                value={evalForm.urgency}
                onChange={(e) => setEvalForm({ ...evalForm, urgency: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
              >
                <option value="IMMEDIATE">IMMEDIATE</option>
                <option value="THIS_QUARTER">THIS_QUARTER</option>
                <option value="BACKLOG">BACKLOG</option>
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={evalForm.submitImmediately}
              onChange={(e) => setEvalForm({ ...evalForm, submitImmediately: e.target.checked })}
            />
            Submit immediately for Product Manager review
          </label>
          <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white">
            Compute AI Score & Save
          </button>
        </form>
      </Modal>

      <Modal open={Boolean(reportModal)} title="Analytical Intelligence Report" onClose={() => setReportModal(null)}>
        {reportModal && (
          <div className="space-y-3">
            <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-800">
              {reportModal.markdown}
            </pre>
            <button
              onClick={() => {
                const blob = new Blob([reportModal.markdown], { type: 'text/markdown;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${activeProduct.slug}-analytical-report.md`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white"
            >
              <Download className="h-4 w-4" />
              Download Report (.md)
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
