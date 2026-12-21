
import { NextResponse } from 'next/server';
import type { PoolClient } from 'pg';

import pool from '@/lib/db';
import { requireAdmin } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const revalidate = 0;

/* =========================================================
   TYPES
========================================================= */

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

type ApplicationStatus =
  | 'Pending'
  | 'Approved'
  | 'Rejected';

type PaymentStatus =
  | 'Pending'
  | 'Awaiting Approval'
  | 'Paid'
  | 'Rejected';

type UploadedDocument = {
  name: string;
  url: string;
  mimeType: string;
  size: number;
};

type SupportingDocuments = {
  birthCertificate: UploadedDocument | null;
  leavingCertificate: UploadedDocument | null;
  schoolTestimonials: UploadedDocument | null;
  additionalAcademicCertificates: UploadedDocument[];
  otherSupportingDocuments: UploadedDocument[];
};

/* =========================================================
   OFFICIAL SMTC PROGRAMMES
========================================================= */

const COURSE_OPTIONS = [
  'Diploma in Mortuary Science Level 6 (Technologist)',
  'Certificate in Mortuary Science Level 5 (Technician)',
  'Certificate in Caregiving Level 4',
  'Phlebotomy',
  'Certificate in EMT',
  'Diploma in EMT',
  'Paramedicine Level 6',
  'Dialysis Technology',
  'ACLS and BLS',
  'German Language (A1) Proficiency',
  'German Language (A2) Proficiency',
  'German Language (B1) Proficiency',
  'German Language (B2) Proficiency',
  'Certificate in Community Health Level 5',
  'Diploma in Community Health Level 6',
  'Certificate in Health Service Support Level 5',
] as const;

/* =========================================================
   LEGACY PROGRAMMES
========================================================= */

const LEGACY_COURSE_OPTIONS = [
  'Certificate in Emergency Medical Technology (EMT)',
  'Diploma in Emergency Medical Technology (EMT) Level 6',
  'Diploma in Paramedicine Level 6',
  'Certificate in Safe Phlebotomy',
  'Certificate in Dialysis Technology',
  'Certificate in German Language A1 Proficiency',
  'Certificate in German Language A2 Proficiency',
  'Certificate in German Language B1 Proficiency',
  'Certificate in German Language B2 Proficiency',
] as const;

const ALL_COURSE_OPTIONS = [
  ...COURSE_OPTIONS,
  ...LEGACY_COURSE_OPTIONS,
];

const APPLICATION_STATUSES: readonly ApplicationStatus[] = [
  'Pending',
  'Approved',
  'Rejected',
];

const PAYMENT_STATUSES: readonly PaymentStatus[] = [
  'Pending',
  'Awaiting Approval',
  'Paid',
  'Rejected',
];

/* =========================================================
   EDITABLE APPLICATION FIELDS
========================================================= */

const EDITABLE_FIELDS = [
  // Personal
  'surname',
  'middle_name',
  'first_name',
  'date_of_birth',
  'gender',
  'nationality',
  'country',
  'id_passport_number',
  'marital_status',

  // Contact
  'postal_address',
  'postal_code',
  'town',
  'county',
  'mobile',
  'email',

  // Academic
  'kcse_index',
  'kcse_year',
  'kcse_mean_grade',
  'english_grade',
  'kiswahili_grade',
  'biology_grade',
  'chemistry_grade',
  'physics_grade',
  'mathematics_grade',
  'previous_institution',
  'highest_qualification',

  // Programme
  'course',
  'intake',

  // Sponsor
  'sponsor_type',
  'sponsor_name',
  'sponsor_relationship',
  'sponsor_mobile',
  'sponsor_email',

  // Guardian
  'guardian_name',
  'guardian_relationship',
  'guardian_mobile',
  'guardian_email',

  // Existing documents
  'id_document',
  'kcse_certificate',
  'passport_photo',
  'previous_qualification_certificate',
  'academic_transcripts',

  // Declaration
  'declaration',

  // Application
  'application_fee',

  // Admission
  'admission_number',
] as const;

/* =========================================================
   HELPERS
========================================================= */

function normalizeStatus(
  value: unknown,
  allowedValues: readonly string[]
): string | undefined | null {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  const normalized = String(value).trim();

  if (!normalized) {
    return null;
  }

  return (
    allowedValues.find(
      (item) =>
        item.toLowerCase() === normalized.toLowerCase()
    ) ?? null
  );
}

function cleanValue(value: unknown): unknown {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  }

  return value;
}

function normalizeNullableString(
  value: unknown
): string | null {
  if (value === undefined || value === null) {
    return null;
  }

  const normalized = String(value).trim();
  return normalized || null;
}

function isValidEmail(value: unknown): boolean {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return true;
  }

  return (
    typeof value === 'string' &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  );
}

function errorCode(error: unknown): string | undefined {
  if (
    error &&
    typeof error === 'object' &&
    'code' in error
  ) {
    return String(
      (error as { code?: unknown }).code ?? ''
    );
  }

  return undefined;
}

/* =========================================================
   SUPPORTING DOCUMENT NORMALIZATION
========================================================= */

function normalizeSupportingDocuments(
  value: unknown
): SupportingDocuments {
  const empty: SupportingDocuments = {
    birthCertificate: null,
    leavingCertificate: null,
    schoolTestimonials: null,
    additionalAcademicCertificates: [],
    otherSupportingDocuments: [],
  };

  if (!value) {
    return empty;
  }

  let parsed: Record<string, unknown>;

  try {
    if (typeof value === 'string') {
      const result: unknown = JSON.parse(value);

      if (
        !result ||
        typeof result !== 'object' ||
        Array.isArray(result)
      ) {
        return empty;
      }

      parsed = result as Record<string, unknown>;
    } else if (
      typeof value === 'object' &&
      !Array.isArray(value)
    ) {
      parsed = value as Record<string, unknown>;
    } else {
      return empty;
    }
  } catch {
    console.error(
      'INVALID SUPPORTING DOCUMENTS JSON:',
      value
    );

    return empty;
  }

  const normalizeSingle = (
    document: unknown
  ): UploadedDocument | null => {
    if (
      !document ||
      typeof document !== 'object' ||
      Array.isArray(document)
    ) {
      return null;
    }

    const item = document as Record<string, unknown>;

    const name = normalizeNullableString(item.name);
    const url = normalizeNullableString(item.url);

    if (!url) {
      return null;
    }

    return {
      name: name || 'Supporting document',
      url,
      mimeType:
        normalizeNullableString(item.mimeType) ||
        'application/octet-stream',
      size:
        typeof item.size === 'number' &&
        Number.isFinite(item.size)
          ? item.size
          : 0,
    };
  };

  const normalizeMultiple = (
    documents: unknown
  ): UploadedDocument[] => {
    if (!Array.isArray(documents)) {
      return [];
    }

    return documents
      .map(normalizeSingle)
      .filter(
        (document): document is UploadedDocument =>
          document !== null
      );
  };

  return {
    birthCertificate: normalizeSingle(
      parsed.birthCertificate
    ),

    leavingCertificate: normalizeSingle(
      parsed.leavingCertificate
    ),

    schoolTestimonials: normalizeSingle(
      parsed.schoolTestimonials
    ),

    additionalAcademicCertificates:
      normalizeMultiple(
        parsed.additionalAcademicCertificates
      ),

    otherSupportingDocuments:
      normalizeMultiple(
        parsed.otherSupportingDocuments
      ),
  };
}

/* =========================================================
   APPLICATION RESPONSE
========================================================= */

function applicationResponse(
  application: Record<string, any>
) {
  const paymentStatus = String(
    application.payment_status || 'Pending'
  ).trim();

  const normalizedStatus = paymentStatus
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  const manualMpesaCode = normalizeNullableString(
    application.manual_mpesa_code
  );

  const manualMpesaPhone = normalizeNullableString(
    application.manual_mpesa_phone
  );

  const rejectionReason = normalizeNullableString(
    application.manual_payment_rejection_reason
  );

  const submittedAt =
    application.manual_payment_submitted_at || null;

  const verifiedAt =
    application.manual_payment_verified_at || null;

  const verifiedBy =
    application.manual_payment_verified_by || null;

  const supportingDocuments =
    normalizeSupportingDocuments(
      application.supporting_documents
    );

  return {
    ...application,

    supporting_documents: supportingDocuments,
    supportingDocuments,

    manualMpesaCode,
    manualMpesaPhone,

    manualPaymentSubmittedAt: submittedAt,
    manualPaymentVerifiedAt: verifiedAt,
    manualPaymentVerifiedBy: verifiedBy,
    manualPaymentRejectionReason: rejectionReason,

    manualMpesaPayment: {
      code: manualMpesaCode,
      phone: manualMpesaPhone,
      submittedAt,
      verifiedAt,
      verifiedBy,
      rejectionReason,
      status: paymentStatus,

      awaitingApproval:
        normalizedStatus === 'awaiting_approval',

      approved: [
        'paid',
        'approved',
        'verified',
      ].includes(normalizedStatus),

      rejected: normalizedStatus === 'rejected',

      submitted: Boolean(manualMpesaCode),
    },
  };
}

/* =========================================================
   RESOLVE APPLICATION ID

   Supports:
   - Numeric database ID
   - Application number
========================================================= */

async function resolveApplicationId(
  identifier: string
): Promise<number | null> {
  const value = String(identifier ?? '').trim();

  if (!value) {
    return null;
  }

  let result;

  if (/^\d+$/.test(value)) {
    const numericId = Number(value);

    if (
      !Number.isSafeInteger(numericId) ||
      numericId <= 0
    ) {
      return null;
    }

    result = await pool.query(
      `
        SELECT id
        FROM applications
        WHERE id = $1
        LIMIT 1
      `,
      [numericId]
    );
  } else {
    result = await pool.query(
      `
        SELECT id
        FROM applications
        WHERE application_number = $1
        LIMIT 1
      `,
      [value]
    );
  }

  if (!result.rows.length) {
    return null;
  }

  const resolvedId = Number(result.rows[0].id);

  return (
    Number.isSafeInteger(resolvedId) &&
    resolvedId > 0
  )
    ? resolvedId
    : null;
}

/* =========================================================
   GET SINGLE APPLICATION
========================================================= */

export async function GET(
  _request: Request,
  context: RouteContext
) {
  try {
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json(
        {
          success: false,
          message: 'Unauthorized.',
        },
        { status: 401 }
      );
    }

    const { id: identifier } = await context.params;

    const id = await resolveApplicationId(identifier);

    if (!id) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Application not found. Check the application ID or application number.',
        },
        { status: 404 }
      );
    }

    const result = await pool.query(
      `
        SELECT
          id,
          application_number,

          surname,
          middle_name,
          first_name,

          date_of_birth,
          gender,
          nationality,
          country,
          id_passport_number,
          marital_status,

          postal_address,
          postal_code,
          town,
          county,
          mobile,
          email,

          kcse_index,
          kcse_year,
          kcse_mean_grade,
          english_grade,
          kiswahili_grade,
          biology_grade,
          chemistry_grade,
          physics_grade,
          mathematics_grade,
          previous_institution,
          highest_qualification,

          course,
          intake,

          sponsor_type,
          sponsor_name,
          sponsor_relationship,
          sponsor_mobile,
          sponsor_email,

          guardian_name,
          guardian_relationship,
          guardian_mobile,
          guardian_email,

          id_document,
          kcse_certificate,
          passport_photo,

          previous_qualification_certificate,
          academic_transcripts,

          supporting_documents,

          declaration,

          application_fee,

          payment_status,

          manual_mpesa_code,
          manual_mpesa_phone,
          manual_payment_submitted_at,
          manual_payment_verified_at,
          manual_payment_verified_by,
          manual_payment_rejection_reason,

          mpesa_checkout_request_id,
          mpesa_merchant_request_id,
          mpesa_transaction_code,
          mpesa_receipt_number,
          mpesa_phone_number,
          mpesa_transaction_date,
          mpesa_result_code,
          mpesa_result_description,
          mpesa_amount,
          paid_at,

          payment_receipt_number,
          payment_verified_at,

          application_status,
          approved_at,
          rejection_reason,

          admission_number,

          created_at,
          updated_at

        FROM applications
        WHERE id = $1
        LIMIT 1
      `,
      [id]
    );

    if (!result.rows.length) {
      return NextResponse.json(
        {
          success: false,
          message: 'Application not found.',
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      application: applicationResponse(
        result.rows[0]
      ),
    });
  } catch (error) {
    console.error(
      'GET ADMIN APPLICATION ERROR:',
      error
    );

    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : 'Unable to load application.',
      },
      { status: 500 }
    );
  }
}

/* =========================================================
   PATCH APPLICATION

   Synchronizes:
   1. applications.admission_number
   2. admissions.admission_number

   When the admission number changes, the old stored PDF
   is invalidated so the letter can be regenerated.
========================================================= */

export async function PATCH(
  request: Request,
  context: RouteContext
) {
  let client: PoolClient | null = null;
  let transactionStarted = false;

  try {
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json(
        {
          success: false,
          message: 'Unauthorized.',
        },
        { status: 401 }
      );
    }

    const { id: identifier } = await context.params;

    const id = await resolveApplicationId(identifier);

    if (!id) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Application not found. Check the application ID or application number.',
        },
        { status: 404 }
      );
    }

    /* -----------------------------------------------------
       READ REQUEST BODY
    ----------------------------------------------------- */

    let parsedBody: unknown;

    try {
      parsedBody = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid request body.',
        },
        { status: 400 }
      );
    }

    if (
      !parsedBody ||
      typeof parsedBody !== 'object' ||
      Array.isArray(parsedBody)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid request body.',
        },
        { status: 400 }
      );
    }

    const body = parsedBody as Record<string, unknown>;

    /* -----------------------------------------------------
       START TRANSACTION AND LOCK APPLICATION
    ----------------------------------------------------- */

    client = await pool.connect();

    await client.query('BEGIN');
    transactionStarted = true;

    const existingResult = await client.query(
      `
        SELECT *
        FROM applications
        WHERE id = $1
        LIMIT 1
        FOR UPDATE
      `,
      [id]
    );

    if (!existingResult.rows.length) {
      return NextResponse.json(
        {
          success: false,
          message: 'Application not found.',
        },
        { status: 404 }
      );
    }

    const existingApplication =
      existingResult.rows[0];

    /* -----------------------------------------------------
       NORMALIZE STATUS VALUES
    ----------------------------------------------------- */

    const applicationStatus = normalizeStatus(
      body.application_status,
      APPLICATION_STATUSES
    ) as ApplicationStatus | undefined | null;

    const paymentStatus = normalizeStatus(
      body.payment_status,
      PAYMENT_STATUSES
    ) as PaymentStatus | undefined | null;

    if (
      applicationStatus === null &&
      body.application_status !== undefined
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid application status.',
          allowedStatuses: APPLICATION_STATUSES,
        },
        { status: 400 }
      );
    }

    if (
      paymentStatus === null &&
      body.payment_status !== undefined
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid payment status.',
          allowedStatuses: PAYMENT_STATUSES,
        },
        { status: 400 }
      );
    }

    /* -----------------------------------------------------
       VALIDATE PROGRAMME

       Existing legacy programme names remain accepted.
    ----------------------------------------------------- */

    if (
      Object.prototype.hasOwnProperty.call(
        body,
        'course'
      )
    ) {
      const course = normalizeNullableString(
        body.course
      );

      if (!course) {
        return NextResponse.json(
          {
            success: false,
            message: 'Please select a programme.',
          },
          { status: 400 }
        );
      }

      const existingCourse = String(
        existingApplication.course || ''
      ).trim();

      const isOfficialCourse = (
        ALL_COURSE_OPTIONS as readonly string[]
      ).includes(course);

      if (
        !isOfficialCourse &&
        course !== existingCourse
      ) {
        return NextResponse.json(
          {
            success: false,
            message: 'Invalid programme selected.',
            allowedCourses: COURSE_OPTIONS,
          },
          { status: 400 }
        );
      }
    }

    /* -----------------------------------------------------
       VALIDATE INTAKE
    ----------------------------------------------------- */

    if (
      Object.prototype.hasOwnProperty.call(
        body,
        'intake'
      )
    ) {
      const intake = normalizeNullableString(
        body.intake
      );

      if (!intake) {
        return NextResponse.json(
          {
            success: false,
            message: 'Please select an intake.',
          },
          { status: 400 }
        );
      }

      if (intake.length > 100) {
        return NextResponse.json(
          {
            success: false,
            message: 'Intake value is too long.',
          },
          { status: 400 }
        );
      }
    }

    /* -----------------------------------------------------
       VALIDATE EMAIL ADDRESSES
    ----------------------------------------------------- */

    const emailFields = [
      'email',
      'sponsor_email',
      'guardian_email',
    ] as const;

    for (const field of emailFields) {
      if (
        Object.prototype.hasOwnProperty.call(
          body,
          field
        ) &&
        !isValidEmail(body[field])
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              `Please provide a valid ${field.replace('_', ' ')}.`,
          },
          { status: 400 }
        );
      }
    }

    /* -----------------------------------------------------
       VALIDATE APPLICATION FEE
    ----------------------------------------------------- */

    let applicationFee:
      | number
      | null
      | undefined;

    if (
      Object.prototype.hasOwnProperty.call(
        body,
        'application_fee'
      )
    ) {
      const rawFee = body.application_fee;

      if (
        rawFee === null ||
        (
          typeof rawFee === 'string' &&
          rawFee.trim() === ''
        )
      ) {
        applicationFee = null;
      } else {
        applicationFee = Number(rawFee);

        if (
          !Number.isFinite(applicationFee) ||
          applicationFee < 0
        ) {
          return NextResponse.json(
            {
              success: false,
              message:
                'Application fee must be a valid non-negative amount.',
            },
            { status: 400 }
          );
        }
      }
    }

    /* -----------------------------------------------------
       VALIDATE SUPPORTING DOCUMENTS JSON

       This updates document metadata only.
       File uploads are handled separately.
    ----------------------------------------------------- */

    let supportingDocumentsUpdate:
      | SupportingDocuments
      | undefined;

    if (
      Object.prototype.hasOwnProperty.call(
        body,
        'supporting_documents'
      )
    ) {
      const rawDocuments = body.supporting_documents;

      if (
        !rawDocuments ||
        typeof rawDocuments !== 'object' ||
        Array.isArray(rawDocuments)
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              'Supporting documents must be a valid object.',
          },
          { status: 400 }
        );
      }

      supportingDocumentsUpdate =
        normalizeSupportingDocuments(rawDocuments);
    } else if (
      Object.prototype.hasOwnProperty.call(
        body,
        'supportingDocuments'
      )
    ) {
      const rawDocuments = body.supportingDocuments;

      if (
        !rawDocuments ||
        typeof rawDocuments !== 'object' ||
        Array.isArray(rawDocuments)
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              'Supporting documents must be a valid object.',
          },
          { status: 400 }
        );
      }

      supportingDocumentsUpdate =
        normalizeSupportingDocuments(rawDocuments);
    }

    /* -----------------------------------------------------
       BUILD SAFE UPDATE MAP
    ----------------------------------------------------- */

    const updates = new Map<string, unknown>();

    for (const field of EDITABLE_FIELDS) {
      if (
        Object.prototype.hasOwnProperty.call(
          body,
          field
        )
      ) {
        updates.set(
          field,
          field === 'application_fee'
            ? applicationFee
            : cleanValue(body[field])
        );
      }
    }

    /* -----------------------------------------------------
       SUPPORTING DOCUMENTS UPDATE
    ----------------------------------------------------- */

    if (supportingDocumentsUpdate !== undefined) {
      updates.set(
        'supporting_documents',
        JSON.stringify(supportingDocumentsUpdate)
      );
    }

    /* -----------------------------------------------------
       APPLICATION STATUS
    ----------------------------------------------------- */

    if (applicationStatus !== undefined) {
      updates.set(
        'application_status',
        applicationStatus
      );

      if (applicationStatus === 'Approved') {
        updates.set('approved_at', new Date());
        updates.set('rejection_reason', null);
      }

      if (applicationStatus === 'Rejected') {
        updates.set('approved_at', null);

        if (
          Object.prototype.hasOwnProperty.call(
            body,
            'rejection_reason'
          )
        ) {
          updates.set(
            'rejection_reason',
            cleanValue(body.rejection_reason)
          );
        }
      }

      if (applicationStatus === 'Pending') {
        updates.set('approved_at', null);
        updates.set('rejection_reason', null);
      }
    }

    /* -----------------------------------------------------
       PAYMENT STATUS
    ----------------------------------------------------- */

    if (paymentStatus !== undefined) {
      updates.set(
        'payment_status',
        paymentStatus
      );
    }

    /* -----------------------------------------------------
       PAYMENT APPROVED

       Supports manual M-Pesa and Daraja STK payments.
    ----------------------------------------------------- */

    if (paymentStatus === 'Paid') {
      const manualCode = normalizeNullableString(
        existingApplication.manual_mpesa_code
      );

      const existingTransactionCode =
        normalizeNullableString(
          existingApplication.mpesa_transaction_code
        );

      const existingReceiptNumber =
        normalizeNullableString(
          existingApplication.mpesa_receipt_number
        );

      const paymentProof =
        manualCode ||
        existingTransactionCode ||
        existingReceiptNumber;

      if (!paymentProof) {
        return NextResponse.json(
          {
            success: false,
            message:
              'Cannot approve payment because no M-Pesa transaction code or receipt number has been recorded.',
          },
          { status: 400 }
        );
      }

      const verifiedAt = new Date();

      updates.set(
        'payment_verified_at',
        verifiedAt
      );

      updates.set('paid_at', verifiedAt);

      updates.set(
        'manual_payment_rejection_reason',
        null
      );

      if (manualCode) {
        updates.set(
          'manual_payment_verified_at',
          verifiedAt
        );

        updates.set(
          'manual_payment_verified_by',
          admin.email
        );

        updates.set(
          'mpesa_transaction_code',
          manualCode
        );

        const manualPhone =
          normalizeNullableString(
            existingApplication.manual_mpesa_phone
          );

        if (manualPhone) {
          updates.set(
            'mpesa_phone_number',
            manualPhone
          );
        }
      }
    }

    /* -----------------------------------------------------
       PAYMENT REJECTED
    ----------------------------------------------------- */

    if (paymentStatus === 'Rejected') {
      updates.set(
        'manual_payment_verified_at',
        null
      );

      updates.set(
        'manual_payment_verified_by',
        null
      );

      updates.set(
        'payment_verified_at',
        null
      );

      updates.set('paid_at', null);

      if (
        Object.prototype.hasOwnProperty.call(
          body,
          'manual_payment_rejection_reason'
        )
      ) {
        updates.set(
          'manual_payment_rejection_reason',
          cleanValue(
            body.manual_payment_rejection_reason
          )
        );
      }
    }

    /* -----------------------------------------------------
       PAYMENT RESET / AWAITING APPROVAL
    ----------------------------------------------------- */

    if (
      paymentStatus === 'Pending' ||
      paymentStatus === 'Awaiting Approval'
    ) {
      updates.set(
        'manual_payment_verified_at',
        null
      );

      updates.set(
        'manual_payment_verified_by',
        null
      );

      updates.set(
        'manual_payment_rejection_reason',
        null
      );

      updates.set(
        'payment_verified_at',
        null
      );

      updates.set('paid_at', null);
    }

    /* -----------------------------------------------------
       CHECK FOR CHANGES
    ----------------------------------------------------- */

    if (updates.size === 0) {
      return NextResponse.json(
        {
          success: false,
          message:
            'No editable fields were provided.',
        },
        { status: 400 }
      );
    }

    /* -----------------------------------------------------
       BUILD PARAMETERIZED SQL

       Column names come only from the server-side
       EDITABLE_FIELDS allowlist and fixed status fields.
    ----------------------------------------------------- */

    const values: unknown[] = [];
    const assignments: string[] = [];

    let parameterIndex = 1;

    for (const [column, value] of updates.entries()) {
      assignments.push(
        `${column} = $${parameterIndex}`
      );

      values.push(value);
      parameterIndex++;
    }

    assignments.push('updated_at = NOW()');

    values.push(id);

    /* -----------------------------------------------------
       UPDATE APPLICATION
    ----------------------------------------------------- */

    const result = await client.query(
      `
        UPDATE applications
        SET ${assignments.join(', ')}
        WHERE id = $${parameterIndex}
        RETURNING *
      `,
      values
    );

    if (!result.rows.length) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Application could not be updated.',
        },
        { status: 404 }
      );
    }

    const updatedApplication = result.rows[0];

    
/* -----------------------------------------------------
   SYNCHRONIZE ADMISSION NUMBER

   Synchronizes:
   1. applications.admission_number
   2. admissions.admission_number

   Explicit SQL casts prevent PostgreSQL error 42P08
   caused by inconsistent parameter type inference.

   Invalidates the previous admission letter PDF
   whenever the admission number changes.
----------------------------------------------------- */

let admissionNumberSynchronized = false;
let admissionLetterInvalidated = false;

if (updates.has('admission_number')) {
  const newAdmissionNumber =
    normalizeNullableString(
      updatedApplication.admission_number
    );

  // Lock admission records belonging to this application.
  const admissionResult = await client.query(
    `
      SELECT
        id,
        admission_number
      FROM admissions
      WHERE application_id = $1::integer
      ORDER BY created_at DESC
      FOR UPDATE
    `,
    [id]
  );

  // Do not allow an existing admission number to be cleared.
  if (
    admissionResult.rows.length > 0 &&
    !newAdmissionNumber
  ) {
    throw new Error(
      'An existing admission cannot have its admission number cleared. Please provide a valid admission number.'
    );
  }

  if (admissionResult.rows.length > 0) {
    const hasAdmissionNumberChanged =
      admissionResult.rows.some(
        (admission: {
          admission_number: string | null;
        }) =>
          normalizeNullableString(
            admission.admission_number
          ) !== newAdmissionNumber
      );

    await client.query(
      `
        UPDATE admissions
        SET
          admission_number = $1::varchar,

          admission_letter_pdf =
            CASE
              WHEN admission_number::text
                   IS DISTINCT FROM $1::text
              THEN NULL
              ELSE admission_letter_pdf
            END,

          updated_at = NOW()

        WHERE application_id = $2::integer
      `,
      [newAdmissionNumber, id]
    );

    admissionNumberSynchronized = true;

    admissionLetterInvalidated =
      hasAdmissionNumberChanged;
  }
}

    /* -----------------------------------------------------
       COMMIT TRANSACTION

       Application and admission updates are committed
       together. If either update fails, both roll back.
    ----------------------------------------------------- */

    await client.query('COMMIT');
    transactionStarted = false;

    /* -----------------------------------------------------
       LOGGING
    ----------------------------------------------------- */

    console.log(
      `Admin ${admin.email} updated application #${id} (${updatedApplication.application_number})`
    );

    if (applicationStatus !== undefined) {
      console.log(
        `Application #${id} status changed to ${applicationStatus}`
      );
    }

    if (paymentStatus !== undefined) {
      console.log(
        `Application #${id} payment status changed to ${paymentStatus}`
      );
    }

    if (supportingDocumentsUpdate !== undefined) {
      console.log(
        `Admin ${admin.email} updated supporting document metadata for application #${id}`
      );
    }

    if (admissionNumberSynchronized) {
      console.log(
        `Admission number synchronized for application #${id}: ${updatedApplication.admission_number}`
      );
    }

    if (admissionLetterInvalidated) {
      console.log(
        `Stored admission letter PDF invalidated for application #${id}`
      );
    }

    /* -----------------------------------------------------
       RESPONSE MESSAGE
    ----------------------------------------------------- */

    let message =
      'Application updated successfully.';

    if (paymentStatus === 'Paid') {
      message =
        'M-Pesa payment verified and approved successfully.';
    } else if (paymentStatus === 'Rejected') {
      message =
        'M-Pesa payment has been rejected.';
    } else if (
      paymentStatus === 'Awaiting Approval'
    ) {
      message =
        'Payment marked as awaiting approval.';
    } else if (paymentStatus === 'Pending') {
      message =
        'Payment status reset to pending.';
    } else if (
      applicationStatus === 'Approved'
    ) {
      message =
        'Application approved successfully.';
    } else if (
      applicationStatus === 'Rejected'
    ) {
      message =
        'Application rejected successfully.';
    } else if (
      supportingDocumentsUpdate !== undefined
    ) {
      message =
        'Supporting document information updated successfully.';
    } else if (admissionNumberSynchronized) {
      message =
        admissionLetterInvalidated
          ? 'Admission number updated successfully. The previous admission letter PDF has been invalidated and must be regenerated.'
          : 'Admission number synchronized successfully.';
    }

    return NextResponse.json({
      success: true,
      message,

      admission_number:
        updatedApplication.admission_number,

      admission_number_synchronized:
        admissionNumberSynchronized,

      admission_letter_invalidated:
        admissionLetterInvalidated,

      application: applicationResponse(
        updatedApplication
      ),
    });
  } catch (error) {
    console.error(
      'UPDATE ADMIN APPLICATION ERROR:',
      error
    );

    if (errorCode(error) === '23505') {
      return NextResponse.json(
        {
          success: false,
          message:
            'This admission number is already assigned to another student. Please use a unique admission number. No changes were committed.',
        },
        { status: 409 }
      );
    }

    if (errorCode(error) === '23503') {
      return NextResponse.json(
        {
          success: false,
          message:
            'The update conflicts with an existing database relationship. No changes were committed.',
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : 'Unable to update application.',
      },
      { status: 500 }
    );
  } finally {
    if (client && transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error(
          'APPLICATION UPDATE ROLLBACK ERROR:',
          rollbackError
        );
      }
    }

    client?.release();
  }
}

/* =========================================================
   DELETE APPLICATION
========================================================= */

export async function DELETE(
  _request: Request,
  context: RouteContext
) {
  let client: PoolClient | null = null;
  let transactionStarted = false;

  try {
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json(
        {
          success: false,
          message: 'Unauthorized.',
        },
        { status: 401 }
      );
    }

    const { id: identifier } = await context.params;

    const id = await resolveApplicationId(identifier);

    if (!id) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Application not found. Check the application ID or application number.',
        },
        { status: 404 }
      );
    }

    client = await pool.connect();

    await client.query('BEGIN');
    transactionStarted = true;

    /* -----------------------------------------------------
       LOCK APPLICATION
    ----------------------------------------------------- */

    const existingResult = await client.query(
      `
        SELECT
          id,
          application_number,
          first_name,
          middle_name,
          surname,
          application_status,
          payment_status
        FROM applications
        WHERE id = $1
        LIMIT 1
        FOR UPDATE
      `,
      [id]
    );

    if (!existingResult.rows.length) {
      return NextResponse.json(
        {
          success: false,
          message: 'Application not found.',
        },
        { status: 404 }
      );
    }

    const application = existingResult.rows[0];

    /* -----------------------------------------------------
       DELETE RELATED STUDENT FEE PAYMENT RECORDS
    ----------------------------------------------------- */

    await client.query(
      `
        DELETE FROM student_fee_payments
        WHERE application_id = $1
      `,
      [id]
    );

    /* -----------------------------------------------------
       DELETE APPLICATION
    ----------------------------------------------------- */

    const deleteResult = await client.query(
      `
        DELETE FROM applications
        WHERE id = $1
        RETURNING id
      `,
      [id]
    );

    if (!deleteResult.rows.length) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Application could not be deleted.',
        },
        { status: 404 }
      );
    }

    /* -----------------------------------------------------
       COMMIT TRANSACTION
    ----------------------------------------------------- */

    await client.query('COMMIT');
    transactionStarted = false;

    console.log(
      `Admin ${admin.email} deleted application #${id} (${application.application_number})`
    );

    return NextResponse.json({
      success: true,

      message:
        'Application and its related student fee payment records were deleted successfully.',

      application: {
        id: application.id,

        application_number:
          application.application_number,

        applicant_name: [
          application.first_name,
          application.middle_name,
          application.surname,
        ]
          .filter(Boolean)
          .join(' '),
      },
    });
  } catch (error) {
    if (errorCode(error) === '23503') {
      console.error(
        'APPLICATION DELETE FOREIGN KEY ERROR:',
        error
      );

      return NextResponse.json(
        {
          success: false,
          message:
            'This application is still referenced by other records in the system. No records were deleted. Check the related tables and handle those records before deleting this application.',
        },
        { status: 409 }
      );
    }

    console.error(
      'DELETE ADMIN APPLICATION ERROR:',
      error
    );

    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : 'Unable to delete application.',
      },
      { status: 500 }
    );
  } finally {
    if (client && transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error(
          'APPLICATION DELETE ROLLBACK ERROR:',
          rollbackError
        );
      }
    }

    client?.release();
  }
}
