
import Link from 'next/link';
import pool from '@/lib/db';
import { requireAdmin } from '@/lib/admin-auth';
import PaymentsManager from './PaymentsManager';

import {
  CreditCard,
  CheckCircle2,
  Clock3,
  XCircle,
  Receipt,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/* =========================================================
   TYPES
========================================================= */

type Payment = {
  id: number;
  application_number: string;
  student_name: string;
  course: string;
  intake: string;
  application_fee: number;
  payment_status: string;

  manual_mpesa_code: string | null;
  manual_mpesa_phone: string | null;

  // Legacy fields retained for older application records.
  mpesa_receipt_number: string | null;
  mpesa_phone_number: string | null;

  created_at: string;
};

/* =========================================================
   STATUS HELPERS
========================================================= */

function normalizeStatus(status?: string | null): string {
  return String(status || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

function isPaid(status: string): boolean {
  return normalizeStatus(status) === 'paid';
}

function isAwaitingApproval(status: string): boolean {
  return [
    'awaiting_approval',
    'awaiting_verification',
    'verification_pending',
    'pending_verification',
    'submitted',
  ].includes(normalizeStatus(status));
}

function isRejected(status: string): boolean {
  return [
    'rejected',
    'payment_rejected',
    'failed',
  ].includes(normalizeStatus(status));
}

function isPendingPayment(status: string): boolean {
  return [
    '',
    'pending',
    'pending_payment',
    'payment_pending',
    'unpaid',
  ].includes(normalizeStatus(status));
}

function getPaymentCode(payment: Payment): string | null {
  return (
    payment.manual_mpesa_code?.trim() ||
    payment.mpesa_receipt_number?.trim() ||
    null
  );
}

function getPaymentPhone(payment: Payment): string | null {
  return (
    payment.manual_mpesa_phone?.trim() ||
    payment.mpesa_phone_number?.trim() ||
    null
  );
}

/* =========================================================
   FORMAT HELPERS
========================================================= */

function formatCurrency(amount: number): string {
  return `KSh ${Number(amount || 0).toLocaleString('en-KE')}`;
}

function formatDate(value: string | null): string {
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

/* =========================================================
   STATUS BADGE
========================================================= */

function PaymentStatusBadge({
  status,
}: {
  status: string;
}) {
  if (isPaid(status)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
        <CheckCircle2 className="h-3.5 w-3.5" />
        VERIFIED
      </span>
    );
  }

  if (isAwaitingApproval(status)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
        <Clock3 className="h-3.5 w-3.5" />
        AWAITING APPROVAL
      </span>
    );
  }

  if (isRejected(status)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">
        <XCircle className="h-3.5 w-3.5" />
        REJECTED
      </span>
    );
  }

  if (isPendingPayment(status)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
        <Clock3 className="h-3.5 w-3.5" />
        PAYMENT PENDING
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
      {normalizeStatus(status).replace(/_/g, ' ').toUpperCase() || 'UNKNOWN'}
    </span>
  );
}

/* =========================================================
   STAT CARD
========================================================= */

function StatCard({
  title,
  value,
  description,
  icon,
  iconBackground,
  valueColor,
}: {
  title: string;
  value: string | number;
  description?: string;
  icon: React.ReactNode;
  iconBackground: string;
  valueColor: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-500">
            {title}
          </p>

          <p className={`mt-2 text-3xl font-bold ${valueColor}`}>
            {value}
          </p>
        </div>

        <div className={`rounded-xl p-3 ${iconBackground}`}>
          {icon}
        </div>
      </div>

      {description && (
        <p className="mt-3 text-sm font-semibold text-slate-500">
          {description}
        </p>
      )}
    </div>
  );
}

/* =========================================================
   PAGE
========================================================= */

export default async function PaymentsPage() {
  /* =======================================================
     ADMIN AUTHENTICATION
  ======================================================= */

  const admin = await requireAdmin();

  if (!admin) {
    return null;
  }

  /* =======================================================
     GET PAYMENT RECORDS

     The manual M-Pesa fields are preferred.

     Legacy M-Pesa fields are retained as fallbacks for
     records created before the manual verification update.

     IMPORTANT:
     Only an administrator's approval should change
     payment_status to "paid".
  ======================================================= */

  let payments: Payment[] = [];

  let databaseError = '';

  try {
    const result = await pool.query(`
      SELECT
        id,
        application_number,

        CONCAT_WS(
          ' ',
          NULLIF(BTRIM(first_name), ''),
          NULLIF(BTRIM(middle_name), ''),
          NULLIF(BTRIM(surname), '')
        ) AS student_name,

        course,
        intake,
        application_fee,
        payment_status,

        manual_mpesa_code,
        manual_mpesa_phone,

        mpesa_receipt_number,
        mpesa_phone_number,

        created_at

      FROM applications

      ORDER BY
        CASE
          WHEN LOWER(TRIM(COALESCE(payment_status, '')))
            IN (
              'awaiting_approval',
              'awaiting_verification',
              'verification_pending',
              'pending_verification',
              'submitted'
            )
          THEN 0

          WHEN LOWER(TRIM(COALESCE(payment_status, ''))) = 'paid'
          THEN 1

          WHEN LOWER(TRIM(COALESCE(payment_status, '')))
            IN ('rejected', 'payment_rejected', 'failed')
          THEN 2

          ELSE 3
        END,

        created_at DESC
    `);

    payments = result.rows as Payment[];
  } catch (error) {
    console.error('ADMIN PAYMENTS PAGE DATABASE ERROR:', error);

    databaseError =
      'Payment records could not be loaded. Please check the database configuration and try again.';
  }

  /* =======================================================
     STATISTICS

     Only verified payments contribute to collected revenue.
  ======================================================= */

  const totalPayments = payments.length;

  const paidPayments = payments.filter((payment) =>
    isPaid(payment.payment_status)
  );

  const awaitingPayments = payments.filter((payment) =>
    isAwaitingApproval(payment.payment_status)
  );

  const rejectedPayments = payments.filter((payment) =>
    isRejected(payment.payment_status)
  );

  const pendingPaymentRecords = payments.filter((payment) =>
    isPendingPayment(payment.payment_status)
  );

  const totalCollected = paidPayments.reduce(
    (total, payment) =>
      total + Number(payment.application_fee || 0),
    0
  );

  const totalAwaitingAmount = awaitingPayments.reduce(
    (total, payment) =>
      total + Number(payment.application_fee || 0),
    0
  );

  /* =======================================================
     PAGE
  ======================================================= */

  return (
    <div>
      {/* =================================================
          PAGE HEADER
      ================================================= */}

      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-brand-gold">
                Finance
              </p>

              <h1 className="mt-1 text-3xl font-bold text-brand-dark">
                Payments
              </h1>

              <p className="mt-2 max-w-2xl text-sm text-slate-500">
                Manage application fee submissions, verify M-Pesa
                transactions and monitor confirmed payments.
              </p>
            </div>

            <Link
              href="/admin/dashboard/receipts"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-green px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-dark"
            >
              <Receipt className="h-4 w-4" />
              View Receipts
            </Link>
          </div>
        </div>
      </div>

      {/* =================================================
          MAIN CONTENT
      ================================================= */}

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">

        {/* =================================================
            PAYMENT MANAGEMENT COMPONENT
        ================================================= */}

        <PaymentsManager />

        {/* =================================================
            DATABASE ERROR
        ================================================= */}

        {databaseError && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />

            <div>
              <h2 className="font-bold text-red-800">
                Unable to load payment records
              </h2>

              <p className="mt-1 text-sm text-red-700">
                {databaseError}
              </p>
            </div>
          </div>
        )}

        {/* =================================================
            MANUAL PAYMENT NOTICE
        ================================================= */}

        <div className="mb-8 rounded-2xl border border-brand-gold/30 bg-brand-gold/5 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-gold/15 text-brand-gold">
                <ShieldCheck className="h-5 w-5" />
              </div>

              <div>
                <h2 className="font-bold text-brand-dark">
                  Manual M-Pesa Verification
                </h2>

                <p className="mt-1 text-sm leading-6 text-slate-600">
                  Applicants pay the application fee through the
                  college Paybill and submit their M-Pesa transaction
                  code. An administrator must verify the transaction
                  before the payment is marked as paid.
                </p>

                <p className="mt-2 text-xs font-semibold text-amber-700">
                  A submitted transaction code is not proof of payment.
                </p>
              </div>
            </div>

            <div className="shrink-0 rounded-xl bg-white px-5 py-3 shadow-sm ring-1 ring-slate-100">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Paybill
              </p>

              <p className="mt-0.5 text-lg font-bold text-brand-green">
                247247
              </p>

              <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Account
              </p>

              <p className="font-mono text-sm font-semibold text-brand-dark">
                0330287421280
              </p>
            </div>
          </div>
        </div>

        {/* =================================================
            STATISTICS
        ================================================= */}

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Total Applications"
            value={totalPayments}
            description="All application payment records"
            icon={
              <CreditCard className="h-6 w-6 text-brand-green" />
            }
            iconBackground="bg-brand-cream"
            valueColor="text-brand-dark"
          />

          <StatCard
            title="Verified Payments"
            value={paidPayments.length}
            description={`${formatCurrency(totalCollected)} collected`}
            icon={
              <CheckCircle2 className="h-6 w-6 text-green-700" />
            }
            iconBackground="bg-green-50"
            valueColor="text-green-700"
          />

          <StatCard
            title="Awaiting Verification"
            value={awaitingPayments.length}
            description={`${formatCurrency(totalAwaitingAmount)} awaiting confirmation`}
            icon={
              <Clock3 className="h-6 w-6 text-amber-600" />
            }
            iconBackground="bg-amber-50"
            valueColor="text-amber-600"
          />

          <StatCard
            title="Rejected Payments"
            value={rejectedPayments.length}
            description={`${pendingPaymentRecords.length} applications have not submitted payment`}
            icon={
              <XCircle className="h-6 w-6 text-red-600" />
            }
            iconBackground="bg-red-50"
            valueColor="text-red-600"
          />
        </div>

        {/* =================================================
            PAYMENT TABLE
        ================================================= */}

        <div className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">

          {/* TABLE HEADER */}

          <div className="border-b border-slate-200 px-6 py-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-bold text-brand-dark">
                  Payment Records
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  Applicants awaiting verification appear first.
                </p>
              </div>

              <div className="text-sm text-slate-500">
                {awaitingPayments.length} awaiting approval
              </div>
            </div>
          </div>

          {/* =================================================
              DESKTOP TABLE
          ================================================= */}

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left">
              <thead className="bg-brand-cream">
                <tr className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-6 py-4">
                    Application
                  </th>

                  <th className="px-6 py-4">
                    Student
                  </th>

                  <th className="px-6 py-4">
                    Course
                  </th>

                  <th className="px-6 py-4">
                    Amount
                  </th>

                  <th className="px-6 py-4">
                    M-Pesa Code
                  </th>

                  <th className="px-6 py-4">
                    Phone
                  </th>

                  <th className="px-6 py-4">
                    Status
                  </th>

                  <th className="px-6 py-4 text-right">
                    Action
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {payments.map((payment) => {
                  const status = normalizeStatus(
                    payment.payment_status
                  );

                  const awaiting = isAwaitingApproval(status);
                  const paid = isPaid(status);

                  // Show submitted transaction details primarily
                  // while an administrator is reviewing a payment.
                  const transactionCode = awaiting
                    ? getPaymentCode(payment)
                    : null;

                  const transactionPhone = awaiting
                    ? getPaymentPhone(payment)
                    : null;

                  return (
                    <tr
                      key={payment.id}
                      className="transition hover:bg-slate-50"
                    >
                      <td className="px-6 py-4">
                        <p className="font-semibold text-brand-dark">
                          {payment.application_number}
                        </p>

                        <p className="mt-1 text-xs text-slate-400">
                          {formatDate(payment.created_at)}
                        </p>
                      </td>

                      <td className="px-6 py-4">
                        <p className="font-medium text-slate-800">
                          {payment.student_name || '—'}
                        </p>
                      </td>

                      <td className="max-w-[180px] px-6 py-4">
                        <p className="truncate text-sm text-slate-600">
                          {payment.course || '—'}
                        </p>
                      </td>

                      <td className="px-6 py-4">
                        <p className="font-semibold text-brand-dark">
                          {formatCurrency(payment.application_fee)}
                        </p>
                      </td>

                      <td className="px-6 py-4">
                        {transactionCode ? (
                          <div>
                            <p className="font-mono text-sm font-bold text-brand-dark">
                              {transactionCode}
                            </p>

                            <p className="mt-1 text-xs text-amber-600">
                              Submitted for verification
                            </p>
                          </div>
                        ) : paid ? (
                          <span className="text-sm font-medium text-green-700">
                            Verified
                          </span>
                        ) : (
                          <span className="text-sm text-slate-400">
                            {awaiting
                              ? 'Code unavailable'
                              : '—'}
                          </span>
                        )}
                      </td>

                      <td className="px-6 py-4">
                        <p className="text-sm text-slate-600">
                          {transactionPhone || '—'}
                        </p>
                      </td>

                      <td className="px-6 py-4">
                        <PaymentStatusBadge
                          status={payment.payment_status}
                        />
                      </td>

                      <td className="px-6 py-4 text-right">
                        {awaiting ? (
                          <Link
                            href={`/admin/dashboard/payments/${encodeURIComponent(
                              payment.application_number
                            )}`}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-green px-3 py-2 text-xs font-semibold text-white transition hover:bg-brand-dark"
                          >
                            Review
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        ) : (
                          <Link
                            href={`/admin/dashboard/applications/${payment.id}`}
                            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-brand-green transition hover:bg-brand-cream"
                          >
                            View
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* =================================================
              EMPTY STATE
          ================================================= */}

          {payments.length === 0 && !databaseError && (
            <div className="px-6 py-16 text-center">
              <CreditCard className="mx-auto h-10 w-10 text-slate-300" />

              <h3 className="mt-4 text-lg font-semibold text-brand-dark">
                No payment records
              </h3>

              <p className="mt-2 text-sm text-slate-500">
                Application payment records will appear here
                once applicants submit their applications.
              </p>
            </div>
          )}

          {/* =================================================
              MOBILE PAYMENT CARDS
          ================================================= */}

          {payments.length > 0 && (
            <div className="divide-y divide-slate-100 md:hidden">
              {payments.map((payment) => {
                const status = normalizeStatus(
                  payment.payment_status
                );

                const awaiting = isAwaitingApproval(status);
                const paid = isPaid(status);

                const transactionCode = awaiting
                  ? getPaymentCode(payment)
                  : null;

                const transactionPhone = awaiting
                  ? getPaymentPhone(payment)
                  : null;

                return (
                  <div
                    key={payment.id}
                    className="p-5"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="break-all text-sm font-bold text-brand-dark">
                          {payment.application_number}
                        </p>

                        <p className="mt-1 text-sm text-slate-600">
                          {payment.student_name || '—'}
                        </p>

                        <p className="mt-1 text-xs text-slate-400">
                          {formatDate(payment.created_at)}
                        </p>
                      </div>

                      <PaymentStatusBadge
                        status={payment.payment_status}
                      />
                    </div>

                    <div className="mt-5 grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs text-slate-400">
                          Amount
                        </p>

                        <p className="mt-1 text-sm font-semibold text-slate-700">
                          {formatCurrency(payment.application_fee)}
                        </p>
                      </div>

                      <div>
                        <p className="text-xs text-slate-400">
                          Course
                        </p>

                        <p className="mt-1 truncate text-sm text-slate-700">
                          {payment.course || '—'}
                        </p>
                      </div>

                      <div>
                        <p className="text-xs text-slate-400">
                          M-Pesa Code
                        </p>

                        <p className="mt-1 break-all font-mono text-sm font-bold text-slate-700">
                          {transactionCode ||
                            (paid ? 'Verified' : '—')}
                        </p>
                      </div>

                      <div>
                        <p className="text-xs text-slate-400">
                          Phone
                        </p>

                        <p className="mt-1 text-sm text-slate-700">
                          {transactionPhone || '—'}
                        </p>
                      </div>

                      <div>
                        <p className="text-xs text-slate-400">
                          Intake
                        </p>

                        <p className="mt-1 text-sm text-slate-700">
                          {payment.intake || '—'}
                        </p>
                      </div>
                    </div>

                    {awaiting ? (
                      <Link
                        href={`/admin/dashboard/payments/${encodeURIComponent(
                          payment.application_number
                        )}`}
                        className="mt-5 flex items-center justify-center gap-2 rounded-xl bg-brand-green px-4 py-3 text-sm font-semibold text-white"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        Review Payment
                      </Link>
                    ) : (
                      <Link
                        href={`/admin/dashboard/applications/${payment.id}`}
                        className="mt-5 flex items-center justify-center gap-2 rounded-xl border border-brand-green px-4 py-3 text-sm font-semibold text-brand-green"
                      >
                        View Application
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* =================================================
            PAYMENT WORKFLOW INFORMATION
        ================================================= */}

        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-bold text-brand-dark">
            Payment Status Guide
          </h2>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <PaymentStatusBadge status="pending_payment" />

              <p className="mt-2 text-xs leading-5 text-slate-500">
                The applicant has not submitted payment details.
              </p>
            </div>

            <div>
              <PaymentStatusBadge status="awaiting_approval" />

              <p className="mt-2 text-xs leading-5 text-slate-500">
                The applicant submitted an M-Pesa code. An administrator
                must verify it.
              </p>
            </div>

            <div>
              <PaymentStatusBadge status="paid" />

              <p className="mt-2 text-xs leading-5 text-slate-500">
                Payment has been verified and approved by an administrator.
              </p>
            </div>

            <div>
              <PaymentStatusBadge status="rejected" />

              <p className="mt-2 text-xs leading-5 text-slate-500">
                The submitted payment was rejected and requires resolution.
              </p>
            </div>
          </div>
        </div>

      </main>
    </div>
  );
}
