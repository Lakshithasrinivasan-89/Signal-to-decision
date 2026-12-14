import React from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2, Sparkles, X } from 'lucide-react';

export function Card({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={`card-surface p-5 ${className}`}>{children}</div>;
}

export function SectionHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const BADGE_STYLES: Record<string, string> = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-rose-50 text-rose-700 border-rose-200',
};

export function Badge({
  children,
  variant = 'neutral',
  className = '',
}: {
  children: React.ReactNode;
  variant?: keyof typeof BADGE_STYLES;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${BADGE_STYLES[variant] || BADGE_STYLES.neutral} ${className}`}
    >
      {children}
    </span>
  );
}

export function AiBadge({ label = 'AI-Generated' }: { label?: string }) {
  return (
    <Badge variant="indigo">
      <Sparkles className="h-3 w-3" />
      {label}
    </Badge>
  );
}

export function KpiCard({
  label,
  value,
  deltaPct,
  helper,
  icon,
}: {
  label: string;
  value: string | number;
  deltaPct?: number | null;
  helper?: string;
  icon?: React.ReactNode;
}) {
  return (
    <Card className="flex flex-col justify-between p-4">
      <div className="flex items-center justify-between text-xs font-medium text-slate-500">
        <span>{label}</span>
        {icon && <span className="text-indigo-600">{icon}</span>}
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="text-2xl font-semibold tracking-tight text-slate-900">{value}</span>
        {deltaPct !== undefined && deltaPct !== null && (
          <span
            className={`text-xs font-medium ${
              deltaPct > 0 ? 'text-emerald-700' : deltaPct < 0 ? 'text-rose-700' : 'text-slate-500'
            }`}
          >
            {deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`} vs prior period
          </span>
        )}
      </div>
      {helper && <p className="mt-1 text-xs text-slate-500">{helper}</p>}
    </Card>
  );
}

export function LoadingState({ message = 'Loading product intelligence data...' }: { message?: string }) {
  return (
    <div className="card-surface flex flex-col items-center justify-center gap-3 py-14 text-slate-500">
      <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
      <p className="text-sm font-medium">{message}</p>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900">
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
        <div className="flex-1">
          <p className="text-sm font-medium">Unable to load data</p>
          <p className="mt-1 text-sm text-rose-800">{message}</p>
        </div>
        {onRetry && (
          <button
            onClick={onRetry}
            className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100"
          >
            Retry
          </button>
        )}
      </div>
    </div>
  );
}

export function SuccessBanner({ message, onClose }: { message: string; onClose?: () => void }) {
  return (
    <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
      <div className="flex items-center gap-2">
        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
        <span>{message}</span>
      </div>
      {onClose && (
        <button onClick={onClose} className="text-emerald-700 hover:text-emerald-900" aria-label="Dismiss">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="card-surface flex flex-col items-center justify-center px-6 py-12 text-center">
      <Info className="h-8 w-8 text-slate-400" />
      <h3 className="mt-3 text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-slate-600">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SyntheticBanner({ isDemo }: { isDemo?: boolean }) {
  if (!isDemo) return null;
  return (
    <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 text-xs text-indigo-900">
      <Info className="h-4 w-4 shrink-0 text-indigo-600" />
      <span>
        <strong>Synthetic Demo Product:</strong> FlowDesk contains reproducible synthetic seed data (336 feedback records, 1,200+ usage events, 6 problems, 8 features, 5 decisions, 3 experiments) alongside any real CSV datasets you upload.
      </span>
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
