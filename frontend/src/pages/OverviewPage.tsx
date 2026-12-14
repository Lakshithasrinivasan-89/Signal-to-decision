import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Layers,
  MessageSquare,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../hooks/useAppContext';
import { api } from '../services/api';
import { DashboardData } from '../types';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  KpiCard,
  LoadingState,
  SectionHeader,
} from '../components/ui';

export function OverviewPage() {
  const { activeProduct, dateRange } = useApp();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sourceFilter, setSourceFilter] = useState('');
  const [sentimentFilter, setSentimentFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  const loadDashboard = useCallback(async () => {
    if (!activeProduct) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (dateRange.startDate) params.set('startDate', dateRange.startDate);
      if (dateRange.endDate) params.set('endDate', dateRange.endDate);
      if (sourceFilter) params.set('source', sourceFilter);
      if (sentimentFilter) params.set('sentiment', sentimentFilter);
      if (categoryFilter) params.set('category', categoryFilter);
      const res = await api.get<DashboardData>(`/products/${activeProduct.id}/dashboard?${params}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [activeProduct, dateRange, sourceFilter, sentimentFilter, categoryFilter]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (!activeProduct) {
    return <EmptyState title="No product selected" description="Create or select a product to view analytics." />;
  }

  return (
    <div>
      <SectionHeader
        title="Product Intelligence Overview"
        subtitle="Understand user problems, product behavior, and the next best product opportunities."
        actions={
          <div className="flex flex-wrap gap-2">
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              aria-label="Filter by feedback source"
            >
              <option value="">All Sources</option>
              <option value="SURVEY">Survey</option>
              <option value="APP_REVIEW">App Review</option>
              <option value="SUPPORT_TICKET">Support Ticket</option>
              <option value="USER_INTERVIEW">User Interview</option>
              <option value="FEATURE_REQUEST">Feature Request</option>
            </select>
            <select
              value={sentimentFilter}
              onChange={(e) => setSentimentFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              aria-label="Filter by sentiment"
            >
              <option value="">All Sentiments</option>
              <option value="NEGATIVE">Negative</option>
              <option value="NEUTRAL">Neutral</option>
              <option value="POSITIVE">Positive</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              aria-label="Filter by product area"
            >
              <option value="">All Categories</option>
              {(data?.availableCategories ?? []).map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        }
      />

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={loadDashboard} />
      ) : data ? (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <KpiCard
              label="Total Feedback"
              value={data.kpis.totalFeedback}
              deltaPct={data.kpis.feedbackChangePct}
              helper="Deduplicated feedback records"
              icon={<MessageSquare className="h-4 w-4" />}
            />
            <KpiCard
              label="Unique Problems Identified"
              value={data.kpis.uniqueProblemsIdentified}
              helper="Tracked in Problem Discovery"
              icon={<AlertTriangle className="h-4 w-4" />}
            />
            <KpiCard
              label="High-Priority Opportunities"
              value={data.kpis.highPriorityOpportunities}
              helper="Priority score >= 65/100"
              icon={<TrendingUp className="h-4 w-4" />}
            />
            <KpiCard
              label="Funnel Conversion Rate"
              value={`${data.kpis.funnelConversionRate}%`}
              helper="End-to-end journey completion"
              icon={<Layers className="h-4 w-4" />}
            />
            <KpiCard
              label="Open Product Decisions"
              value={data.kpis.openProductDecisions}
              helper="Draft, review, or in progress"
              icon={<GitBranch className="h-4 w-4" />}
            />
          </div>

          {/* A. Feedback Trend & B. Top User Problems */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Feedback Volume Trend</h2>
                  <p className="text-xs text-slate-500">Daily total and negative sentiment volume</p>
                </div>
                <Link to="/feedback" className="text-xs font-medium text-indigo-600 hover:underline">
                  Explore feedback →
                </Link>
              </div>
              {data.feedbackTrend.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">No feedback matches current filters.</p>
              ) : (
                <div className="h-64 w-full">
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
              )}
            </Card>

            <Card className="lg:col-span-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Top User Problem Clusters</h2>
                  <p className="text-xs text-slate-500">Most frequent semantic feedback groups</p>
                </div>
                <Link to="/problems" className="text-xs font-medium text-indigo-600 hover:underline">
                  View problems →
                </Link>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.topProblems} layout="vertical" margin={{ left: 10, right: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis type="number" tick={{ fontSize: 11 }} stroke="#64748B" />
                    <YAxis
                      type="category"
                      dataKey="title"
                      width={140}
                      tick={{ fontSize: 11 }}
                      stroke="#64748B"
                    />
                    <Tooltip />
                    <Bar dataKey="size" name="Feedback Count" fill="#4F46E5" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* C. Product Funnel */}
          <Card>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Product Activation & Retention Funnel</h2>
                <p className="text-xs text-slate-500">
                  Conversion window: {data.funnel.conversionWindowHours}h • Entering users:{' '}
                  {data.funnel.totalEnteringUsers}
                </p>
              </div>
              <Link to="/analytics" className="text-xs font-medium text-indigo-600 hover:underline">
                Open Funnel Builder →
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
              {data.funnel.steps.map((step) => (
                <div key={step.eventName} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Stage {step.stepOrder}
                  </div>
                  <div className="mt-1 truncate text-sm font-semibold text-slate-900" title={step.eventName}>
                    {step.eventName}
                  </div>
                  <div className="mt-3 text-xl font-bold text-slate-900">{step.usersCount} users</div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-indigo-600"
                      style={{ width: `${step.conversionRateFromStart}%` }}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-emerald-700">{step.conversionRateFromStart}% conv</span>
                    <span className="font-medium text-rose-700">{step.dropOffRateFromStart}% drop</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* D. Top 5 Opportunities & E. Recent Decisions */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Top 5 Prioritized Opportunities</h2>
                  <p className="text-xs text-slate-500">Weighted transparent ranking from latest run</p>
                </div>
                <Link to="/prioritization" className="text-xs font-medium text-indigo-600 hover:underline">
                  Configure weights →
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">#</th>
                      <th className="py-2 pr-3">Opportunity / Problem</th>
                      <th className="py-2 pr-3">Freq</th>
                      <th className="py-2 pr-3">Imp</th>
                      <th className="py-2 pr-3">Eff</th>
                      <th className="py-2 pr-3">Conf</th>
                      <th className="py-2 pr-3">Score</th>
                      <th className="py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.topOpportunities.map((opp) => (
                      <tr key={opp.featureId}>
                        <td className="py-2.5 pr-3 font-semibold text-slate-700">{opp.rank}</td>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900">{opp.featureName}</div>
                          <div className="text-[11px] text-slate-500">{opp.problemName}</div>
                        </td>
                        <td className="py-2.5 pr-3">{opp.frequency}</td>
                        <td className="py-2.5 pr-3">{opp.impactScore}</td>
                        <td className="py-2.5 pr-3">{opp.effortScore}</td>
                        <td className="py-2.5 pr-3">{opp.confidence}</td>
                        <td className="py-2.5 pr-3 font-semibold text-indigo-700">{opp.priorityScore}</td>
                        <td className="py-2.5">
                          <Badge variant={opp.rank === 1 ? 'indigo' : 'neutral'}>
                            {opp.recommendedAction}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card className="lg:col-span-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Recent Product Decisions</h2>
                  <p className="text-xs text-slate-500">Evidence-linked roadmap commitments</p>
                </div>
                <Link to="/decisions" className="text-xs font-medium text-indigo-600 hover:underline">
                  Decision log →
                </Link>
              </div>
              <div className="space-y-3">
                {data.recentDecisions.map((dec) => (
                  <Link
                    key={dec.id}
                    to={`/decisions/${dec.id}`}
                    className="block rounded-xl border border-slate-200 p-3 transition hover:border-indigo-200 hover:bg-slate-50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium text-slate-900">{dec.title}</span>
                      <Badge
                        variant={
                          dec.status === 'COMPLETED'
                            ? 'success'
                            : dec.status === 'APPROVED'
                              ? 'indigo'
                              : 'neutral'
                        }
                      >
                        {dec.status}
                      </Badge>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                      <span>Problem: {dec.problem.title}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                    </div>
                  </Link>
                ))}
              </div>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}
