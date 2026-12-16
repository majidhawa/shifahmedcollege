
import { NextResponse } from 'next/server';
import pool from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

type RouteContext = {
  params: Promise<{
    applicationNumber: string;
  }>;
};

type PaymentRequestBody = {
  mpesaCode?: string;
  mpesaPhone?: string;
  manualMpesaCode?: string;
  manualMpesaPhone?: string;
  manual_mpesa_code?: string;
  manual_mpesa_phone?: string;
};

/* =========================================================
   NORMALIZE M-PESA TRANSACTION CODE
========================================================= */

function normalizeMpesaCode(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
}

/* =========================================================
   NORMALIZE KENYAN PHONE NUMBER
========================================================= */

function normalizeMpesaPhone(value: unknown): string {
  let phone = String(value ?? '').replace(/\D/g, '');

  if (phone.startsWith('0') && phone.length === 10) {
    phone = `254${phone.substring(1)}`;
  } else if (
    (phone.startsWith('7') || phone.startsWith('1')) &&
    phone.length === 9
  ) {
    phone = `254${phone}`;
  }

  return phone;
}

/* =========================================================
   NORMALIZE PAYMENT STATUS
========================================================= */

function normalizePaymentStatus(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

/* =========================================================
   SUBMIT MANUAL M-PESA PAYMENT FOR VERIFICATION

   POST:
   /api/applications/[applicationNumber]/payment-verification

   Supported request fields:

   {
     mpesaCode,
     mpesaPhone
   }

   OR

   {
     manualMpesaCode,
     manualMpesaPhone
   }

   OR

   {
     manual_mpesa_code,
     manual_mpesa_phone
   }

   IMPORTANT:
   Submitting an M-Pesa code does not mean payment
   has been verified.

   Only an administrator can approve the payment.
========================================================= */

export async function POST(
  request: Request,
  context: RouteContext
) {
  const client = await pool.connect();

  let transactionStarted = false;

  try {
    /* =====================================================
       GET APPLICATION NUMBER
    ===================================================== */

    const { applicationNumber } = await context.params;

    if (
      !applicationNumber ||
      !applicationNumber.trim()
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Application number is required.',
        },
        { status: 400 }
      );
    }

    const normalizedApplicationNumber =
      applicationNumber.trim();

    /* =====================================================
       READ REQUEST BODY
    ===================================================== */

    let body: PaymentRequestBody;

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

    /* =====================================================
       ACCEPT MULTIPLE FIELD NAMING CONVENTIONS
    ===================================================== */

    const mpesaCode = normalizeMpesaCode(
      body?.mpesaCode ??
      body?.manualMpesaCode ??
      body?.manual_mpesa_code
    );

    const mpesaPhone = normalizeMpesaPhone(
      body?.mpesaPhone ??
      body?.manualMpesaPhone ??
      body?.manual_mpesa_phone
    );

    /* =====================================================
       VALIDATE TRANSACTION CODE
    ===================================================== */

    if (!mpesaCode) {
      return NextResponse.json(
        {
          success: false,
          message: 'M-Pesa transaction code is required.',
        },
        { status: 400 }
      );
    }

    if (
      mpesaCode.length < 8 ||
      mpesaCode.length > 20 ||
      !/^[A-Z0-9]+$/.test(mpesaCode)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Please enter a valid M-Pesa transaction code.',
        },
        { status: 400 }
      );
    }

    /* =====================================================
       VALIDATE PHONE NUMBER
    ===================================================== */

    if (!/^254[17]\d{8}$/.test(mpesaPhone)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Please enter a valid Kenyan M-Pesa phone number.',
        },
        { status: 400 }
      );
    }

    /* =====================================================
       START TRANSACTION
    ===================================================== */

    await client.query('BEGIN');

    transactionStarted = true;

    /* =====================================================
       FETCH APPLICATION AND LOCK ROW
    ===================================================== */

    const applicationResult = await client.query(
      `
        SELECT
          id,
          application_number,
          application_fee,
          payment_status,
          manual_mpesa_code,
          manual_mpesa_phone

        FROM applications

        WHERE application_number = $1

        FOR UPDATE
      `,
      [normalizedApplicationNumber]
    );

    if (applicationResult.rows.length === 0) {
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

    const application = applicationResult.rows[0];

    /* =====================================================
       NORMALIZE CURRENT PAYMENT STATUS
    ===================================================== */

    const currentPaymentStatus = normalizePaymentStatus(
      application.payment_status
    );

    /* =====================================================
       PREVENT RESUBMISSION AFTER PAYMENT APPROVAL
    ===================================================== */

    const alreadyApproved = [
      'paid',
      'approved',
      'verified',
    ].includes(currentPaymentStatus);

    if (alreadyApproved) {
      await client.query('ROLLBACK');

      transactionStarted = false;

      return NextResponse.json(
        {
          success: false,
          message: 'This application payment has already been approved.',
          payment: {
            applicationNumber:
              application.application_number,
            status: 'paid',
            paymentStatus: 'paid',
            approved: true,
            paid: true,
            receiptAvailable: true,
          },
        },
        { status: 409 }
      );
    }

    /* =====================================================
       PREVENT DUPLICATE SUBMISSION WHILE UNDER REVIEW
    ===================================================== */

    const awaitingStatuses = [
      'awaiting_approval',
      'awaiting_verification',
      'verification_pending',
      'pending_verification',
      'submitted',
    ];

    if (awaitingStatuses.includes(currentPaymentStatus)) {
      await client.query('ROLLBACK');

      transactionStarted = false;

      return NextResponse.json(
        {
          success: false,
          message: 'Your payment is already awaiting administrator verification. Please wait for the college to review it.',
          payment: {
            applicationNumber:
              application.application_number,
            status: 'awaiting_approval',
            paymentStatus: 'awaiting_approval',
            awaitingApproval: true,
            approved: false,
            paid: false,
            receiptAvailable: false,
          },
        },
        { status: 409 }
      );
    }

    /* =====================================================
       PREVENT REUSE OF ANOTHER APPLICATION'S CODE
    ===================================================== */

    const duplicateResult = await client.query(
      `
        SELECT id

        FROM applications

        WHERE UPPER(
          REPLACE(
            TRIM(COALESCE(manual_mpesa_code, '')),
            ' ',
            ''
          )
        ) = $1

        AND id <> $2

        LIMIT 1
      `,
      [
        mpesaCode,
        application.id,
      ]
    );

    if (duplicateResult.rows.length > 0) {
      await client.query('ROLLBACK');

      transactionStarted = false;

      return NextResponse.json(
        {
          success: false,
          message: 'This M-Pesa transaction code has already been submitted for another application. Please verify your transaction details.',
        },
        { status: 409 }
      );
    }

    /* =====================================================
       SAVE PAYMENT SUBMISSION

       IMPORTANT:
       payment_status remains awaiting_approval.

       It must never become paid here.
    ===================================================== */

    const updateResult = await client.query(
      `
        UPDATE applications

        SET
          manual_mpesa_code = $1,

          manual_mpesa_phone = $2,

          manual_payment_submitted_at = NOW(),

          payment_status = 'awaiting_approval',

          manual_payment_rejection_reason = NULL

        WHERE id = $3

        RETURNING
          id,
          application_number,
          application_fee,
          payment_status,
          manual_payment_submitted_at
      `,
      [
        mpesaCode,
        mpesaPhone,
        application.id,
      ]
    );

    if (updateResult.rows.length === 0) {
      throw new Error('Payment submission update failed.');
    }

    const updatedApplication = updateResult.rows[0];

    /* =====================================================
       OPTIONAL PAYMENT HISTORY RECORD

       The applications table remains the main source
       of truth.

       If manual_payment_submissions exists, preserve
       the payment submission history.
    ===================================================== */

    try {
      await client.query(
        `
          INSERT INTO manual_payment_submissions (
            application_number,
            mpesa_code,
            phone_number,
            submitted_at,
            status
          )

          VALUES (
            $1,
            $2,
            $3,
            NOW(),
            'Pending Verification'
          )
        `,
        [
          normalizedApplicationNumber,
          mpesaCode,
          mpesaPhone,
        ]
      );
    } catch {
      // The optional history table must not prevent
      // the main application payment submission.
    }

    /* =====================================================
       COMMIT TRANSACTION
    ===================================================== */

    await client.query('COMMIT');

    transactionStarted = false;

    /* =====================================================
       SUCCESS RESPONSE

       Do not expose transaction code or phone number.
    ===================================================== */

    return NextResponse.json(
      {
        success: true,

        message: 'Your M-Pesa payment details have been submitted successfully. Your payment is awaiting administrator verification.',

        applicationNumber:
          updatedApplication.application_number,

        application_number:
          updatedApplication.application_number,

        paymentStatus:
          'awaiting_approval',

        status:
          'awaiting_approval',

        payment: {
          applicationNumber:
            updatedApplication.application_number,

          application_number:
            updatedApplication.application_number,

          amount: Number(
            updatedApplication.application_fee ?? 1500
          ),

          currency: 'KES',

          status:
            'awaiting_approval',

          paymentStatus:
            'awaiting_approval',

          awaitingApproval: true,

          approved: false,

          paid: false,

          rejected: false,

          paymentPending: false,

          hasMpesaCode: true,

          hasManualMpesaCode: true,

          manualPaymentSubmittedAt:
            updatedApplication.manual_payment_submitted_at,

          manual_payment_submitted_at:
            updatedApplication.manual_payment_submitted_at,

          manualPaymentVerifiedAt: null,

          manual_payment_verified_at: null,

          manualPaymentVerifiedBy: null,

          manual_payment_verified_by: null,

          manualPaymentRejectionReason: null,

          manual_payment_rejection_reason: null,

          rejectionReason: null,

          rejection_reason: null,

          receiptAvailable: false,
        },
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  } catch (error) {
    /* =====================================================
       ROLLBACK
    ===================================================== */

    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error(
          'PAYMENT SUBMISSION ROLLBACK ERROR:',
          rollbackError
        );
      }
    }

    console.error(
      'PAYMENT VERIFICATION SERVER ERROR:',
      error
    );

    return NextResponse.json(
      {
        success: false,
        message: 'Unable to submit payment for verification. Please try again.',
      },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
