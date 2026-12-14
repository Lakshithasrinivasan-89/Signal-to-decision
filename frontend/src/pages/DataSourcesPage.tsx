import React, { useCallback, useEffect, useState } from 'react';
import { Download, Eye, FileText, RefreshCw, Sparkles, Trash2, Upload } from 'lucide-react';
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

export function DataSourcesPage() {
  const { activeProduct, user } = useApp();
  const [datasets, setDatasets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [uploadType, setUploadType] = useState<'FEEDBACK' | 'EVENTS' | 'INTERVIEWS' | 'EXPERIMENTS'>('INTERVIEWS');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const [inspectedDataset, setInspectedDataset] = useState<any | null>(null);
  const [reportMarkdown, setReportMarkdown] = useState<string | null>(null);

  const isPm = user?.role === 'PRODUCT_MANAGER';

  const loadDatasets = useCallback(async () => {
    if (!activeProduct) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<any[]>(`/datasets?productId=${activeProduct.id}`);
      setDatasets(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load datasets');
    } finally {
      setLoading(false);
    }
  }, [activeProduct]);

  useEffect(() => {
    loadDatasets();
  }, [loadDatasets]);

  const handleQuickUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct || !file) return;
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('productId', activeProduct.id);
      fd.append('datasetName', file.name);

      if (uploadType === 'FEEDBACK') {
        fd.append(
          'columnMapping',
          JSON.stringify({
            userIdRef: 'user_id',
            text: 'text',
            date: 'date',
            source: 'source',
            rating: 'rating',
            productArea: 'product_area',
          })
        );
        const res = await api.post<any>('/feedback/import', fd);
        setNotice(`Imported ${res.insertedCount} feedback records (${res.duplicateCount} duplicates, ${res.errorCount} validation errors).`);
      } else if (uploadType === 'EVENTS') {
        fd.append(
          'columnMapping',
          JSON.stringify({
            userIdRef: 'user_id',
            eventName: 'event_name',
            timestamp: 'timestamp',
            sessionId: 'session_id',
            productArea: 'product_area',
            deviceType: 'device_type',
          })
        );
        const res = await api.post<any>('/events/import', fd);
        setNotice(`Imported ${res.insertedCount} usage events (${res.duplicateCount} duplicates).`);
      } else {
        fd.append('type', uploadType);
        const res = await api.post<any>('/datasets/import', fd);
        setNotice(`Imported ${res.rowsProcessed} ${uploadType.toLowerCase()} records.`);
      }

      setFile(null);
      loadDatasets();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Dataset import failed');
    } finally {
      setUploading(false);
    }
  };

  const handleCleanAndValidate = async (id: string) => {
    const res = await api.post<any>(`/datasets/${id}/clean`);
    setNotice(`Cleaned & validated dataset: ${res.validFound} valid rows, ${res.duplicatesFound} duplicates flagged.`);
    loadDatasets();
  };

  const handleReprocess = async (id: string) => {
    const res = await api.post<any>(`/datasets/${id}/reprocess`);
    setNotice(`Reprocessed dataset (${res.reprocessedFeedbackCount} feedback rows normalized).`);
    loadDatasets();
  };

  const handleInspect = async (id: string) => {
    const detail = await api.get<any>(`/datasets/${id}`);
    setInspectedDataset(detail);
  };

  const handleDelete = async (id: string) => {
    await api.delete(`/datasets/${id}`);
    setNotice('Dataset and associated records removed.');
    loadDatasets();
  };

  const handleGenerateReport = async () => {
    if (!activeProduct) return;
    const res = await api.get<{ markdown: string }>(`/analytics/report?productId=${activeProduct.id}`);
    setReportMarkdown(res.markdown);
  };

  if (!activeProduct) return null;

  return (
    <div>
      <SectionHeader
        title={isPm ? 'Data Sources & Governance' : 'Data Cleaning, Validation & Sources'}
        subtitle={
          isPm
            ? 'Manage uploaded product datasets, inspect ingestion quality, and govern data lifecycle.'
            : 'Upload CSV datasets, clean & deduplicate records, inspect validation errors, and generate analytical reports.'
        }
        actions={
          <button
            onClick={handleGenerateReport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
          >
            <FileText className="h-3.5 w-3.5" />
            Generate Analytical Report
          </button>
        }
      />

      {notice && <SuccessBanner message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={loadDatasets} />}

      <div className="space-y-6">
        <Card>
          <h2 className="mb-2 text-base font-semibold text-slate-900">Import CSV Dataset</h2>
          <p className="mb-4 text-xs text-slate-500">
            Supports User Feedback, Product Usage Events, Interview Observations, and Experiment Results CSVs.
          </p>
          <form onSubmit={handleQuickUpload} className="flex flex-wrap items-center gap-3 text-xs">
            <select
              value={uploadType}
              onChange={(e) => setUploadType(e.target.value as any)}
              className="rounded-lg border border-slate-300 px-3 py-2"
            >
              <option value="FEEDBACK">User Feedback CSV</option>
              <option value="EVENTS">Product Usage Events CSV</option>
              <option value="INTERVIEWS">Interview Observations CSV</option>
              <option value="EXPERIMENTS">Experiment Results CSV</option>
            </select>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="text-xs"
            />
            <button
              type="submit"
              disabled={!file || uploading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {uploading ? 'Processing...' : 'Upload & Import'}
            </button>
          </form>
        </Card>

        {loading ? (
          <LoadingState />
        ) : (
          <Card>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Dataset Inventory & Quality</h2>
              {!isPm && (
                <span className="text-xs text-slate-500">
                  Analyst view: Clean, validate & inspect datasets (dataset deletion restricted to Product Managers)
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3">Dataset</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Origin</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Valid / Dup / Err</th>
                    <th className="py-2 pr-3">Uploaded By</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {datasets.map((ds) => (
                    <tr key={ds.id}>
                      <td className="py-3 pr-3">
                        <div className="font-medium text-slate-900">{ds.name}</div>
                        <div className="text-[11px] text-slate-500">{ds.fileName}</div>
                      </td>
                      <td className="py-3 pr-3">
                        <Badge>{ds.type}</Badge>
                      </td>
                      <td className="py-3 pr-3">
                        <Badge variant={ds.isSynthetic ? 'indigo' : 'success'}>
                          {ds.isSynthetic ? 'Synthetic Demo' : 'User Upload'}
                        </Badge>
                      </td>
                      <td className="py-3 pr-3">
                        <Badge variant={ds.status === 'COMPLETED' ? 'success' : 'warning'}>
                          {ds.status} ({ds.progress}%)
                        </Badge>
                      </td>
                      <td className="py-3 pr-3">
                        <span className="font-medium text-emerald-700">{ds.validCount}</span> /{' '}
                        <span className="text-amber-700">{ds.duplicateCount}</span> /{' '}
                        <span className="text-rose-700">{ds.errorCount}</span>
                      </td>
                      <td className="py-3 pr-3 text-slate-600">{ds.uploadedBy?.name}</td>
                      <td className="py-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => handleInspect(ds.id)}
                            title="Inspect validation errors & schema mapping"
                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => handleCleanAndValidate(ds.id)}
                            title="Clean text & deduplicate dataset"
                            className="rounded border border-indigo-200 bg-indigo-50 p-1.5 text-indigo-700 hover:bg-indigo-100"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => handleReprocess(ds.id)}
                            title="Reprocess NLP sentiment"
                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                          {isPm && (
                            <button
                              onClick={() => handleDelete(ds.id)}
                              title="Delete dataset (PM only)"
                              className="rounded border border-slate-200 p-1.5 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>

      {/* Dataset Inspector Modal */}
      <Modal
        open={Boolean(inspectedDataset)}
        title={`Dataset Quality Inspection: ${inspectedDataset?.name}`}
        onClose={() => setInspectedDataset(null)}
      >
        {inspectedDataset && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3">
              <div>
                <div className="text-slate-500">Total Rows</div>
                <div className="font-semibold text-slate-900">{inspectedDataset.rowCount}</div>
              </div>
              <div>
                <div className="text-slate-500">Duplicates</div>
                <div className="font-semibold text-amber-700">{inspectedDataset.duplicateCount}</div>
              </div>
              <div>
                <div className="text-slate-500">Validation Errors</div>
                <div className="font-semibold text-rose-700">{inspectedDataset.errorCount}</div>
              </div>
            </div>

            {inspectedDataset.columnMapping && (
              <div>
                <h4 className="mb-1 font-semibold text-slate-800">Column Mapping</h4>
                <pre className="rounded bg-slate-50 p-2 text-[11px]">
                  {JSON.stringify(inspectedDataset.columnMapping, null, 2)}
                </pre>
              </div>
            )}

            <div>
              <h4 className="mb-1 font-semibold text-slate-800">Validation Errors</h4>
              {Array.isArray(inspectedDataset.validationErrors) &&
              inspectedDataset.validationErrors.length > 0 ? (
                <ul className="max-h-48 space-y-1 overflow-y-auto rounded border border-rose-200 bg-rose-50 p-2 text-rose-900">
                  {inspectedDataset.validationErrors.map((err: any, i: number) => (
                    <li key={i}>
                      Row {err.rowNumber} ({err.field}): {err.message}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-500">Zero row-level validation errors recorded.</p>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Analytical Report Modal */}
      <Modal
        open={Boolean(reportMarkdown)}
        title="Analytical Summary Report"
        onClose={() => setReportMarkdown(null)}
      >
        {reportMarkdown && (
          <div className="space-y-3">
            <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-800">
              {reportMarkdown}
            </pre>
            <button
              onClick={() => {
                const blob = new Blob([reportMarkdown], { type: 'text/markdown;charset=utf-8' });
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
