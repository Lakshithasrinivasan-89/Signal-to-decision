import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpenCheck,
  Database,
  FlaskConical,
  LayoutDashboard,
  Lightbulb,
  ListOrdered,
  LogOut,
  Menu,
  MessageSquareText,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { useApp } from '../hooks/useAppContext';
import { api } from '../services/api';
import { Badge, Modal, SyntheticBanner } from '../components/ui';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, pmOnlyWrite: false },
  { to: '/feedback', label: 'Feedback Intelligence', icon: MessageSquareText, pmOnlyWrite: false },
  { to: '/analytics', label: 'Product Analytics', icon: BarChart3, pmOnlyWrite: false },
  { to: '/problems', label: 'Problem Discovery', icon: Lightbulb, pmOnlyWrite: false },
  { to: '/prioritization', label: 'Feature Prioritization', icon: ListOrdered, pmOnlyWrite: true },
  { to: '/decisions', label: 'Decision Log', icon: BookOpenCheck, pmOnlyWrite: true },
  { to: '/experiments', label: 'Experiments', icon: FlaskConical, pmOnlyWrite: true },
  { to: '/data-sources', label: 'Data Sources', icon: Database, pmOnlyWrite: false },
  { to: '/settings', label: 'Settings', icon: Settings, pmOnlyWrite: false },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, products, activeProduct, setActiveProductId, dateRange, setDateRangePreset, logout } = useApp();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct || !searchQuery.trim()) return;
    const res = await api.get<any>(`/search?productId=${activeProduct.id}&q=${encodeURIComponent(searchQuery)}`);
    setSearchResults(res);
  };

  const openNotifications = async () => {
    setNotifOpen(true);
    if (activeProduct) {
      const logs = await api.get<any[]>(`/audit?productId=${activeProduct.id}`);
      setAuditLogs(logs);
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between border-r border-slate-200 bg-white px-3 py-4">
      <div>
        <div className="mb-6 flex items-center gap-2.5 px-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Activity className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-slate-900">Signal to Decision</div>
            <div className="text-[11px] text-slate-500">Product Intelligence</div>
          </div>
        </div>

        <nav className="space-y-1" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="flex-1">{item.label}</span>
                {user?.role === 'ANALYST' && item.pmOnlyWrite && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                    View
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 pt-3">
        <div className="rounded-lg bg-slate-50 px-3 py-2.5">
          <div className="text-xs font-medium text-slate-900">{user?.name}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">{user?.organizationName}</div>
          <div className="mt-1.5">
            <Badge variant={user?.role === 'PRODUCT_MANAGER' ? 'indigo' : 'neutral'}>
              {user?.role === 'PRODUCT_MANAGER' ? 'Product Manager' : 'Analyst'}
            </Badge>
          </div>
        </div>
        <button
          onClick={logout}
          className="mt-2 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#FAF9F6]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="w-64">{sidebarContent}</div>
          <div className="flex-1 bg-slate-900/30" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-700 lg:hidden"
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>

            <label className="sr-only" htmlFor="product-selector">
              Select Product
            </label>
            <select
              id="product-selector"
              value={activeProduct?.id || ''}
              onChange={(e) => setActiveProductId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-900"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.isDemo ? '(Demo)' : ''}
                </option>
              ))}
            </select>

            <label className="sr-only" htmlFor="date-range-selector">
              Global Date Range
            </label>
            <select
              id="date-range-selector"
              value={dateRange.preset}
              onChange={(e) => setDateRangePreset(e.target.value as any)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700"
            >
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="60d">Last 60 days</option>
              <option value="all">All time</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant={user?.role === 'PRODUCT_MANAGER' ? 'indigo' : 'warning'} className="hidden md:inline-flex">
              {user?.role === 'PRODUCT_MANAGER' ? 'PM Decision Cockpit' : 'Analyst Signal & Data Lab'}
            </Badge>
            <button
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
            >
              <Search className="h-4 w-4" />
              <span className="hidden sm:inline">Search workspace...</span>
            </button>

            <button
              onClick={openNotifications}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Activity notifications"
            >
              <Bell className="h-4 w-4" />
            </button>

            <button
              onClick={() => navigate('/settings')}
              className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white">
                {user?.name?.charAt(0).toUpperCase()}
              </span>
              <span className="hidden md:inline">{user?.name}</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          <SyntheticBanner isDemo={activeProduct?.isDemo} />
          {children}
        </main>
      </div>

      {/* Global Search Modal */}
      <Modal open={searchOpen} title="Global Workspace Search" onClose={() => setSearchOpen(false)}>
        <form onSubmit={handleSearch} className="flex gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search feedback, problems, features, or decisions..."
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            autoFocus
          />
          <button
            type="submit"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Search
          </button>
        </form>
        {searchResults && (
          <div className="mt-4 space-y-4 text-sm">
            {(['problems', 'features', 'decisions', 'feedback'] as const).map((group) => (
              <div key={group}>
                <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {group} ({searchResults[group]?.length || 0})
                </h4>
                {searchResults[group]?.length === 0 ? (
                  <p className="text-xs text-slate-400">No matches</p>
                ) : (
                  <ul className="space-y-1">
                    {searchResults[group].map((item: any) => (
                      <li
                        key={item.id}
                        onClick={() => {
                          setSearchOpen(false);
                          navigate(
                            group === 'problems'
                              ? '/problems'
                              : group === 'features'
                                ? '/prioritization'
                                : group === 'decisions'
                                  ? `/decisions/${item.id}`
                                  : '/feedback'
                          );
                        }}
                        className="cursor-pointer rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50"
                      >
                        {item.title || item.text}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Activity Notifications Modal */}
      <Modal open={notifOpen} title="Recent Audit & Activity Feed" onClose={() => setNotifOpen(false)}>
        {auditLogs.length === 0 ? (
          <p className="text-sm text-slate-500">No recent audit activity recorded.</p>
        ) : (
          <ul className="space-y-2">
            {auditLogs.map((log) => (
              <li key={log.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-900">{log.action}</span>
                  <span className="text-xs text-slate-500">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  {log.user?.name} ({log.user?.role}) • {log.entityType}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  );
}
