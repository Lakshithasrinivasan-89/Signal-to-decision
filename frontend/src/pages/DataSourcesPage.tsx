import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Trash2, Upload } from 'lucide-react';
import { useApp } from '../hooks/useAppContext';
import { api, ApiError } from '../services/api';
import {
  Badge,
  Card,
  ErrorState,
  LoadingState,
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
        setNotice(`Imported ${res.insertedCount} feedback records (${res.duplicateCount} duplicates).`);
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
        setNotice(`Imported ${res.insertedCount} usage events.`);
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

  const handleReprocess = async (id: string) => {
    const res = await api.post<any>(`/datasets/${id}/reprocess`);
    setNotice(`Reprocessed dataset (${res.reprocessedFeedbackCount} feedback rows normalized).`);
    loadDatasets();
  };

  const handleDelete = async (id: string) => {
    await api.delete(`/datasets/${id}`);
    setNotice('Dataset and associated records removed.');
    loadDatasets();
  };

  if (!activeProduct) return null;

  return (
    <div>
      <SectionHeader
        title="Data Sources & Ingestion"
        subtitle="Manage uploaded feedback, product usage events, interview notes, and experiment CSVs."
      />

      {notice && <SuccessBanner message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={loadDatasets} />}

      <div className="space-y-6">
        <Card>
          <h2 className="mb-2 text-base font-semibold text-slate-900">Import CSV Dataset</h2>
          <p className="mb-4 text-xs text-slate-500">
            For custom column mapping on feedback or events, you can also use the interactive CSV mappers on Feedback Intelligence and Product Analytics.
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
            <h2 className="mb-4 text-base font-semibold text-slate-900">Upload History</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3">Dataset</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Origin</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Counts (Valid / Dup / Err)</th>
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
                        {ds.validCount} / {ds.duplicateCount} / {ds.errorCount}
                      </td>
                      <td className="py-3 pr-3 text-slate-600">{ds.uploadedBy?.name}</td>
                      <td className="py-3">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleReprocess(ds.id)}
                            title="Reprocess NLP cleaning & sentiment"
                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                          {user?.role === 'PRODUCT_MANAGER' && (
                            <button
                              onClick={() => handleDelete(ds.id)}
                              title="Delete dataset"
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
    </div>
  );
}
