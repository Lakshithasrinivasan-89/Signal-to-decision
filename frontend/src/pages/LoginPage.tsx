import React, { useState } from 'react';
import { Activity, ArrowRight, Lock, Mail, User as UserIcon } from 'lucide-react';
import { useApp } from '../hooks/useAppContext';
import { ApiError } from '../services/api';

export function LoginPage() {
  const { login, register } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('pm@flowdesk.io');
  const [password, setPassword] = useState('FlowDeskPM!2026');
  const [name, setName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [role, setRole] = useState<'PRODUCT_MANAGER' | 'ANALYST'>('PRODUCT_MANAGER');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register({
          email,
          password,
          name,
          organizationName: orgName || undefined,
          role,
        });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoRole: 'PRODUCT_MANAGER' | 'ANALYST') => {
    setMode('login');
    setError(null);
    if (demoRole === 'PRODUCT_MANAGER') {
      setEmail('pm@flowdesk.io');
      setPassword('FlowDeskPM!2026');
    } else {
      setEmail('analyst@flowdesk.io');
      setPassword('FlowDeskAnalyst!2026');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF9F6] px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <Activity className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Signal to Decision</h1>
          <p className="mt-1 text-sm text-slate-600">
            AI-Assisted Product Intelligence & Transparent Prioritization
          </p>
        </div>

        <div className="card-surface p-6">
          <div className="mb-5 flex rounded-lg bg-slate-100 p-1 text-sm font-medium">
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`flex-1 rounded-md py-1.5 transition ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode('register')}
              className={`flex-1 rounded-md py-1.5 transition ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Full Name</label>
                  <div className="relative">
                    <UserIcon className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Organization</label>
                    <input
                      type="text"
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      placeholder="Acme SaaS"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Role</label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value as any)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="PRODUCT_MANAGER">Product Manager</option>
                      <option value="ANALYST">Analyst</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Email</label>
              <div className="relative">
                <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {loading ? 'Authenticating...' : mode === 'login' ? 'Sign In' : 'Create Workspace'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-6 border-t border-slate-200 pt-4">
            <p className="mb-2.5 text-xs font-medium text-slate-500">
              FlowDesk Demo Accounts (Synthetic Seed Data)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => fillDemo('PRODUCT_MANAGER')}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs hover:bg-indigo-50 hover:border-indigo-200"
              >
                <div className="font-semibold text-slate-900">Product Manager</div>
                <div className="text-[11px] text-slate-500">pm@flowdesk.io</div>
              </button>
              <button
                type="button"
                onClick={() => fillDemo('ANALYST')}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs hover:bg-indigo-50 hover:border-indigo-200"
              >
                <div className="font-semibold text-slate-900">Product Analyst</div>
                <div className="text-[11px] text-slate-500">analyst@flowdesk.io</div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
