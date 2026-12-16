
import { NextResponse } from 'next/server';
import pool from '@/lib/db';
import { requireAdmin } from '@/lib/admin-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/* =========================================================
   ROUTE TYPES
========================================================= */

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

/* =========================================================
   PAYMENT STATUS NORMALIZATION
========================================================= */

function normalizeStatus(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase();
}

/* =========================================================
   PATCH PAYMENT APPROVAL

   action = approve
   action = reject

   IMPORTANT:
   - Only administrators can verify payments.
   - Applicants submitting transaction codes does not
     automatically approve payments.
   - Only approved payments become paid.
========================================================= */

export async function PATCH(
  request: Request,
  context: RouteContext
) {
  /* =======================================================
     ADMIN AUTHENTICATION
  ======================================================= */

  const admin = await requireAdmin();

  if (!admin) {
    return NextResponse.json(
      {
        success: false,
        message: 'Unauthorized. Administrator access is required.',
      },
      { status: 401 }
    );
  }

  const client = await pool.connect();

  let transactionStarted = false;

  try {
    /* =====================================================
       APPLICATION ID
    ===================================================== */

    const { id } = await context.params;

    const applicationId = Number(id);

    if (
      !Number.isInteger(applicationId) ||
      applicationId <= 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid application ID.',
        },
        { status: 400 }
      );
    }

    /* =====================================================
       REQUEST BODY
    ===================================================== */

    let body: {
      action?: string;
      reason?: string;
      rejectionReason?: string;
    };

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid request body.',
        },
        { status: 400 }
      );
    }

    const action = String(body?.action ?? '')
      .trim()
      .toLowerCase();

    const rejectionReason = String(
      body?.reason ??
      body?.rejectionReason ??
      ''
    ).trim();

    if (
      action !== 'approve' &&
      action !== 'reject'
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid payment action. Use approve or reject.',
        },
        { status: 400 }
      );
    }

    if (
      action === 'reject' &&
      !rejectionReason
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Please provide a reason for rejecting this payment.',
        },
        { status: 400 }
      );
    }

    /* =====================================================
       START DATABASE TRANSACTION
    ===================================================== */

    await client.query('BEGIN');

    transactionStarted = true;

    /* =====================================================
       FETCH APPLICATION AND LOCK ROW
    ===================================================== */

    const paymentResult = await client.query(
      `
        SELECT
          id,
          application_number,
          first_name,
          middle_name,
          surname,
          application_fee,
          payment_status,
          manual_mpesa_phone,
          manual_mpesa_code,
          manual_payment_submitted_at,
          manual_payment_verified_at,
          manual_payment_verified_by,
          manual_payment_rejection_reason

        FROM applications

        WHERE id = $1

        FOR UPDATE
      `,
      [applicationId]
    );

    if (paymentResult.rows.length === 0) {
      await client.query('ROLLBACK');

      transactionStarted = false;

      return NextResponse.json(
        {
          success: false,
          message: 'Application not found.',
        },
        { status: 404 }
      );
    }

    const payment = paymentResult.rows[0];

    /* =====================================================
       NORMALIZE EXISTING PAYMENT STATUS
    ===================================================== */

    const currentStatus = normalizeStatus(
      payment.payment_status
    );

    /* =====================================================
       PREVENT REAPPROVING AN ALREADY APPROVED PAYMENT
    ===================================================== */

    if (
      ['paid', 'approved', 'verified'].includes(
        currentStatus
      )
    ) {
      await client.query('ROLLBACK');

      transactionStarted = false;

      return NextResponse.json(
        {
          success: false,
          message: 'This payment has already been approved.',
        },
        { status: 409 }
      );
    }

    /* =====================================================
       ONLY PROCESS PAYMENTS AWAITING VERIFICATION
    ===================================================== */

    const awaitingStatuses = [
      'awaiting_approval',
      'awaiting_verification',
      'verification_pending',
      'submitted',
    ];

    if (!awaitingStatuses.includes(currentStatus)) {
      await client.query('ROLLBACK');

      transactionStarted = false;

      return NextResponse.json(
        {
          success: false,
          message: `This payment cannot be processed because its current status is "${payment.payment_status || 'unknown'}".`,
          currentStatus: payment.payment_status,
        },
        { status: 409 }
      );
    }

    /* =====================================================
       VERIFY THAT AN M-PESA TRANSACTION CODE EXISTS
    ===================================================== */

    const transactionCode = String(
      payment.manual_mpesa_code ?? ''
    ).trim();

    if (!transactionCode) {
      await client.query('ROLLBACK');

      transactionStarted = false;

      return NextResponse.json(
        {
          success: false,
          message: 'This application does not have an M-Pesa transaction code.',
        },
        { status: 400 }
      );
    }

    /* =====================================================
       APPROVE PAYMENT
    ===================================================== */

    if (action === 'approve') {
      const updateResult = await client.query(
        `
          UPDATE applications

          SET
            payment_status = 'paid',
            manual_payment_verified_at = NOW(),
            manual_payment_verified_by = $1,
            manual_payment_rejection_reason = NULL

          WHERE id = $2

          RETURNING
            id,
            application_number,
            first_name,
            middle_name,
            surname,
            application_fee,
            payment_status,
            manual_payment_verified_at,
            manual_payment_verified_by
        `,
        [
          admin.id,
          applicationId,
        ]
      );

      await client.query('COMMIT');

      transactionStarted = false;

      const approvedPayment = updateResult.rows[0];

      return NextResponse.json(
        {
          success: true,
          message: 'Payment verified and approved successfully. The application is now eligible to appear in the official Admissions list.',
          payment: {
            id: approvedPayment.id,
            applicationNumber:
              approvedPayment.application_number,
            applicantName: [
              approvedPayment.first_name,
              approvedPayment.middle_name,
              approvedPayment.surname,
            ]
              .filter(Boolean)
              .join(' '),
            applicationFee: Number(
              approvedPayment.application_fee ?? 1500
            ),
            paymentStatus: 'paid',
            verified: true,
            verifiedAt:
              approvedPayment.manual_payment_verified_at,
            verifiedBy:
              approvedPayment.manual_payment_verified_by,
          },
        },
        { status: 200 }
      );
    }

    /* =====================================================
       REJECT PAYMENT
    ===================================================== */

    const updateResult = await client.query(
      `
        UPDATE applications

        SET
          payment_status = 'rejected',
          manual_payment_rejection_reason = $1,
          manual_payment_verified_at = NULL,
          manual_payment_verified_by = NULL

        WHERE id = $2

        RETURNING
          id,
          application_number,
          first_name,
          middle_name,
          surname,
          application_fee,
          payment_status,
          manual_payment_rejection_reason
      `,
      [
        rejectionReason,
        applicationId,
      ]
    );

    await client.query('COMMIT');

    transactionStarted = false;

    const rejectedPayment = updateResult.rows[0];

    return NextResponse.json(
      {
        success: true,
        message: 'Payment submission rejected successfully.',
        payment: {
          id: rejectedPayment.id,
          applicationNumber:
            rejectedPayment.application_number,
          applicantName: [
            rejectedPayment.first_name,
            rejectedPayment.middle_name,
            rejectedPayment.surname,
          ]
            .filter(Boolean)
            .join(' '),
          applicationFee: Number(
            rejectedPayment.application_fee ?? 1500
          ),
          paymentStatus: 'rejected',
          verified: false,
          rejectionReason:
            rejectedPayment.manual_payment_rejection_reason,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    /* =====================================================
       ROLLBACK ONLY IF TRANSACTION STARTED
    ===================================================== */

    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error(
          'PAYMENT TRANSACTION ROLLBACK ERROR:',
          rollbackError
        );
      }
    }

    console.error(
      'PAYMENT APPROVAL ERROR:',
      error
    );

    return NextResponse.json(
      {
        success: false,
        message: 'Unable to process payment verification. Please try again.',
      },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
