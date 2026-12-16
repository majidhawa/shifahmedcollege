
import { NextRequest, NextResponse } from 'next/server';
import type { PoolClient } from 'pg';
import pool from '@/lib/db';
import { requireAdmin } from '@/lib/admin-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/* =========================================================
   TYPES
========================================================= */

type Application = {
  id: number;
  application_number: string;
  first_name: string | null;
  middle_name: string | null;
  surname: string | null;
  course: string;
  intake: string;
  application_status: string | null;
  payment_status: string | null;
  created_at: string | Date;
};

type Admission = {
  id: number;
  application_id: number;
  admission_number: string;
  application_number: string;
  student_name: string;
  course: string;
  intake: string;
  admission_date: string;
  admission_status: string;
  admission_letter_path: string | null;
  created_at?: string;
  updated_at?: string;
};

type CourseConfig = {
  code: string;
  aliases: string[];
};

/* =========================================================
   COURSE CODE MAPPING

   Format:
   SMTC/COURSECODE##/YYY

   German courses share GEM.
   Phlebotomy courses share PLE.
   Caregiving aliases share CG.
========================================================= */

const COURSE_CONFIGS: CourseConfig[] = [
  {
    code: 'MORT6',
    aliases: [
      'diploma in mortuary science level 6 (technologist)',
    ],
  },
  {
    code: 'MORT5',
    aliases: [
      'certificate in mortuary science level 5 (technician)',
    ],
  },
  {
    code: 'CG',
    aliases: [
      'certificate in caregiving level 4',
      'caregiving',
    ],
  },
  {
    code: 'PLE',
    aliases: [
      'phlebotomy',
      'safe phlebotomy',
    ],
  },
  {
    code: 'CEMT',
    aliases: [
      'certificate in emt',
    ],
  },
  {
    code: 'EMT',
    aliases: [
      'diploma in emt',
      'emergency medical technology',
    ],
  },
  {
    code: 'PMED',
    aliases: [
      'paramedicine level 6',
      'diploma in paramedicine',
    ],
  },
  {
    code: 'DT',
    aliases: [
      'dialysis technology',
    ],
  },
  {
    code: 'ACLSBLS',
    aliases: [
      'acls and bls',
    ],
  },
  {
    code: 'GEM',
    aliases: [
      'german language',
      'german language (a1) proficiency',
      'german language (a2) proficiency',
      'german language (b1) proficiency',
      'german language (b2) proficiency',
      'german language (c1) proficiency',
      'german language (c2) proficiency',
    ],
  },
  {
    code: 'CH5',
    aliases: [
      'certificate in community health level 5',
    ],
  },
  {
    code: 'CH6',
    aliases: [
      'diploma in community health level 6',
    ],
  },
  {
    code: 'HSS5',
    aliases: [
      'certificate in health service support level 5',
    ],
  },
];

/* =========================================================
   COURSE HELPERS
========================================================= */

function normalizeCourse(course: string): string {
  return String(course || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function getCourseConfig(course: string): CourseConfig {
  const normalized = normalizeCourse(course);

  const config = COURSE_CONFIGS.find((item) =>
    item.aliases.some(
      (alias) => normalizeCourse(alias) === normalized,
    ),
  );

  if (!config) {
    throw new Error(
      `Unsupported course "${course}". Add its admission-code mapping before creating an admission.`,
    );
  }

  return config;
}

/* =========================================================
   STUDENT NAME
========================================================= */

function getFullName(application: Application): string {
  return [
    application.first_name,
    application.middle_name,
    application.surname,
  ]
    .filter(
      (value): value is string =>
        typeof value === 'string' &&
        value.trim().length > 0,
    )
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/* =========================================================
   APPLICATION YEAR
========================================================= */

function getApplicationYear(
  createdAt: string | Date,
): number {
  const date =
    createdAt instanceof Date
      ? createdAt
      : new Date(createdAt);

  if (Number.isNaN(date.getTime())) {
    throw new Error(
      'The application has an invalid submission date.',
    );
  }

  return date.getFullYear();
}

/* =========================================================
   SHORT YEAR

   2026 -> 026
   2027 -> 027
========================================================= */

function getShortYear(year: number): string {
  return String(year).slice(-3);
}

/* =========================================================
   BUILD ADMISSION NUMBER
========================================================= */

function buildAdmissionNumber(
  courseCode: string,
  sequence: number,
  year: number,
): string {
  if (!Number.isInteger(sequence) || sequence <= 0) {
    throw new Error('Invalid admission sequence.');
  }

  const sequencePart = String(sequence).padStart(2, '0');

  return `SMTC/${courseCode}${sequencePart}/${getShortYear(year)}`;
}

/* =========================================================
   ADMISSION SELECT
========================================================= */

const ADMISSION_SELECT = `
  SELECT
    id,
    application_id,
    admission_number,
    application_number,
    student_name,
    course,
    intake,
    admission_date,
    admission_status,
    admission_letter_path,
    created_at,
    updated_at
  FROM admissions
`;

/* =========================================================
   AUTHENTICATION HELPER
========================================================= */

async function authorizeAdmin() {
  const admin = await requireAdmin();

  if (!admin) {
    return null;
  }

  return admin;
}

/* =========================================================
   GET /api/admin/admissions

   Returns existing admissions.
========================================================= */

export async function GET() {
  try {
    const admin = await authorizeAdmin();

    if (!admin) {
      return NextResponse.json(
        {
          success: false,
          error: 'Unauthorized. Administrator access is required.',
        },
        { status: 401 },
      );
    }

    const result = await pool.query<Admission>(`
      ${ADMISSION_SELECT}
      ORDER BY created_at DESC, id DESC
    `);

    return NextResponse.json({
      success: true,
      admissions: result.rows,
    });
  } catch (error) {
    console.error('GET /api/admin/admissions failed:', error);

    return NextResponse.json(
      {
        success: false,
        error: 'Failed to load admissions.',
      },
      { status: 500 },
    );
  }
}

/* =========================================================
   POST /api/admin/admissions

   Creates an admission for an approved and paid
   application.

   Request:
   {
     "application_id": 74
   }

   Admission letter generation remains handled by:
   /api/admin/admissions/[id]/letter
========================================================= */

export async function POST(request: NextRequest) {
  let client: PoolClient | null = null;
  let transactionStarted = false;
  let applicationId: number | null = null;

  try {
    /* =====================================================
       AUTHENTICATION
    ===================================================== */

    const admin = await authorizeAdmin();

    if (!admin) {
      return NextResponse.json(
        {
          success: false,
          error: 'Unauthorized. Administrator access is required.',
        },
        { status: 401 },
      );
    }

    /* =====================================================
       REQUEST BODY
    ===================================================== */

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          error: 'Invalid JSON request body.',
        },
        { status: 400 },
      );
    }

    const rawApplicationId =
      (body as { application_id?: unknown })?.application_id;

    applicationId = Number(rawApplicationId);

    if (
      rawApplicationId === undefined ||
      rawApplicationId === null ||
      String(rawApplicationId).trim() === '' ||
      !Number.isSafeInteger(applicationId) ||
      applicationId <= 0
    ) {
      return NextResponse.json(
        {
          success: false,
          error: 'A valid application_id is required.',
        },
        { status: 400 },
      );
    }

    /* =====================================================
       CONNECT AND BEGIN TRANSACTION
    ===================================================== */

    client = await pool.connect();

    await client.query('BEGIN');
    transactionStarted = true;

    /* =====================================================
       LOCK APPLICATION
    ===================================================== */

    const applicationResult =
      await client.query<Application>(
        `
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
            created_at
          FROM applications
          WHERE id = $1
          FOR UPDATE
        `,
        [applicationId],
      );

    if (!applicationResult.rows[0]) {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return NextResponse.json(
        {
          success: false,
          error: 'Application not found.',
        },
        { status: 404 },
      );
    }

    const application = applicationResult.rows[0];

    /* =====================================================
       CHECK APPLICATION APPROVAL

       An application must first be approved by admissions.
    ===================================================== */

    const applicationStatus = String(
      application.application_status || '',
    )
      .trim()
      .toLowerCase();

    if (applicationStatus !== 'approved') {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return NextResponse.json(
        {
          success: false,
          error:
            'The application must be approved before an admission can be created.',
        },
        { status: 400 },
      );
    }

    /* =====================================================
       CHECK VERIFIED PAYMENT

       Only the payment approval workflow should change
       payment_status to paid.
    ===================================================== */

    const paymentStatus = String(
      application.payment_status || '',
    )
      .trim()
      .toLowerCase();

    if (paymentStatus !== 'paid') {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return NextResponse.json(
        {
          success: false,
          error:
            'The application payment must be verified and marked as paid before creating an admission.',
        },
        { status: 400 },
      );
    }

    /* =====================================================
       CHECK EXISTING ADMISSION

       Preserve the original admission number.
    ===================================================== */

    const existingResult =
      await client.query<Admission>(
        `
          ${ADMISSION_SELECT}
          WHERE application_id = $1
          LIMIT 1
          FOR UPDATE
        `,
        [applicationId],
      );

    if (existingResult.rows[0]) {
      const existing = existingResult.rows[0];

      await client.query('COMMIT');
      transactionStarted = false;

      return NextResponse.json({
        success: true,
        existing: true,
        admission: existing,
        has_letter: Boolean(existing.admission_letter_path),
        message:
          'An admission already exists for this application. The existing admission number has been preserved.',
      });
    }

    /* =====================================================
       COURSE CODE
    ===================================================== */

    const courseConfig = getCourseConfig(application.course);
    const courseCode = courseConfig.code;

    const courseAliases = courseConfig.aliases.map(
      normalizeCourse,
    );

    /* =====================================================
       APPLICATION YEAR
    ===================================================== */

    const applicationYear = getApplicationYear(
      application.created_at,
    );

    /* =====================================================
       ADVISORY LOCK

       Serializes admission-number allocation for the
       same course code and application year.
    ===================================================== */

    const lockKey = `${courseCode}:${applicationYear}`;

    await client.query(
      `
        SELECT pg_advisory_xact_lock(
          hashtextextended($1, 0)
        )
      `,
      [lockKey],
    );

    /* =====================================================
       DETERMINE SEQUENCE

       The sequence follows application submission order,
       not administrator approval order.

       All aliases sharing a course code are counted
       together.
    ===================================================== */

    const sequenceResult = await client.query<{
      sequence: string | number;
    }>(
      `
        SELECT
          COUNT(*) + 1 AS sequence
        FROM applications a
        WHERE
          LOWER(BTRIM(REGEXP_REPLACE(a.course, '\\s+', ' ', 'g')))
            = ANY($1::text[])

          AND EXTRACT(YEAR FROM a.created_at) = $2

          AND (
            a.created_at < $3
            OR (
              a.created_at = $3
              AND a.id < $4
            )
          )
      `,
      [
        courseAliases,
        applicationYear,
        application.created_at,
        application.id,
      ],
    );

    const sequence = Number(
      sequenceResult.rows[0]?.sequence ?? 1,
    );

    if (!Number.isSafeInteger(sequence) || sequence <= 0) {
      throw new Error(
        'Failed to determine the admission sequence.',
      );
    }

    /* =====================================================
       GENERATE ADMISSION NUMBER
    ===================================================== */

    const admissionNumber = buildAdmissionNumber(
      courseCode,
      sequence,
      applicationYear,
    );

    /* =====================================================
       VALIDATE STUDENT NAME
    ===================================================== */

    const studentName = getFullName(application);

    if (!studentName) {
      throw new Error(
        'The application does not contain a valid student name.',
      );
    }

    /* =====================================================
       CREATE ADMISSION
    ===================================================== */

    const insertResult =
      await client.query<Admission>(
        `
          INSERT INTO admissions (
            application_id,
            admission_number,
            application_number,
            student_name,
            course,
            intake,
            admission_date,
            admission_status,
            admission_letter_path,
            admission_letter_pdf
          )
          VALUES (
            $1,
            $2,
            $3,
            $4,
            $5,
            $6,
            CURRENT_DATE,
            'Active',
            NULL,
            NULL
          )
          RETURNING
            id,
            application_id,
            admission_number,
            application_number,
            student_name,
            course,
            intake,
            admission_date,
            admission_status,
            admission_letter_path,
            created_at,
            updated_at
        `,
        [
          application.id,
          admissionNumber,
          application.application_number,
          studentName,
          application.course,
          application.intake,
        ],
      );

    const admission = insertResult.rows[0];

    if (!admission) {
      throw new Error(
        'Failed to create the admission record.',
      );
    }

    /* =====================================================
       SYNCHRONIZE APPLICATION ADMISSION NUMBER

       This is optional. A failed synchronization must
       not invalidate a successfully created admission.

       The savepoint protects the main transaction.
    ===================================================== */

    await client.query(
      'SAVEPOINT sync_admission_number',
    );

    try {
      await client.query(
        `
          UPDATE applications
          SET admission_number = $1
          WHERE id = $2
        `,
        [admissionNumber, application.id],
      );

      await client.query(
        'RELEASE SAVEPOINT sync_admission_number',
      );
    } catch {
      await client.query(
        'ROLLBACK TO SAVEPOINT sync_admission_number',
      );

      await client.query(
        'RELEASE SAVEPOINT sync_admission_number',
      );
    }

    /* =====================================================
       COMMIT
    ===================================================== */

    await client.query('COMMIT');
    transactionStarted = false;

    /* =====================================================
       SUCCESS
    ===================================================== */

    return NextResponse.json(
      {
        success: true,
        existing: false,
        admission,
        has_letter: false,
        message:
          `Admission ${admissionNumber} created successfully. The admission letter can now be generated.`,
      },
      { status: 201 },
    );
  } catch (error: unknown) {
    /* =====================================================
       ROLLBACK
    ===================================================== */

    if (client && transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback errors.
      }

      transactionStarted = false;
    }

    const dbError = error as {
      code?: string;
      message?: string;
    };

    /* =====================================================
       HANDLE DUPLICATE ADMISSION

       A unique constraint should exist on admissions.application_id.
       If another request already created the admission,
       return that record.
    ===================================================== */

    if (dbError?.code === '23505' && applicationId) {
      try {
        const existingResult =
          await pool.query<Admission>(
            `
              ${ADMISSION_SELECT}
              WHERE application_id = $1
              LIMIT 1
            `,
            [applicationId],
          );

        if (existingResult.rows[0]) {
          const existing = existingResult.rows[0];

          return NextResponse.json({
            success: true,
            existing: true,
            admission: existing,
            has_letter: Boolean(existing.admission_letter_path),
            message:
              'An admission already exists for this application. The existing admission number has been preserved.',
          });
        }
      } catch {
        // Continue to the generic error response.
      }
    }

    console.error(
      'POST /api/admin/admissions failed:',
      dbError?.code || 'UNKNOWN_ERROR',
    );

    return NextResponse.json(
      {
        success: false,
        error:
          dbError?.code === '23505'
            ? 'A duplicate admission record or admission number was detected. Please check the existing admissions.'
            : 'Failed to create admission. Please try again or contact the system administrator.',
      },
      { status: 500 },
    );
  } finally {
    if (client) {
      client.release();
    }
  }
}
