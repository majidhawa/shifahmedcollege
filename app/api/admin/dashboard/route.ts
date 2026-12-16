
import { NextResponse } from 'next/server';
import pool from '@/lib/db';
import { requireAdmin } from '@/lib/admin-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* =========================================================
   TYPES
========================================================= */

type ApplicationStatisticsRow = {
  total_applications: number | string;
  pending_applications: number | string;
  approved_applications: number | string;
  rejected_applications: number | string;
  paid_applications: number | string;
  unpaid_applications: number | string;
  total_amount_received: number | string;
};

type AdmissionStatisticsRow = {
  total_admissions: number | string;
};

/* =========================================================
   HELPERS
========================================================= */

function toNumber(value: unknown): number {
  const number = Number(value ?? 0);

  return Number.isFinite(number) ? number : 0;
}

function jsonResponse(
  data: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control':
        'no-store, no-cache, must-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
    },
  });
}

/* =========================================================
   GET ADMIN DASHBOARD
========================================================= */

export async function GET() {
  try {
    /* =====================================================
       ADMIN AUTHENTICATION
    ===================================================== */

    const admin = requireAdmin();

    if (!admin) {
      return jsonResponse(
        {
          success: false,
          message: 'Unauthorized. Administrator access required.',
        },
        401
      );
    }

    /* =====================================================
       DATABASE QUERIES

       Run independent queries concurrently.
    ===================================================== */

    const [
      applicationsResult,
      admissionsResult,
      recentApplicationsResult,
    ] = await Promise.all([

      /* ================================================
         APPLICATION AND PAYMENT STATISTICS
      ================================================ */

      pool.query<ApplicationStatisticsRow>(`
        SELECT

          /* TOTAL APPLICATIONS */

          COUNT(*)::int AS total_applications,

          /* PENDING APPLICATIONS */

          COUNT(*) FILTER (
            WHERE LOWER(
              TRIM(COALESCE(application_status, ''))
            ) = 'pending'
          )::int AS pending_applications,

          /* APPROVED APPLICATIONS */

          COUNT(*) FILTER (
            WHERE LOWER(
              TRIM(COALESCE(application_status, ''))
            ) = 'approved'
          )::int AS approved_applications,

          /* REJECTED APPLICATIONS */

          COUNT(*) FILTER (
            WHERE LOWER(
              TRIM(COALESCE(application_status, ''))
            ) = 'rejected'
          )::int AS rejected_applications,

          /* PAID APPLICATIONS */

          COUNT(*) FILTER (
            WHERE LOWER(
              TRIM(COALESCE(payment_status, ''))
            ) = 'paid'
          )::int AS paid_applications,

          /* UNPAID APPLICATIONS */

          COUNT(*) FILTER (
            WHERE LOWER(
              TRIM(COALESCE(payment_status, ''))
            ) <> 'paid'
            OR payment_status IS NULL
          )::int AS unpaid_applications,

          /* CONFIRMED APPLICATION FEE COLLECTIONS */

          COALESCE(
            SUM(application_fee) FILTER (
              WHERE LOWER(
                TRIM(COALESCE(payment_status, ''))
              ) = 'paid'
            ),
            0
          )::numeric AS total_amount_received

        FROM applications
      `),

      /* ================================================
         ADMISSION STATISTICS
      ================================================ */

      pool.query<AdmissionStatisticsRow>(`
        SELECT
          COUNT(*)::int AS total_admissions
        FROM admissions
      `),

      /* ================================================
         RECENT APPLICATIONS

         Latest five application records.
      ================================================ */

      pool.query(`
        SELECT

          id,
          application_number,

          first_name,
          middle_name,
          surname,

          course,
          intake,

          application_status,
          payment_status,

          application_fee,
          created_at

        FROM applications

        ORDER BY created_at DESC, id DESC

        LIMIT 5
      `),

    ]);

    /* =====================================================
       EXTRACT STATISTICS
    ===================================================== */

    const stats: ApplicationStatisticsRow =
      applicationsResult.rows[0] || {
        total_applications: 0,
        pending_applications: 0,
        approved_applications: 0,
        rejected_applications: 0,
        paid_applications: 0,
        unpaid_applications: 0,
        total_amount_received: 0,
      };

    const admissionStats: AdmissionStatisticsRow =
      admissionsResult.rows[0] || {
        total_admissions: 0,
      };

    /* =====================================================
       NORMALIZE STATISTICS
    ===================================================== */

    const totalApplications = toNumber(
      stats.total_applications
    );

    const pendingApplications = toNumber(
      stats.pending_applications
    );

    const approvedApplications = toNumber(
      stats.approved_applications
    );

    const rejectedApplications = toNumber(
      stats.rejected_applications
    );

    const paidApplications = toNumber(
      stats.paid_applications
    );

    const unpaidApplications = toNumber(
      stats.unpaid_applications
    );

    const totalAmountReceived = toNumber(
      stats.total_amount_received
    );

    const totalAdmissions = toNumber(
      admissionStats.total_admissions
    );

    const reviewedApplications =
      approvedApplications + rejectedApplications;

    const paymentCompletionRate =
      totalApplications > 0
        ? Number(
            (
              (paidApplications / totalApplications) *
              100
            ).toFixed(2)
          )
        : 0;

    /* =====================================================
       NORMALIZE RECENT APPLICATIONS
    ===================================================== */

    const recentApplications =
      recentApplicationsResult.rows.map(
        (application) => {

          const studentName = [
            application.first_name,
            application.middle_name,
            application.surname,
          ]
            .filter(
              (part) =>
                typeof part === 'string' &&
                part.trim().length > 0
            )
            .map((part: string) => part.trim())
            .join(' ');

          return {
            id: Number(application.id),

            applicationNumber:
              application.application_number || '—',

            studentName:
              studentName || 'Unknown Student',

            course:
              application.course || '—',

            intake:
              application.intake || '—',

            applicationStatus:
              application.application_status || 'Pending',

            paymentStatus:
              application.payment_status || 'Unpaid',

            applicationFee:
              toNumber(application.application_fee),

            createdAt:
              application.created_at
                ? new Date(
                    application.created_at
                  ).toISOString()
                : null,
          };
        }
      );

    /* =====================================================
       DASHBOARD RESPONSE
    ===================================================== */

    return jsonResponse({

      success: true,

      statistics: {

        totalApplications,

        pendingApplications,

        approvedApplications,

        rejectedApplications,

        reviewedApplications,

        paidApplications,

        unpaidApplications,

        totalAmountReceived,

        totalAdmissions,

        paymentCompletionRate,

      },

      recentApplications,

    });

  } catch (error) {

    console.error(
      'ADMIN DASHBOARD ERROR:',
      error
    );

    return jsonResponse(
      {
        success: false,
        message:
          'Unable to load dashboard statistics. Please try again.',
      },
      500
    );
  }
}
