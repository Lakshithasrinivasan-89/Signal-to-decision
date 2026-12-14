import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Clock, Layers, Plus, Trash2, Upload, Users } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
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
  KpiCard,
  LoadingState,
  Modal,
  SectionHeader,
  SuccessBanner,
} from '../components/ui';

export function AnalyticsPage() {
  const { activeProduct, dateRange } = useApp();
  const [eventData, setEventData] = useState<any>(null);
  const [cohortData, setCohortData] = useState<any>(null);
  const [funnelResult, setFunnelResult] = useState<any>(null);
  const [segments, setSegments] = useState<any[]>([]);

  const [steps, setSteps] = useState<string[]>([
    'signup_completed',
    'onboarding_started',
    'activation_workspace_created',
    'core_task_completed',
    'retained_week_2',
  ]);
  const [windowHours, setWindowHours] = useState(336);
  const [newStep, setNewStep] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Event CSV modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState({
    userIdRef: 'user_id',
    eventName: 'event_name',
    timestamp: 'timestamp',
    sessionId: 'session_id',
    productArea: 'product_area',
    deviceType: 'device_type',
  });

  const loadAnalytics = useCallback(async () => {
    if (!activeProduct) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ productId: activeProduct.id });
      if (dateRange.startDate) params.set('startDate', dateRange.startDate);
      if (dateRange.endDate) params.set('endDate', dateRange.endDate);

      const [evRes, cohRes, funRes] = await Promise.all([
        api.get<any>(`/analytics/events?${params}`),
        api.get<any>(`/analytics/cohorts?productId=${activeProduct.id}`),
        api.post<any>('/analytics/funnels', {
          productId: activeProduct.id,
          steps,
          conversionWindowHours: windowHours,
          startDate: dateRange.startDate,
          endDate: dateRange.endDate,
        }),
      ]);
      setEventData(evRes);
      setCohortData(cohRes);
      setFunnelResult(funRes.funnel);
      setSegments(funRes.segmentComparison || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load product analytics');
    } finally {
      setLoading(false);
    }
  }, [activeProduct, dateRange, steps, windowHours]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handlePreviewCsv = async (file: File) => {
    setCsvFile(file);
    const fd = new FormData();
    fd.append('file', file);
    const prev = await api.post<any>('/feedback/preview', fd);
    setHeaders(prev.headers);
  };

  const handleImportEvents = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct || !csvFile) return;
    try {
      const fd = new FormData();
      fd.append('file', csvFile);
      fd.append('productId', activeProduct.id);
      fd.append('datasetName', csvFile.name);
      fd.append('columnMapping', JSON.stringify(mapping));
      const res = await api.post<any>('/events/import', fd);
      setUploadOpen(false);
      setNotice(`Imported ${res.insertedCount} product usage events (${res.duplicateCount} duplicates skipped).`);
      loadAnalytics();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Events import failed');
    }
  };

  const availableEventNames: string[] = eventData?.eventSummary?.map((e: any) => e.eventName) ?? [];

  if (!activeProduct) return null;

  return (
    <div>
      <SectionHeader
        title="Product Usage & Funnel Analytics"
        subtitle="Explore event telemetry, construct ordered conversion funnels, and inspect cohort return activity."
        actions={
          <button
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Events CSV
          </button>
        }
      />

      {notice && <SuccessBanner message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={loadAnalytics} />}

      {loading ? (
        <LoadingState />
      ) : (
        <div className="space-y-6">
          {/* KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <KpiCard
              label="Total Product Events"
              value={eventData?.totalEvents ?? 0}
              icon={<BarChart3 className="h-4 w-4" />}
            />
            <KpiCard
              label="Unique Active Users"
              value={eventData?.uniqueUsers ?? 0}
              icon={<Users className="h-4 w-4" />}
            />
            <KpiCard
              label="Avg Events per User"
              value={eventData?.avgEventsPerUser ?? 0}
              icon={<Layers className="h-4 w-4" />}
            />
          </div>

          {/* Event Explorer */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <h2 className="mb-1 text-base font-semibold text-slate-900">Daily Event Volume & Active Users</h2>
              <p className="mb-4 text-xs text-slate-500">Processed directly from ProductEvent telemetry</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={eventData?.dailyTrend || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#64748B" />
                    <YAxis tick={{ fontSize: 11 }} stroke="#64748B" />
                    <Tooltip />
                    <Area type="monotone" dataKey="volume" name="Events" stroke="#4F46E5" fill="#E0E7FF" />
                    <Area type="monotone" dataKey="uniqueUsers" name="Unique Users" stroke="#0F172A" fill="#CBD5E1" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="lg:col-span-5">
              <h2 className="mb-1 text-base font-semibold text-slate-900">Event Explorer</h2>
              <p className="mb-3 text-xs text-slate-500">Volume, unique users, and per-user frequency</p>
              <div className="max-h-64 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-2">Event Name</th>
                      <th className="py-2 pr-2">Volume</th>
                      <th className="py-2 pr-2">Users</th>
                      <th className="py-2">Freq/User</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(eventData?.eventSummary || []).map((ev: any) => (
                      <tr key={ev.eventName}>
                        <td className="py-2 pr-2 font-mono text-[11px] text-slate-900">{ev.eventName}</td>
                        <td className="py-2 pr-2 font-medium">{ev.volume}</td>
                        <td className="py-2 pr-2">{ev.uniqueUsers}</td>
                        <td className="py-2">{ev.avgFrequencyPerUser}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          {/* Interactive Funnel Builder */}
          <Card>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Funnel Builder & Drop-off Analyzer</h2>
                <p className="text-xs text-slate-500">
                  Conversion rate = Users completing step / Users entering funnel • Drop-off = 1 - Conversion rate
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <Clock className="h-3.5 w-3.5 text-slate-500" />
                <span>Window (hours):</span>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={windowHours}
                  onChange={(e) => setWindowHours(Math.max(1, Number(e.target.value)))}
                  className="w-20 rounded border border-slate-300 px-2 py-1"
                />
              </div>
            </div>

            {/* Step Editor */}
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {steps.map((step, idx) => (
                <div
                  key={`${step}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-900"
                >
                  <span>{idx + 1}. {step}</span>
                  {steps.length > 2 && (
                    <button
                      onClick={() => setSteps(steps.filter((_, i) => i !== idx))}
                      className="text-indigo-600 hover:text-rose-700"
                      aria-label={`Remove ${step}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              ))}
              <div className="inline-flex items-center gap-1">
                <select
                  value={newStep}
                  onChange={(e) => setNewStep(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
                >
                  <option value="">+ Add step event...</option>
                  {availableEventNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
                {newStep && (
                  <button
                    onClick={() => {
                      setSteps([...steps, newStep]);
                      setNewStep('');
                    }}
                    className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {funnelResult && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">Step</th>
                      <th className="py-2 pr-3">Event</th>
                      <th className="py-2 pr-3">Users</th>
                      <th className="py-2 pr-3">Overall Conv %</th>
                      <th className="py-2 pr-3">Cumulative Drop-off %</th>
                      <th className="py-2 pr-3">Step Drop-off</th>
                      <th className="py-2">Median Time from Prev</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {funnelResult.steps.map((s: any) => (
                      <tr key={s.stepOrder}>
                        <td className="py-2.5 pr-3 font-semibold">{s.stepOrder}</td>
                        <td className="py-2.5 pr-3 font-mono text-[11px]">{s.eventName}</td>
                        <td className="py-2.5 pr-3 font-semibold">{s.usersCount}</td>
                        <td className="py-2.5 pr-3 text-emerald-700 font-medium">{s.conversionRateFromStart}%</td>
                        <td className="py-2.5 pr-3 text-rose-700 font-medium">{s.dropOffRateFromStart}%</td>
                        <td className="py-2.5 pr-3">
                          -{s.absoluteUserLossFromPrev} users ({s.stepDropOffRate}%)
                        </td>
                        <td className="py-2.5">
                          {s.medianSecondsFromPrev !== null
                            ? s.medianSecondsFromPrev >= 3600
                              ? `${(s.medianSecondsFromPrev / 3600).toFixed(1)} hrs`
                              : `${Math.round(s.medianSecondsFromPrev / 60)} min`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Cohort Analysis & Segment Comparison */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <div className="mb-3">
                <h2 className="text-base font-semibold text-slate-900">
                  Cohort Subsequent Activity Analysis
                </h2>
                <p className="text-xs text-slate-500">{cohortData?.metricDefinition}</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">First-Activity Cohort</th>
                      <th className="py-2 pr-3">Users</th>
                      {[0, 1, 2, 3, 4, 5].map((w) => (
                        <th key={w} className="py-2 pr-2">
                          Wk {w}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(cohortData?.cohorts || []).map((row: any) => (
                      <tr key={row.cohortLabel}>
                        <td className="whitespace-nowrap py-2 pr-3 font-medium text-slate-900">
                          {row.cohortLabel}
                        </td>
                        <td className="py-2 pr-3">{row.cohortSize}</td>
                        {[0, 1, 2, 3, 4, 5].map((pIdx) => {
                          const cell = row.periods.find((p: any) => p.periodIndex === pIdx);
                          return (
                            <td key={pIdx} className="py-2 pr-2">
                              {cell ? (
                                <span
                                  className="inline-block rounded px-1.5 py-0.5 font-medium"
                                  style={{
                                    backgroundColor: `rgba(79, 70, 229, ${Math.max(0.08, cell.subsequentActivityRate / 120)})`,
                                    color: cell.subsequentActivityRate > 55 ? '#fff' : '#1e293b',
                                  }}
                                >
                                  {cell.subsequentActivityRate}%
                                </span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card className="lg:col-span-5">
              <h2 className="mb-1 text-base font-semibold text-slate-900">Device Segment Comparison</h2>
              <p className="mb-4 text-xs text-slate-500">End-to-end funnel conversion by device type</p>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={segments}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="segment" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} unit="%" />
                    <Tooltip />
                    <Bar dataKey="overallConversionRate" name="Conversion %" fill="#4F46E5" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* Events CSV Modal */}
      <Modal open={uploadOpen} title="Upload Product Usage Events CSV" onClose={() => setUploadOpen(false)}>
        <form onSubmit={handleImportEvents} className="space-y-4 text-sm">
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => e.target.files?.[0] && handlePreviewCsv(e.target.files[0])}
            className="w-full text-xs"
          />
          {headers.length > 0 && (
            <div className="grid grid-cols-2 gap-3 text-xs">
              {(['userIdRef', 'eventName', 'timestamp', 'sessionId', 'productArea', 'deviceType'] as const).map(
                (field) => (
                  <div key={field}>
                    <label className="mb-1 block font-medium text-slate-700">{field}</label>
                    <select
                      value={(mapping as any)[field]}
                      onChange={(e) => setMapping({ ...mapping, [field]: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                    >
                      <option value="">-- Optional --</option>
                      {headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                )
              )}
            </div>
          )}
          <button
            type="submit"
            disabled={!csvFile}
            className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Import Usage Events
          </button>
        </form>
      </Modal>
    </div>
  );
}
