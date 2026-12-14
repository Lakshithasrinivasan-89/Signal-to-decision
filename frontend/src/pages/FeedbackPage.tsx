import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  GitMerge,
  Scissors,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import {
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

export function FeedbackPage() {
  const { activeProduct } = useApp();
  const [clusters, setClusters] = useState<any[]>([]);
  const [totalFeedback, setTotalFeedback] = useState(0);
  const [feedbackItems, setFeedbackItems] = useState<any[]>([]);
  const [sentimentDist, setSentimentDist] = useState({ POSITIVE: 0, NEUTRAL: 0, NEGATIVE: 0 });
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });

  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [sentimentFilter, setSentimentFilter] = useState('');
  const [selectedClusterId, setSelectedClusterId] = useState('');

  // Modals
  const [uploadOpen, setUploadOpen] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<{ headers: string[]; totalRows: number; previewRows: any[] } | null>(null);
  const [mapping, setMapping] = useState({
    userIdRef: 'user_id',
    text: 'text',
    date: 'date',
    source: 'source',
    rating: 'rating',
    productArea: 'product_area',
  });
  const [importing, setImporting] = useState(false);

  const [inspectItem, setInspectItem] = useState<any | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSelected, setMergeSelected] = useState<string[]>([]);
  const [mergeTitle, setMergeTitle] = useState('');

  const [splitTarget, setSplitTarget] = useState<any | null>(null);
  const [splitKeywords, setSplitKeywords] = useState('');
  const [splitNewTitle, setSplitNewTitle] = useState('');

  const loadData = useCallback(async () => {
    if (!activeProduct) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        productId: activeProduct.id,
        page: String(pagination.page),
        pageSize: '12',
      });
      if (search) params.set('search', search);
      if (sourceFilter) params.set('source', sourceFilter);
      if (sentimentFilter) params.set('sentiment', sentimentFilter);
      if (selectedClusterId) params.set('clusterId', selectedClusterId);

      const [clusterRes, fbRes] = await Promise.all([
        api.get<{ totalFeedback: number; clusters: any[] }>(`/feedback/clusters?productId=${activeProduct.id}`),
        api.get<{ items: any[]; pagination: any; sentimentDistribution: any }>(`/feedback?${params}`),
      ]);
      setClusters(clusterRes.clusters);
      setTotalFeedback(clusterRes.totalFeedback);
      setFeedbackItems(fbRes.items);
      setPagination(fbRes.pagination);
      setSentimentDist(fbRes.sentimentDistribution);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load feedback');
    } finally {
      setLoading(false);
    }
  }, [activeProduct, pagination.page, search, sourceFilter, sentimentFilter, selectedClusterId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleFileSelect = async (file: File) => {
    setCsvFile(file);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const prev = await api.post<any>('/feedback/preview', fd);
      setPreview(prev);
      const findCol = (candidates: string[]) =>
        prev.headers.find((h: string) => candidates.includes(h.toLowerCase())) || prev.headers[0] || '';
      setMapping({
        userIdRef: findCol(['user_id', 'userid', 'user']),
        text: findCol(['text', 'feedback', 'feedback_text', 'comment']),
        date: findCol(['date', 'created_at', 'timestamp']),
        source: findCol(['source', 'channel']),
        rating: findCol(['rating', 'score']),
        productArea: findCol(['product_area', 'area', 'category']),
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to preview CSV');
    }
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct || !csvFile) return;
    setImporting(true);
    try {
      const fd = new FormData();
      fd.append('file', csvFile);
      fd.append('productId', activeProduct.id);
      fd.append('datasetName', csvFile.name);
      fd.append('columnMapping', JSON.stringify(mapping));
      const res = await api.post<any>('/feedback/import', fd);
      setUploadOpen(false);
      setPreview(null);
      setCsvFile(null);
      setNotice(
        `Imported ${res.insertedCount} feedback rows (${res.duplicateCount} duplicates skipped, ${res.errorCount} validation errors).`
      );
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'CSV import failed');
    } finally {
      setImporting(false);
    }
  };

  const handleRunClustering = async () => {
    if (!activeProduct) return;
    setAnalyzing(true);
    setError(null);
    try {
      const res = await api.post<any>('/feedback/clusters/analyze', {
        productId: activeProduct.id,
        algorithm: 'auto',
      });
      setNotice(
        `NLP pipeline grouped ${res.totalAnalyzed} records into ${res.clusterCount} clusters (${res.embeddingModel}, ${res.clusteringAlgorithm}${res.silhouetteScore ? `, silhouette=${res.silhouetteScore}` : ''}).`
      );
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Clustering failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleRenameCluster = async (cluster: any) => {
    const nextTitle = window.prompt('Rename cluster:', cluster.title);
    if (!nextTitle || nextTitle.trim() === cluster.title) return;
    await api.patch(`/feedback/clusters/${cluster.id}`, { title: nextTitle.trim() });
    setNotice(`Renamed cluster to "${nextTitle.trim()}".`);
    loadData();
  };

  const handleMarkIrrelevant = async (cluster: any) => {
    await api.patch(`/feedback/clusters/${cluster.id}`, { isIrrelevant: true });
    setNotice(`Marked "${cluster.title}" as irrelevant.`);
    loadData();
  };

  const handleMerge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct || mergeSelected.length < 2) return;
    await api.post('/feedback/clusters/merge', {
      productId: activeProduct.id,
      sourceClusterIds: mergeSelected,
      newTitle: mergeTitle,
    });
    setMergeOpen(false);
    setMergeSelected([]);
    setMergeTitle('');
    setNotice('Merged selected clusters.');
    loadData();
  };

  const handleSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!splitTarget) return;
    try {
      await api.post(`/feedback/clusters/${splitTarget.id}/split`, {
        splitKeywords: splitKeywords.split(',').map((s) => s.trim()).filter(Boolean),
        newClusterTitle: splitNewTitle,
      });
      setSplitTarget(null);
      setSplitKeywords('');
      setSplitNewTitle('');
      setNotice('Split cluster successfully.');
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Split failed');
    }
  };

  if (!activeProduct) return null;

  return (
    <div>
      <SectionHeader
        title="Feedback Intelligence"
        subtitle="Ingest multi-channel feedback CSVs, clean & deduplicate records, and cluster user themes with NLP."
        actions={
          <>
            <button
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload CSV
            </button>
            <button
              onClick={() => setMergeOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <GitMerge className="h-3.5 w-3.5" />
              Merge Clusters
            </button>
            <a
              href={`/api/feedback/clusters/export?productId=${activeProduct.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export Clusters
            </a>
            <button
              onClick={handleRunClustering}
              disabled={analyzing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {analyzing ? 'Running NLP Pipeline...' : 'Run NLP Clustering'}
            </button>
          </>
        }
      />

      {notice && <SuccessBanner message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={loadData} />}

      {loading ? (
        <LoadingState />
      ) : (
        <div className="space-y-6">
          {/* Summary Strip */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Card className="p-4">
              <div className="text-xs font-medium text-slate-500">Total Feedback Analyzed</div>
              <div className="mt-1 text-2xl font-semibold text-slate-900">{totalFeedback}</div>
              <div className="mt-1 text-xs text-slate-500">{clusters.length} active clusters</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs font-medium text-slate-500">Sentiment Distribution</div>
              <div className="mt-2 flex gap-2 text-xs">
                <Badge variant="danger">Negative: {sentimentDist.NEGATIVE}</Badge>
                <Badge variant="neutral">Neutral: {sentimentDist.NEUTRAL}</Badge>
                <Badge variant="success">Positive: {sentimentDist.POSITIVE}</Badge>
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs font-medium text-slate-500">Cluster Comparison</div>
              <div className="mt-2 h-24 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={clusters.slice(0, 5)}>
                    <XAxis dataKey="title" hide />
                    <YAxis hide />
                    <Tooltip />
                    <Bar dataKey="size" fill="#4F46E5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Cluster Cards */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Feedback Clusters</h2>
              {selectedClusterId && (
                <button
                  onClick={() => setSelectedClusterId('')}
                  className="text-xs font-medium text-indigo-600 hover:underline"
                >
                  Clear cluster filter
                </button>
              )}
            </div>
            {clusters.length === 0 ? (
              <EmptyState
                title="No clusters generated yet"
                description="Upload feedback CSV records and click 'Run NLP Clustering' to group similar comments."
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {clusters.map((cl) => (
                  <Card
                    key={cl.id}
                    className={selectedClusterId === cl.id ? 'ring-2 ring-indigo-500' : ''}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-slate-900">{cl.title}</h3>
                          {cl.aiGenerated && <AiBadge label="NLP Cluster" />}
                          <Badge
                            variant={
                              cl.trendDirection === 'UP'
                                ? 'danger'
                                : cl.trendDirection === 'DOWN'
                                  ? 'success'
                                  : 'neutral'
                            }
                          >
                            Trend: {cl.trendDirection}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          {cl.size} records ({cl.percentageOfTotal}% of total) • Confidence:{' '}
                          <strong>{cl.confidence}%</strong> • Avg sentiment: {cl.avgSentiment}
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleRenameCluster(cl)}
                          title="Rename cluster"
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Tag className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => setSplitTarget(cl)}
                          title="Split cluster"
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Scissors className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleMarkIrrelevant(cl)}
                          title="Mark irrelevant"
                          className="rounded p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {(cl.keywords || []).map((kw: string) => (
                        <span
                          key={kw}
                          className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                        >
                          #{kw}
                        </span>
                      ))}
                    </div>

                    <div className="mt-3 space-y-1.5 rounded-lg bg-slate-50 p-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Representative User Comments
                      </div>
                      {(cl.representativeFeedback || []).slice(0, 3).map((rep: any) => (
                        <p key={rep.id} className="text-xs text-slate-700">
                          “{rep.text}”{' '}
                          <span className="text-[11px] text-slate-400">({rep.source})</span>
                        </p>
                      ))}
                    </div>

                    <div className="mt-3 flex items-center justify-between text-xs">
                      <div className="text-slate-500">
                        Linked features:{' '}
                        {cl.relatedFeatures?.length
                          ? cl.relatedFeatures.map((f: any) => f.title).join(', ')
                          : 'None linked yet'}
                      </div>
                      <button
                        onClick={() =>
                          setSelectedClusterId(selectedClusterId === cl.id ? '' : cl.id)
                        }
                        className="font-medium text-indigo-600 hover:underline"
                      >
                        {selectedClusterId === cl.id ? 'Showing records' : 'Inspect feedback →'}
                      </button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>

          {/* Individual Feedback Table */}
          <Card>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Feedback Records ({pagination.total})
              </h2>
              <div className="flex flex-wrap gap-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPagination((p) => ({ ...p, page: 1 }));
                    }}
                    placeholder="Search feedback text..."
                    className="rounded-lg border border-slate-200 py-1.5 pl-8 pr-3 text-xs"
                  />
                </div>
                <select
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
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
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                >
                  <option value="">All Sentiments</option>
                  <option value="NEGATIVE">Negative</option>
                  <option value="NEUTRAL">Neutral</option>
                  <option value="POSITIVE">Positive</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Source</th>
                    <th className="py-2 pr-3">Area</th>
                    <th className="py-2 pr-3">Feedback</th>
                    <th className="py-2 pr-3">Sentiment</th>
                    <th className="py-2">Origin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {feedbackItems.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => setInspectItem(item)}
                      className="cursor-pointer hover:bg-slate-50"
                    >
                      <td className="whitespace-nowrap py-2.5 pr-3 text-slate-500">
                        {new Date(item.date).toLocaleDateString()}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-3">{item.source}</td>
                      <td className="whitespace-nowrap py-2.5 pr-3">{item.productArea}</td>
                      <td className="max-w-md truncate py-2.5 pr-3 text-slate-900">{item.text}</td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          variant={
                            item.sentimentLabel === 'NEGATIVE'
                              ? 'danger'
                              : item.sentimentLabel === 'POSITIVE'
                                ? 'success'
                                : 'neutral'
                          }
                        >
                          {item.sentimentLabel} ({item.sentimentScore})
                        </Badge>
                      </td>
                      <td className="py-2.5">
                        <Badge variant={item.isSynthetic ? 'indigo' : 'success'}>
                          {item.isSynthetic ? 'Synthetic' : 'Uploaded'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {pagination.page} of {pagination.totalPages || 1}
              </span>
              <div className="flex gap-2">
                <button
                  disabled={pagination.page <= 1}
                  onClick={() => setPagination((p) => ({ ...p, page: p.page - 1 }))}
                  className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPagination((p) => ({ ...p, page: p.page + 1 }))}
                  className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* CSV Upload Modal */}
      <Modal open={uploadOpen} title="Upload & Map Feedback CSV" onClose={() => setUploadOpen(false)}>
        <form onSubmit={handleImportCsv} className="space-y-4 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Select CSV File</label>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
              className="w-full text-xs"
            />
          </div>

          {preview && (
            <>
              <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                Detected <strong>{preview.totalRows}</strong> rows and columns:{' '}
                {preview.headers.join(', ')}
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                {(['userIdRef', 'text', 'date', 'source', 'rating', 'productArea'] as const).map((field) => (
                  <div key={field}>
                    <label className="mb-1 block font-medium text-slate-700">{field}</label>
                    <select
                      value={(mapping as any)[field]}
                      onChange={(e) => setMapping({ ...mapping, [field]: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-2 py-1.5"
                    >
                      <option value="">-- Optional / None --</option>
                      {preview.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                disabled={importing}
                className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                {importing ? 'Validating & Importing...' : 'Validate, Deduplicate & Import'}
              </button>
            </>
          )}
        </form>
      </Modal>

      {/* Merge Modal */}
      <Modal open={mergeOpen} title="Merge Feedback Clusters" onClose={() => setMergeOpen(false)}>
        <form onSubmit={handleMerge} className="space-y-4 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">New Merged Title</label>
            <input
              type="text"
              required
              value={mergeTitle}
              onChange={(e) => setMergeTitle(e.target.value)}
              placeholder="e.g., Onboarding & First-Run Friction"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">Select 2+ Clusters</label>
            {clusters.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={mergeSelected.includes(c.id)}
                  onChange={(e) =>
                    setMergeSelected((prev) =>
                      e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id)
                    )
                  }
                />
                <span>
                  {c.title} ({c.size} records)
                </span>
              </label>
            ))}
          </div>
          <button
            type="submit"
            disabled={mergeSelected.length < 2}
            className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Merge Selected Clusters
          </button>
        </form>
      </Modal>

      {/* Split Modal */}
      <Modal open={Boolean(splitTarget)} title="Split Cluster by Keywords" onClose={() => setSplitTarget(null)}>
        <form onSubmit={handleSplit} className="space-y-4 text-sm">
          <p className="text-xs text-slate-600">
            Splitting from: <strong>{splitTarget?.title}</strong>
          </p>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">New Cluster Title</label>
            <input
              type="text"
              required
              value={splitNewTitle}
              onChange={(e) => setSplitNewTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Match Keywords (comma-separated)
            </label>
            <input
              type="text"
              required
              value={splitKeywords}
              onChange={(e) => setSplitKeywords(e.target.value)}
              placeholder="e.g., template, checklist"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white">
            Split Cluster
          </button>
        </form>
      </Modal>

      {/* Feedback Inspection Modal */}
      <Modal open={Boolean(inspectItem)} title="Feedback Record Details" onClose={() => setInspectItem(null)}>
        {inspectItem && (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge>{inspectItem.source}</Badge>
              <Badge>{inspectItem.productArea}</Badge>
              <Badge variant={inspectItem.isSynthetic ? 'indigo' : 'success'}>
                {inspectItem.isSynthetic ? 'Synthetic Demo' : 'Real Upload'}
              </Badge>
            </div>
            <p className="rounded-lg bg-slate-50 p-3 text-slate-900">{inspectItem.text}</p>
            <div className="text-xs text-slate-500">
              User ID: {inspectItem.userIdRef} • Date: {new Date(inspectItem.date).toLocaleString()} • Sentiment:{' '}
              {inspectItem.sentimentLabel} ({inspectItem.sentimentScore})
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
