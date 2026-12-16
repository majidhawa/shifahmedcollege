
'use client';

import {
  useCallback,
  useEffect,
  useState,
} from 'react';

import Link from 'next/link';

import {
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Loader2,
  RefreshCw,
  Search,
  XCircle,
} from 'lucide-react';

/* =========================================================
   TYPES
========================================================= */

type PaymentApproval = {
  id: number;
  application_number: string;

  first_name: string | null;
  middle_name: string | null;
  surname: string | null;

  course: string | null;
  intake: string | null;

  application_fee: number | string;

  payment_status?: string | null;

  // API aliases
  mpesa_phone?: string | null;
  mpesa_transaction_code?: string | null;
  payment_submitted_at?: string | null;

  // Database field aliases
  manual_mpesa_phone?: string | null;
  manual_mpesa_code?: string | null;
  manual_payment_submitted_at?: string | null;

  created_at: string;
};

/* =========================================================
   HELPERS
========================================================= */

function getApplicantName(payment: PaymentApproval): string {
  return [
    payment.first_name,
    payment.middle_name,
    payment.surname,
  ]
    .filter(Boolean)
    .join(' ') || 'Unnamed applicant';
}

function getMpesaPhone(payment: PaymentApproval): string {
  return (
    payment.manual_mpesa_phone ||
    payment.mpesa_phone ||
    '—'
  );
}

function getTransactionCode(payment: PaymentApproval): string {
  return (
    payment.manual_mpesa_code ||
    payment.mpesa_transaction_code ||
    ''
  ).trim().toUpperCase();
}

function getSubmittedDate(payment: PaymentApproval): string {
  return (
    payment.manual_payment_submitted_at ||
    payment.payment_submitted_at ||
    payment.created_at
  );
}

function isAwaitingApproval(status?: string | null): boolean {
  if (!status) return true;

  const normalized = status
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  return [
    'awaiting_approval',
    'awaiting_verification',
    'verification_pending',
    'pending_verification',
    'submitted',
  ].includes(normalized);
}

function formatDate(date: string | null | undefined): string {
  if (!date) return '—';

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) {
    return '—';
  }

  return parsed.toLocaleString('en-KE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCurrency(amount: number | string): string {
  return new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: 'KES',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));
}

async function readApiResponse(response: Response) {
  try {
    return await response.json();
  } catch {
    throw new Error('The server returned an invalid response.');
  }
}

/* =========================================================
   PAGE
========================================================= */

export default function PaymentApprovalsPage() {
  const [payments, setPayments] = useState<PaymentApproval[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [processingId, setProcessingId] = useState<number | null>(null);

  /* =======================================================
     LOAD PAYMENT APPROVALS
  ======================================================= */

  const loadPayments = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      const params = new URLSearchParams();

      if (search.trim()) {
        params.set('search', search.trim());
      }

      const response = await fetch(
        `/api/admin/payment-approvals?${params.toString()}`,
        {
          method: 'GET',
          cache: 'no-store',
          headers: {
            Accept: 'application/json',
          },
        }
      );

      const data = await readApiResponse(response);

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Unable to load payment approvals.'
        );
      }

      const records: PaymentApproval[] = Array.isArray(data.payments)
        ? data.payments
        : [];

      // Keep only submissions awaiting manual verification.
      setPayments(
        records.filter((payment) =>
          isAwaitingApproval(payment.payment_status)
        )
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load payment approvals.'
      );
    } finally {
      setLoading(false);
    }
  }, [search]);

  /* =======================================================
     INITIAL LOAD AND SEARCH
  ======================================================= */

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void loadPayments();
    }, 300);

    return () => window.clearTimeout(timeout);
  }, [loadPayments]);

  /* =======================================================
     APPROVE PAYMENT
  ======================================================= */

  async function approvePayment(payment: PaymentApproval) {
    const transactionCode = getTransactionCode(payment);

    if (!transactionCode) {
      setError('This submission has no M-Pesa transaction code.');
      return;
    }

    const confirmed = window.confirm(
      `Have you independently verified this M-Pesa transaction?\n\n` +
      `Applicant: ${getApplicantName(payment)}\n` +
      `Application: ${payment.application_number}\n` +
      `Transaction code: ${transactionCode}\n` +
      `Amount: ${formatCurrency(payment.application_fee)}\n\n` +
      `Only approve if the payment is confirmed in the official M-Pesa records.`
    );

    if (!confirmed) return;

    try {
      setProcessingId(payment.id);
      setError('');

      const response = await fetch(
        `/api/admin/payment-approvals/${payment.id}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            action: 'approve',
          }),
        }
      );

      const data = await readApiResponse(response);

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Unable to approve payment.'
        );
      }

      await loadPayments();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to approve payment.'
      );
    } finally {
      setProcessingId(null);
    }
  }

  /* =======================================================
     REJECT PAYMENT
  ======================================================= */

  async function rejectPayment(payment: PaymentApproval) {
    const transactionCode = getTransactionCode(payment);

    if (!transactionCode) {
      setError('This submission has no M-Pesa transaction code.');
      return;
    }

    const reason = window.prompt(
      `Enter the reason for rejecting this payment submission for ${getApplicantName(payment)}:`
    );

    if (reason === null) return;

    if (!reason.trim()) {
      setError('A rejection reason is required.');
      return;
    }

    const confirmed = window.confirm(
      `Reject this payment submission?\n\n` +
      `Applicant: ${getApplicantName(payment)}\n` +
      `Application: ${payment.application_number}\n` +
      `Transaction code: ${transactionCode}\n` +
      `Reason: ${reason.trim()}`
    );

    if (!confirmed) return;

    try {
      setProcessingId(payment.id);
      setError('');

      const response = await fetch(
        `/api/admin/payment-approvals/${payment.id}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            action: 'reject',
            reason: reason.trim(),
          }),
        }
      );

      const data = await readApiResponse(response);

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Unable to reject payment.'
        );
      }

      await loadPayments();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reject payment.'
      );
    } finally {
      setProcessingId(null);
    }
  }

  /* =======================================================
     RENDER
  ======================================================= */

  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">

        {/* HEADER */}

        <div className="mb-8 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-brand-gold">
              Finance
            </p>

            <h1 className="mt-1 text-2xl font-bold text-brand-dark sm:text-3xl">
              Payment Approvals
            </h1>

            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
              Review M-Pesa transaction submissions, verify payments
              against official records, and approve or reject them.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadPayments()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-green px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
            />
            Refresh
          </button>
        </div>

        {/* SUMMARY */}

        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">
                  Awaiting Approval
                </p>

                <p className="mt-2 text-3xl font-bold text-brand-dark">
                  {payments.length}
                </p>
              </div>

              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50">
                <Clock3 className="h-5 w-5 text-amber-600" />
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">
                  Payment Review
                </p>

                <p className="mt-2 text-lg font-bold text-brand-dark">
                  Manual Verification
                </p>
              </div>

              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-green/10">
                <ClipboardCheck className="h-5 w-5 text-brand-green" />
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">
                  Application Fee
                </p>

                <p className="mt-2 text-lg font-bold text-brand-dark">
                  KSh 1,500
                </p>
              </div>

              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-gold/15">
                <CheckCircle2 className="h-5 w-5 text-brand-gold" />
              </div>
            </div>
          </div>
        </div>

        {/* VERIFICATION NOTICE */}

        <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-bold text-amber-900">
            Important: Verify before approving
          </p>

          <p className="mt-1 text-sm leading-6 text-amber-800">
            A transaction code submitted by an applicant is not proof
            of payment. Confirm the transaction in the official M-Pesa
            records before approving it. Approval changes the payment
            status to paid and makes the application eligible for the
            official admissions process.
          </p>
        </div>

        {/* SEARCH */}

        <div className="mb-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
          <label
            htmlFor="payment-search"
            className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-500"
          >
            Search Payment Submissions
          </label>

          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

            <input
              id="payment-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Application number, applicant name, phone or M-Pesa code..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm outline-none transition placeholder:text-slate-400 focus:border-brand-green focus:bg-white focus:ring-4 focus:ring-brand-green/10"
            />
          </div>
        </div>

        {/* ERROR */}

        {error && (
          <div
            role="alert"
            className="mb-6 flex items-start justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700"
          >
            <span>{error}</span>

            <button
              type="button"
              onClick={() => setError('')}
              className="shrink-0 font-bold hover:text-red-900"
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}

        {/* PAYMENTS TABLE */}

        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-soft">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="font-bold text-brand-dark">
              M-Pesa Payment Submissions
            </h2>

            <p className="mt-1 text-xs text-slate-500">
              Only payments awaiting administrator verification are displayed.
            </p>
          </div>

          {loading ? (
            <div className="flex min-h-[300px] items-center justify-center">
              <div className="text-center">
                <Loader2 className="mx-auto h-8 w-8 animate-spin text-brand-green" />

                <p className="mt-3 text-sm font-medium text-slate-500">
                  Loading payment submissions...
                </p>
              </div>
            </div>
          ) : payments.length === 0 ? (
            <div className="flex min-h-[300px] items-center justify-center px-6">
              <div className="text-center">
                <CheckCircle2 className="mx-auto h-12 w-12 text-green-200" />

                <h3 className="mt-4 text-sm font-bold text-brand-dark">
                  No payments awaiting approval
                </h3>

                <p className="mt-1 max-w-md text-sm text-slate-500">
                  There are currently no M-Pesa transaction submissions
                  waiting for administrator verification.
                </p>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-[1250px] w-full">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="px-5 py-3 text-left text-xs font-bold uppercase tracking-wider text-slate-500">
                      Application
                    </th>

                    <th className="px-5 py-3 text-left text-xs font-bold uppercase tracking-wider text-slate-500">
                      Applicant
                    </th>

                    <th className="px-5 py-3 text-left text-xs font-bold uppercase tracking-wider text-slate-500">
                      Course
                    </th>

                    <th className="px-5 py-3 text-left text-xs font-bold uppercase tracking-wider text-slate-500">
                      M-Pesa Phone
                    </th>

                    <th className="px-5 py-3 text-left text-xs font-bold uppercase tracking-wider text-slate-500">
                      Transaction Code
                    </th>

                    <th className="px-5 py-3 text-left text-xs font-bold uppercase tracking-wider text-slate-500">
                      Amount
                    </th>

                    <th className="px-5 py-3 text-left text-xs font-bold uppercase tracking-wider text-slate-500">
                      Submitted
                    </th>

                    <th className="px-5 py-3 text-right text-xs font-bold uppercase tracking-wider text-slate-500">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {payments.map((payment) => {
                    const processing = processingId === payment.id;
                    const transactionCode = getTransactionCode(payment);

                    return (
                      <tr
                        key={payment.id}
                        className="transition hover:bg-brand-cream/40"
                      >
                        {/* APPLICATION */}

                        <td className="px-5 py-5">
                          <p className="text-sm font-bold text-brand-green">
                            {payment.application_number}
                          </p>

                          <Link
                            href={`/admin/dashboard/applications/${payment.id}`}
                            className="mt-1 inline-block text-xs font-semibold text-slate-400 hover:text-brand-green"
                          >
                            View application
                          </Link>
                        </td>

                        {/* APPLICANT */}

                        <td className="px-5 py-5">
                          <p className="text-sm font-semibold text-brand-dark">
                            {getApplicantName(payment)}
                          </p>
                        </td>

                        {/* COURSE */}

                        <td className="px-5 py-5">
                          <p className="max-w-[220px] text-sm font-medium text-slate-700">
                            {payment.course || '—'}
                          </p>

                          <p className="mt-1 text-xs text-slate-400">
                            {payment.intake || '—'}
                          </p>
                        </td>

                        {/* PHONE */}

                        <td className="px-5 py-5">
                          <p className="text-sm font-semibold text-slate-700">
                            {getMpesaPhone(payment)}
                          </p>
                        </td>

                        {/* TRANSACTION CODE */}

                        <td className="px-5 py-5">
                          {transactionCode ? (
                            <div className="inline-flex rounded-xl border border-brand-gold/30 bg-brand-gold/10 px-4 py-2">
                              <span className="font-mono text-sm font-extrabold tracking-wider text-brand-dark">
                                {transactionCode}
                              </span>
                            </div>
                          ) : (
                            <span className="text-sm text-red-500">
                              No code submitted
                            </span>
                          )}
                        </td>

                        {/* AMOUNT */}

                        <td className="px-5 py-5">
                          <p className="text-sm font-bold text-brand-dark">
                            {formatCurrency(payment.application_fee)}
                          </p>
                        </td>

                        {/* DATE */}

                        <td className="px-5 py-5">
                          <p className="text-sm text-slate-500">
                            {formatDate(getSubmittedDate(payment))}
                          </p>
                        </td>

                        {/* ACTIONS */}

                        <td className="px-5 py-5 text-right">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              disabled={
                                processing ||
                                !transactionCode ||
                                processingId !== null
                              }
                              onClick={() => void approvePayment(payment)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-green px-3 py-2 text-xs font-bold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {processing ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              )}

                              Approve
                            </button>

                            <button
                              type="button"
                              disabled={
                                processing ||
                                !transactionCode ||
                                processingId !== null
                              }
                              onClick={() => void rejectPayment(payment)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* FOOTER INFORMATION */}

        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-bold text-brand-dark">
            Payment Verification Guidelines
          </h3>

          <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-600">
            <li>
              1. Confirm the transaction code against the official M-Pesa
              PayBill records.
            </li>
            <li>
              2. Confirm that the payment amount is correct.
            </li>
            <li>
              3. Approve only transactions that have been independently verified.
            </li>
            <li>
              4. Provide a clear reason whenever a submission is rejected.
            </li>
            <li>
              5. An applicant becomes eligible for admission processing only
              after the payment is verified and marked as paid.
            </li>
          </ul>
        </div>

      </div>
    </div>
  );
}
