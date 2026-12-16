
'use client';

import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock3,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  Loader2,
  RefreshCw,
  Users,
  Wallet,
  XCircle,
  FileText,
} from 'lucide-react';

import type { LucideIcon } from 'lucide-react';

import {
  useCallback,
  useEffect,
  useState,
} from 'react';

import Link from 'next/link';

/* =========================================================
   TYPES
========================================================= */

type DashboardStatistics = {
  totalApplications: number;
  pendingApplications: number;
  approvedApplications: number;
  rejectedApplications: number;
  paidApplications: number;
  totalAmountReceived: number;
  totalAdmissions: number;
};

type RecentApplication = {
  id: number;
  applicationNumber: string;
  studentName: string;
  course: string;
  intake: string;
  applicationStatus: string;
  paymentStatus: string;
  applicationFee: number;
  createdAt: string;
};

type DashboardData = {
  statistics: DashboardStatistics;
  recentApplications: RecentApplication[];
};

/* =========================================================
   CONSTANTS
========================================================= */

const EMPTY_STATISTICS: DashboardStatistics = {
  totalApplications: 0,
  pendingApplications: 0,
  approvedApplications: 0,
  rejectedApplications: 0,
  paidApplications: 0,
  totalAmountReceived: 0,
  totalAdmissions: 0,
};

/* =========================================================
   HELPERS
========================================================= */

function formatCurrency(value: number) {
  return new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: 'KES',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(value || 0));
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-KE').format(
    Number(value || 0)
  );
}

function formatDate(value: string) {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString('en-KE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getPercentage(
  value: number,
  total: number
) {
  if (!total || total <= 0) return 0;

  return Math.min(
    100,
    Math.max(0, (value / total) * 100)
  );
}

function normalizeStatus(status: string) {
  return String(status || '')
    .trim()
    .toLowerCase();
}

/* =========================================================
   STATUS BADGE
========================================================= */

function StatusBadge({
  status,
}: {
  status: string;
}) {
  const normalized = normalizeStatus(status);

  if (normalized === 'approved') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-100">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Approved
      </span>
    );
  }

  if (normalized === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 ring-1 ring-red-100">
        <XCircle className="h-3.5 w-3.5" />
        Rejected
      </span>
    );
  }

  if (normalized === 'pending') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-700 ring-1 ring-amber-100">
        <Clock3 className="h-3.5 w-3.5" />
        Pending
      </span>
    );
  }

  return (
    <span className="inline-flex rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-600">
      {status || 'Unknown'}
    </span>
  );
}

/* =========================================================
   PAYMENT BADGE
========================================================= */

function PaymentBadge({
  status,
}: {
  status: string;
}) {
  const paid = normalizeStatus(status) === 'paid';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${
        paid
          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100'
          : 'bg-amber-50 text-amber-700 ring-1 ring-amber-100'
      }`}
    >
      {paid ? (
        <CheckCircle2 className="h-3.5 w-3.5" />
      ) : (
        <Clock3 className="h-3.5 w-3.5" />
      )}

      {status || 'Unpaid'}
    </span>
  );
}

/* =========================================================
   STATISTIC CARD
========================================================= */

function StatCard({
  title,
  value,
  description,
  icon: Icon,
  iconColor,
  iconBackground,
  href,
  currency = false,
}: {
  title: string;
  value: number;
  description: string;
  icon: LucideIcon;
  iconColor: string;
  iconBackground: string;
  href: string;
  currency?: boolean;
}) {
  return (
    <Link
      href={href}
      className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-[#0f4f3f]/30 hover:shadow-lg sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-500">
            {title}
          </p>

          <h3 className="mt-3 break-words text-2xl font-extrabold tracking-tight text-[#0c1f1a] sm:text-3xl">
            {currency
              ? formatCurrency(value)
              : formatNumber(value)}
          </h3>
        </div>

        <div
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${iconBackground}`}
        >
          <Icon className={`h-6 w-6 ${iconColor}`} />
        </div>
      </div>

      <div className="mt-5 flex items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          {description}
        </p>

        <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:text-[#0f4f3f]" />
      </div>
    </Link>
  );
}

/* =========================================================
   SECTION HEADING
========================================================= */

function SectionHeading({
  title,
  description,
  href,
  linkLabel,
}: {
  title: string;
  description: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-lg font-bold text-[#0c1f1a]">
          {title}
        </h2>

        <p className="mt-1 text-sm text-slate-500">
          {description}
        </p>
      </div>

      {href && (
        <Link
          href={href}
          className="inline-flex items-center gap-1 text-sm font-bold text-[#0f4f3f] transition hover:text-[#b58a27]"
        >
          {linkLabel || 'View all'}

          <ChevronRight className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
}

/* =========================================================
   LOADING SKELETON
========================================================= */

function DashboardSkeleton() {
  return (
    <div className="mx-auto max-w-7xl animate-pulse px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8">
        <div className="h-3 w-32 rounded bg-slate-200" />
        <div className="mt-3 h-8 w-64 rounded bg-slate-200" />
        <div className="mt-3 h-4 w-80 max-w-full rounded bg-slate-100" />
      </div>

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-36 rounded-2xl border border-slate-200 bg-white"
          />
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div className="h-72 rounded-2xl bg-slate-200" />
        <div className="h-72 rounded-2xl bg-slate-200" />
      </div>

      <div className="mt-8 h-80 rounded-2xl bg-slate-200" />
    </div>
  );
}

/* =========================================================
   PAGE
========================================================= */

export default function AdminDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(
    null
  );

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [currentDate, setCurrentDate] = useState('');

  /* =======================================================
     CURRENT DATE
  ======================================================= */

  useEffect(() => {
    setCurrentDate(
      new Date().toLocaleDateString('en-KE', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    );
  }, []);

  /* =======================================================
     LOAD DASHBOARD
  ======================================================= */

  const loadDashboard = useCallback(
    async (initial = false) => {
      try {
        if (initial || !data) {
          setLoading(true);
        } else {
          setRefreshing(true);
        }

        setError('');

        const response = await fetch(
          '/api/admin/dashboard',
          {
            method: 'GET',
            cache: 'no-store',
            headers: {
              Accept: 'application/json',
            },
          }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(
            result.message ||
              'Unable to load dashboard information.'
          );
        }

        if (!result.statistics) {
          throw new Error(
            'Dashboard statistics are missing from the server response.'
          );
        }

        setData({
          statistics: {
            ...EMPTY_STATISTICS,
            ...result.statistics,
          },
          recentApplications: Array.isArray(
            result.recentApplications
          )
            ? result.recentApplications
            : [],
        });
      } catch (err) {
        console.error('Dashboard error:', err);

        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load dashboard.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [data]
  );

  useEffect(() => {
    void loadDashboard(true);
  }, [loadDashboard]);

  /* =======================================================
     INITIAL LOADING
  ======================================================= */

  if (loading && !data) {
    return <DashboardSkeleton />;
  }

  /* =======================================================
     ERROR STATE
  ======================================================= */

  if (error && !data) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center px-4">
        <div className="w-full max-w-lg rounded-3xl border border-red-100 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-red-50">
            <XCircle className="h-8 w-8 text-red-500" />
          </div>

          <h1 className="mt-5 text-xl font-bold text-[#0c1f1a]">
            Dashboard unavailable
          </h1>

          <p className="mt-2 text-sm leading-6 text-slate-500">
            {error}
          </p>

          <button
            type="button"
            onClick={() => void loadDashboard(true)}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#0f4f3f] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#0c1f1a]"
          >
            <RefreshCw className="h-4 w-4" />
            Try Again
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  /* =======================================================
     STATISTICS
  ======================================================= */

  const {
    totalApplications,
    pendingApplications,
    approvedApplications,
    rejectedApplications,
    paidApplications,
    totalAmountReceived,
    totalAdmissions,
  } = data.statistics;

  const paidPercentage = getPercentage(
    paidApplications,
    totalApplications
  );

  const pendingPercentage = getPercentage(
    pendingApplications,
    totalApplications
  );

  const approvedPercentage = getPercentage(
    approvedApplications,
    totalApplications
  );

  const rejectedPercentage = getPercentage(
    rejectedApplications,
    totalApplications
  );

  const reviewedApplications =
    approvedApplications + rejectedApplications;

  /* =======================================================
     QUICK ACTIONS
  ======================================================= */

  const quickActions = [
    {
      title: 'Applications',
      description: 'Review and process applications.',
      icon: ClipboardList,
      href: '/admin/dashboard/applications',
    },
    {
      title: 'Payments',
      description: 'Monitor application fee payments.',
      icon: CreditCard,
      href: '/admin/dashboard/payments',
    },
    {
      title: 'Students',
      description: 'Access student records.',
      icon: GraduationCap,
      href: '/admin/dashboard/students',
    },
    {
      title: 'Lecturer Assignments',
      description: 'Manage lecturer and course allocations.',
      icon: Users,
      href: '/admin/dashboard/lecturer-assignments',
    },
  ];

  /* =======================================================
     RENDER
  ======================================================= */

  return (
    <main className="min-h-screen bg-[#f8f6ef] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">

      <div className="mx-auto max-w-7xl">

        {/* =================================================
            HEADER
        ================================================= */}

        <section className="mb-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">

            <div>
              <div className="flex items-center gap-2">
                <LayoutDashboard className="h-4 w-4 text-[#b58a27]" />

                <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#b58a27]">
                  SMTC Administration
                </p>
              </div>

              <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-[#0c1f1a] sm:text-3xl">
                Dashboard Overview
              </h1>

              <p className="mt-2 text-sm text-slate-500">
                Welcome to your college management centre.
                Monitor admissions, finances and student activities.
              </p>

              {currentDate && (
                <div className="mt-4 flex items-center gap-2 text-xs font-medium text-slate-500">
                  <CalendarDays className="h-4 w-4 text-[#0f4f3f]" />
                  {currentDate}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">

              <button
                type="button"
                onClick={() => void loadDashboard()}
                disabled={refreshing}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 shadow-sm transition hover:border-[#0f4f3f] hover:text-[#0f4f3f] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-4 w-4 ${
                    refreshing ? 'animate-spin' : ''
                  }`}
                />

                {refreshing ? 'Refreshing...' : 'Refresh'}
              </button>

              <Link
                href="/admin/dashboard/applications"
                className="inline-flex items-center gap-2 rounded-xl bg-[#0f4f3f] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#0c1f1a]"
              >
                <ClipboardList className="h-4 w-4" />
                View Applications
              </Link>

            </div>
          </div>
        </section>

        {/* =================================================
            REFRESH ERROR
        ================================================= */}

        {error && data && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50 p-4">
            <p className="text-sm text-red-700">
              Unable to refresh dashboard: {error}
            </p>

            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="text-sm font-bold text-red-700 underline"
            >
              Retry
            </button>
          </div>
        )}

        {/* =================================================
            KEY STATISTICS
        ================================================= */}

        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">
              College at a glance
            </h2>

            {refreshing && (
              <span className="flex items-center gap-2 text-xs text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Updating data
              </span>
            )}
          </div>

          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">

            <StatCard
              title="Total Applications"
              value={totalApplications}
              description={`${pendingApplications} awaiting review`}
              icon={ClipboardList}
              iconColor="text-[#0f4f3f]"
              iconBackground="bg-[#0f4f3f]/10"
              href="/admin/dashboard/applications"
            />

            <StatCard
              title="Application Revenue"
              value={totalAmountReceived}
              description={`${paidApplications} confirmed payments`}
              icon={Wallet}
              iconColor="text-[#b58a27]"
              iconBackground="bg-[#d7a93b]/15"
              href="/admin/dashboard/payments"
              currency
            />

            <StatCard
              title="Admissions"
              value={totalAdmissions}
              description={`${approvedApplications} approved applications`}
              icon={GraduationCap}
              iconColor="text-emerald-700"
              iconBackground="bg-emerald-50"
              href="/admin/dashboard/students"
            />

            <StatCard
              title="Paid Applications"
              value={paidApplications}
              description={`${paidPercentage.toFixed(1)}% of total applications`}
              icon={CreditCard}
              iconColor="text-blue-700"
              iconBackground="bg-blue-50"
              href="/admin/dashboard/payments"
            />

          </div>
        </section>

        {/* =================================================
            ANALYTICS
        ================================================= */}

        <section className="mt-8 grid gap-6 lg:grid-cols-2">

          {/* APPLICATION ANALYTICS */}

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

            <div className="flex items-start justify-between gap-3">

              <div>
                <div className="flex items-center gap-2">
                  <Activity className="h-5 w-5 text-[#0f4f3f]" />

                  <h2 className="text-lg font-bold text-[#0c1f1a]">
                    Application Analytics
                  </h2>
                </div>

                <p className="mt-1 text-sm text-slate-500">
                  Overview of application processing.
                </p>
              </div>

              <span className="rounded-lg bg-[#0f4f3f]/5 px-3 py-1.5 text-xs font-bold text-[#0f4f3f]">
                All time
              </span>

            </div>

            <div className="mt-8">

              <div className="flex items-end justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-400">
                    Total applications
                  </p>

                  <p className="mt-1 text-4xl font-extrabold text-[#0c1f1a]">
                    {formatNumber(totalApplications)}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-xs text-slate-400">
                    Reviewed applications
                  </p>

                  <p className="mt-1 text-lg font-bold text-[#0f4f3f]">
                    {formatNumber(reviewedApplications)}
                  </p>
                </div>
              </div>

              {/* STACKED PROGRESS BAR */}

              <div className="mt-6 flex h-3 w-full overflow-hidden rounded-full bg-slate-100">

                <div
                  className="h-full bg-emerald-500 transition-all"
                  style={{
                    width: `${approvedPercentage}%`,
                  }}
                />

                <div
                  className="h-full bg-amber-400 transition-all"
                  style={{
                    width: `${pendingPercentage}%`,
                  }}
                />

                <div
                  className="h-full bg-red-400 transition-all"
                  style={{
                    width: `${rejectedPercentage}%`,
                  }}
                />

              </div>

              {/* STATUS LEGEND */}

              <div className="mt-7 space-y-5">

                <div>
                  <div className="flex items-center justify-between gap-3">

                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />

                      <span className="text-sm font-semibold text-slate-600">
                        Approved
                      </span>
                    </div>

                    <span className="text-sm font-bold text-[#0c1f1a]">
                      {approvedApplications}
                      <span className="ml-2 text-xs font-medium text-slate-400">
                        {approvedPercentage.toFixed(1)}%
                      </span>
                    </span>

                  </div>

                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{
                        width: `${approvedPercentage}%`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-3">

                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />

                      <span className="text-sm font-semibold text-slate-600">
                        Pending
                      </span>
                    </div>

                    <span className="text-sm font-bold text-[#0c1f1a]">
                      {pendingApplications}
                      <span className="ml-2 text-xs font-medium text-slate-400">
                        {pendingPercentage.toFixed(1)}%
                      </span>
                    </span>

                  </div>

                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-amber-400"
                      style={{
                        width: `${pendingPercentage}%`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-3">

                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-red-400" />

                      <span className="text-sm font-semibold text-slate-600">
                        Rejected
                      </span>
                    </div>

                    <span className="text-sm font-bold text-[#0c1f1a]">
                      {rejectedApplications}
                      <span className="ml-2 text-xs font-medium text-slate-400">
                        {rejectedPercentage.toFixed(1)}%
                      </span>
                    </span>

                  </div>

                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-red-400"
                      style={{
                        width: `${rejectedPercentage}%`,
                      }}
                    />
                  </div>
                </div>

              </div>
            </div>
          </div>

          {/* PAYMENT ANALYTICS */}

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

            <div className="flex items-start justify-between gap-3">

              <div>
                <div className="flex items-center gap-2">
                  <Wallet className="h-5 w-5 text-[#b58a27]" />

                  <h2 className="text-lg font-bold text-[#0c1f1a]">
                    Financial Overview
                  </h2>
                </div>

                <p className="mt-1 text-sm text-slate-500">
                  Application fee collection summary.
                </p>
              </div>

              <Link
                href="/admin/dashboard/payments"
                className="rounded-lg bg-[#d7a93b]/10 p-2 text-[#a77a16] transition hover:bg-[#d7a93b]/20"
                aria-label="View payments"
              >
                <ArrowUpRight className="h-5 w-5" />
              </Link>

            </div>

            <div className="mt-8 rounded-2xl bg-[#0f4f3f] p-6">

              <p className="text-xs font-bold uppercase tracking-wider text-white/60">
                Total application fees received
              </p>

              <h3 className="mt-3 break-words text-3xl font-extrabold text-white sm:text-4xl">
                {formatCurrency(totalAmountReceived)}
              </h3>

              <div className="mt-5 flex items-center gap-2 text-sm text-white/70">
                <CheckCircle2 className="h-4 w-4 text-[#d7a93b]" />
                Confirmed payment records
              </div>

              <div className="mt-6 h-px bg-white/15" />

              <div className="mt-5 flex items-center justify-between gap-3">

                <div>
                  <p className="text-xs text-white/60">
                    Paid applications
                  </p>

                  <p className="mt-1 text-2xl font-bold text-white">
                    {formatNumber(paidApplications)}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-xs text-white/60">
                    Payment completion
                  </p>

                  <p className="mt-1 text-2xl font-bold text-[#d7a93b]">
                    {paidPercentage.toFixed(1)}%
                  </p>
                </div>

              </div>
            </div>

            <div className="mt-5 rounded-xl border border-slate-100 bg-slate-50 p-4">

              <div className="flex items-center justify-between gap-3">

                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50">
                    <Clock3 className="h-5 w-5 text-amber-600" />
                  </div>

                  <div>
                    <p className="text-sm font-bold text-[#0c1f1a]">
                      Awaiting payment
                    </p>

                    <p className="text-xs text-slate-500">
                      Applications not yet marked as paid
                    </p>
                  </div>
                </div>

                <p className="text-xl font-extrabold text-amber-600">
                  {formatNumber(
                    Math.max(
                      0,
                      totalApplications - paidApplications
                    )
                  )}
                </p>

              </div>

            </div>

            <Link
              href="/admin/dashboard/payments"
              className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[#0f4f3f] transition hover:text-[#b58a27]"
            >
              Manage payments
              <ArrowRight className="h-4 w-4" />
            </Link>

          </div>

        </section>

        {/* =================================================
            RECENT APPLICATIONS
        ================================================= */}

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">

          <SectionHeading
            title="Recent Applications"
            description="The latest applications received through the college website."
            href="/admin/dashboard/applications"
            linkLabel="View all applications"
          />

          {data.recentApplications.length === 0 ? (

            <div className="mt-8 rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-6 py-12 text-center">

              <ClipboardList className="mx-auto h-10 w-10 text-slate-300" />

              <h3 className="mt-4 font-bold text-[#0c1f1a]">
                No applications yet
              </h3>

              <p className="mt-2 text-sm text-slate-500">
                New applications will appear here once payment is confirmed and the application is saved.
              </p>

            </div>

          ) : (

            <div className="mt-6 overflow-x-auto">

              <table className="w-full min-w-[950px] border-collapse text-left">

                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70">

                    <th className="rounded-l-xl px-4 py-4 text-xs font-bold uppercase tracking-wider text-slate-400">
                      Application
                    </th>

                    <th className="px-4 py-4 text-xs font-bold uppercase tracking-wider text-slate-400">
                      Student
                    </th>

                    <th className="px-4 py-4 text-xs font-bold uppercase tracking-wider text-slate-400">
                      Course
                    </th>

                    <th className="px-4 py-4 text-xs font-bold uppercase tracking-wider text-slate-400">
                      Intake
                    </th>

                    <th className="px-4 py-4 text-xs font-bold uppercase tracking-wider text-slate-400">
                      Application Status
                    </th>

                    <th className="px-4 py-4 text-xs font-bold uppercase tracking-wider text-slate-400">
                      Payment
                    </th>

                    <th className="rounded-r-xl px-4 py-4 text-xs font-bold uppercase tracking-wider text-slate-400">
                      Date
                    </th>

                  </tr>
                </thead>

                <tbody>

                  {data.recentApplications.map(
                    (application) => (

                      <tr
                        key={application.id}
                        className="border-b border-slate-50 transition hover:bg-slate-50/70 last:border-0"
                      >

                        <td className="px-4 py-5">
                          <Link
                            href={`/admin/dashboard/applications/${application.id}`}
                            className="font-bold text-[#0f4f3f] hover:text-[#b58a27]"
                          >
                            {application.applicationNumber}
                          </Link>
                        </td>

                        <td className="px-4 py-5">
                          <p className="text-sm font-bold text-[#0c1f1a]">
                            {application.studentName || 'Unknown student'}
                          </p>
                        </td>

                        <td className="px-4 py-5">
                          <p className="text-sm text-slate-600">
                            {application.course || '—'}
                          </p>
                        </td>

                        <td className="px-4 py-5">
                          <p className="text-sm text-slate-600">
                            {application.intake || '—'}
                          </p>
                        </td>

                        <td className="px-4 py-5">
                          <StatusBadge
                            status={application.applicationStatus}
                          />
                        </td>

                        <td className="px-4 py-5">
                          <PaymentBadge
                            status={application.paymentStatus}
                          />
                        </td>

                        <td className="px-4 py-5">
                          <p className="whitespace-nowrap text-sm text-slate-500">
                            {formatDate(application.createdAt)}
                          </p>
                        </td>

                      </tr>
                    )
                  )}

                </tbody>
              </table>

            </div>
          )}

          <div className="mt-5 border-t border-slate-100 pt-5">
            <Link
              href="/admin/dashboard/applications"
              className="inline-flex items-center gap-2 text-sm font-bold text-[#0f4f3f] hover:text-[#b58a27]"
            >
              Open application management
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

        </section>

        {/* =================================================
            QUICK ACTIONS
        ================================================= */}

        <section className="mt-8">

          <SectionHeading
            title="Quick Access"
            description="Navigate to important college administration modules."
          />

          <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

            {quickActions.map((action) => {
              const Icon = action.icon;

              return (
                <Link
                  key={action.title}
                  href={action.href}
                  className="group flex items-start gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-[#0f4f3f]/30 hover:shadow-lg"
                >

                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0f4f3f]/10 transition group-hover:bg-[#0f4f3f]">
                    <Icon className="h-6 w-6 text-[#0f4f3f] transition group-hover:text-white" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <h3 className="font-bold text-[#0c1f1a]">
                      {action.title}
                    </h3>

                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      {action.description}
                    </p>

                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#0f4f3f]">
                      Open module
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </span>
                  </div>

                </Link>
              );
            })}

          </div>
        </section>

        {/* =================================================
            COLLEGE BRANDING PANEL
        ================================================= */}

        <section className="relative mt-8 overflow-hidden rounded-3xl bg-[#0c1f1a] shadow-lg">

          <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full border-[40px] border-[#d7a93b]/10" />

          <div className="pointer-events-none absolute -bottom-32 right-40 h-64 w-64 rounded-full border-[30px] border-white/5" />

          <div className="relative z-10 p-7 sm:p-10">

            <div className="max-w-2xl">

              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#d7a93b]" />

                <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#d7a93b]">
                  Shifah Medical Training College
                </p>
              </div>

              <h2 className="mt-4 text-2xl font-extrabold leading-tight text-white sm:text-3xl">
                Health through Innovation and Research
              </h2>

              <p className="mt-4 max-w-xl text-sm leading-7 text-white/65">
                Your central administration platform for
                managing applications, admissions, financial
                records, lecturers and student information.
                Together, we are building a better future
                through quality healthcare education.
              </p>

              <div className="mt-7 flex flex-wrap gap-3">

                <Link
                  href="/admin/dashboard/students"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#d7a93b] px-5 py-3 text-sm font-bold text-[#0c1f1a] transition hover:bg-white"
                >
                  <GraduationCap className="h-4 w-4" />
                  Student Records
                </Link>

                <Link
                  href="/admin/dashboard/lecturer-assignments"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-5 py-3 text-sm font-bold text-white transition hover:border-[#d7a93b] hover:text-[#d7a93b]"
                >
                  <Users className="h-4 w-4" />
                  Lecturer Management
                </Link>

              </div>

            </div>
          </div>
        </section>

        {/* =================================================
            FOOTER
        ================================================= */}

        <footer className="mt-8 border-t border-slate-200 py-6 text-center">

          <p className="text-xs font-medium text-slate-400">
            Shifah Medical Training College
          </p>

          <p className="mt-1 text-xs text-slate-400">
            Administration Portal · Health through Innovation and Research
          </p>

        </footer>

      </div>
    </main>
  );
}
