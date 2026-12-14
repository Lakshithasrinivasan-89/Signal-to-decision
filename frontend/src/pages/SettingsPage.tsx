import React, { useState } from 'react';
import { Plus, Shield } from 'lucide-react';
import { useApp } from '../hooks/useAppContext';
import { api, ApiError } from '../services/api';
import { Badge, Card, SectionHeader, SuccessBanner } from '../components/ui';

export function SettingsPage() {
  const { user, products, refreshProducts, setActiveProductId } = useApp();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const created = await api.post<any>('/products', { name, description });
      setName('');
      setDescription('');
      await refreshProducts();
      setActiveProductId(created.id);
      setNotice(`Created workspace product "${created.name}".`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create product');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Workspace Settings & Methodology"
        subtitle="Manage products, role-based access control, and review mathematical assumptions."
      />

      {notice && <SuccessBanner message={notice} onClose={() => setNotice(null)} />}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center gap-2">
            <Shield className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">Account & Role Permissions</h2>
          </div>
          <div className="space-y-2 text-sm text-slate-700">
            <div>
              <strong>Name:</strong> {user?.name} ({user?.email})
            </div>
            <div>
              <strong>Organization:</strong> {user?.organizationName}
            </div>
            <div>
              <strong>Active Role:</strong>{' '}
              <Badge variant="indigo">{user?.role}</Badge>
            </div>
            <p className="pt-2 text-xs text-slate-600">
              {user?.role === 'PRODUCT_MANAGER'
                ? 'Product Managers can validate problems, save official prioritization runs, record human overrides, approve product decisions, and create/evaluate experiments.'
                : 'Analysts can upload & clean datasets, run NLP clustering, build funnels/cohorts, submit problems for review, and run exploratory sensitivity analyses.'}
            </p>
          </div>
        </Card>

        <Card>
          <h2 className="mb-3 text-base font-semibold text-slate-900">Create New Product Workspace</h2>
          <form onSubmit={handleCreateProduct} className="space-y-3 text-sm">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Product Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., FlowDesk Mobile"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Real customer feedback and event stream"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Product ({products.length} active)
            </button>
          </form>
        </Card>
      </div>

      <Card>
        <h2 className="mb-2 text-base font-semibold text-slate-900">
          Documented Statistical & Prioritization Assumptions
        </h2>
        <ul className="list-disc space-y-1.5 pl-5 text-xs text-slate-700">
          <li>
            <strong>NLP Clustering:</strong> Uses SentenceTransformers when enabled or deterministic TF-IDF + TruncatedSVD LSA embeddings with Silhouette-tuned K-Means / HDBSCAN. Cluster confidence is mean member cosine similarity to centroid.
          </li>
          <li>
            <strong>Funnel Conversion:</strong> Sequential ordered matching within the configured conversion window; step conversion = users completing step / users entering funnel; drop-off = 1 - conversion rate.
          </li>
          <li>
            <strong>Cohort Analysis:</strong> Explicitly defined as Subsequent Activity Rate (% of first-activity-week cohort recording at least one event in week N).
          </li>
          <li>
            <strong>Prioritization Formula:</strong> Weighted linear combination of normalized Impact, Frequency (default logarithmic scaling over distinct affected users), Confidence, and inverse Effort (100 - Effort), with weights constrained to 100%.
          </li>
          <li>
            <strong>A/B Hypothesis Testing:</strong> Two-proportion z-test with pooled standard error and 95% Wald confidence intervals; statistical significance is withheld unless n ≥ 30 and ≥ 5 successes/failures per arm.
          </li>
        </ul>
      </Card>
    </div>
  );
}
