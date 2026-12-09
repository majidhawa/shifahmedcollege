import { NextRequest, NextResponse } from 'next/server';
import type { PoolClient } from 'pg';
import pool from '@/lib/db';
import { requireAdmin } from '@/lib/admin-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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

   Admission number format:

   SMTC/COURSECODE##/YYY

   Examples:
   SMTC/GEM01/026
   SMTC/PMED02/026
   SMTC/EMT01/026

   IMPORTANT:
   - All aliases in one configuration share the same
     admission sequence.
   - German A1, A2, B1 and B2 share the GEM sequence.
   - Phlebotomy and Safe Phlebotomy share the PLE sequence.
   - Caregiving Level 4 and the legacy Caregiving name
     share the CG sequence.

   Review the proposed new course codes against the
   college's official admission-numbering policy.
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
      `Unsupported course "${course}". Please add its admission-code mapping before creating an admission.`,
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

   The admission year is based on applications.created_at,
   not the date an administrator creates the admission.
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

   Format:

   SMTC/${courseCode}${sequence}/${shortYear}

   Examples:

   SMTC/GEM01/026
   SMTC/PMED02/026
   SMTC/EMT01/026
========================================================= */

function buildAdmissionNumber(
  courseCode: string,
  sequence: number,
  year: number,
): string {
  if (!Number.isInteger(sequence) || sequence <= 0) {
    throw new Error('Invalid admission sequence.');
  }

  // 1 -> 01, 9 -> 09, 10 -> 10, 100 -> 100
  const sequencePart = String(sequence).padStart(2, '0');

  return `SMTC/${courseCode}${sequencePart}/${getShortYear(year)}`;
}

/* =========================================================
   ADMISSION SELECT

   Reused when retrieving an existing admission.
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
   GET /api/admin/admissions

   Returns all admissions.
========================================================= */

export async function GET() {
  try {
    await requireAdmin();

    const result = await pool.query<Admission>(`
      ${ADMISSION_SELECT}
      ORDER BY created_at DESC
    `);

    return NextResponse.json({
      success: true,
      admissions: result.rows,
    });
  } catch (error: any) {
    console.error(
      'GET /api/admin/admissions error:',
      error,
    );

    return NextResponse.json(
      {
        success: false,
        error:
          error?.message ||
          'Failed to load admissions.',
      },
      { status: 500 },
    );
  }
}

/* =========================================================
   POST /api/admin/admissions

   Creates an admission for an approved and paid
   application.

   Request body:

   {
     "application_id": 74
   }

   IMPORTANT:

   This endpoint does NOT generate the admission-letter PDF.

   The admission letter is generated and permanently saved
   by:

   /api/admin/admissions/[id]/letter

   The administrator can generate the letter after the
   admission has been created.
========================================================= */

export async function POST(request: NextRequest) {
  let client: PoolClient | null = null;

  let applicationId: number | null = null;

  try {
    /* =====================================================
       AUTHENTICATION
    ===================================================== */

    await requireAdmin();

    client = await pool.connect();

    /* =====================================================
       READ REQUEST BODY
    ===================================================== */

    let body: any;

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

    applicationId = Number(body?.application_id);

    if (
      !Number.isInteger(applicationId) ||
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
       BEGIN TRANSACTION
    ===================================================== */

    await client.query('BEGIN');

    /* =====================================================
       LOCK APPLICATION

       Prevents simultaneous requests from creating
       duplicate admissions for the same application.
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

    if (
      !applicationResult.rowCount ||
      !applicationResult.rows[0]
    ) {
      await client.query('ROLLBACK');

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
       CHECK APPLICATION STATUS
    ===================================================== */

    const applicationStatus = String(
      application.application_status || '',
    )
      .trim()
      .toLowerCase();

    if (applicationStatus !== 'approved') {
      await client.query('ROLLBACK');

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
       CHECK PAYMENT STATUS
    ===================================================== */

    const paymentStatus = String(
      application.payment_status || '',
    )
      .trim()
      .toLowerCase();

    if (paymentStatus !== 'paid') {
      await client.query('ROLLBACK');

      return NextResponse.json(
        {
          success: false,
          error:
            'The application payment must be marked as Paid before an admission can be created.',
        },
        { status: 400 },
      );
    }

    /* =====================================================
       CHECK FOR EXISTING ADMISSION

       An existing admission number is permanent.
       Never generate a replacement number for the same
       application.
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

    if (
      existingResult.rowCount &&
      existingResult.rows[0]
    ) {
      const existing = existingResult.rows[0];

      await client.query('COMMIT');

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
       RESOLVE COURSE CODE

       Uses the actual course names submitted by ApplyForm.

       Aliases belonging to the same code share one
       admission sequence.
    ===================================================== */

    let courseConfig: CourseConfig;

    try {
      courseConfig = getCourseConfig(application.course);
    } catch (error: any) {
      await client.query('ROLLBACK');

      return NextResponse.json(
        {
          success: false,
          error:
            error?.message ||
            'The selected course does not have an admission code.',
        },
        { status: 400 },
      );
    }

    const courseCode = courseConfig.code;

    const courseAliases = courseConfig.aliases.map(
      (alias) => normalizeCourse(alias),
    );

    /* =====================================================
       APPLICATION YEAR
    ===================================================== */

    const applicationYear = getApplicationYear(
      application.created_at,
    );

    /* =====================================================
       ADVISORY LOCK

       Locks the course-code/year combination.

       Examples:

       GEM:2026
       PMED:2026
       EMT:2026
       CG:2026

       This prevents concurrent applications belonging
       to the same course sequence from receiving the
       same admission number.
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
       DETERMINE ADMISSION SEQUENCE

       Sequence is based on:

       1. Course-code group
       2. Application submission year
       3. applications.created_at
       4. applications.id as tie-breaker

       The sequence is NOT based on when the administrator
       creates the admission.

       Example:

       Application A submitted first -> GEM01
       Application B submitted second -> GEM02
       Application C submitted third -> GEM03

       Even if Application C is approved first, it retains
       its position according to submission order.

       All course aliases sharing a code are counted
       together. For example, German A1, A2, B1 and B2
       share the GEM sequence.
    ===================================================== */

    const sequenceResult = await client.query<{
      sequence: string | number;
    }>(
      `
        SELECT
          COUNT(*) + 1 AS sequence
        FROM applications a
        WHERE
          LOWER(BTRIM(a.course)) = ANY($1::text[])

          AND EXTRACT(
            YEAR FROM a.created_at
          ) = $2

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
      sequenceResult.rows[0]?.sequence || 1,
    );

    if (
      !Number.isInteger(sequence) ||
      sequence <= 0
    ) {
      throw new Error(
        'Failed to determine the admission sequence.',
      );
    }

    /* =====================================================
       BUILD PERMANENT ADMISSION NUMBER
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

       Admission-letter fields remain NULL.

       The separate admission-letter API generates and
       saves the PDF when the administrator requests it.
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
       SYNCHRONISE APPLICATION ADMISSION NUMBER

       admissions.admission_number remains authoritative.

       A SAVEPOINT is used because PostgreSQL marks a
       transaction as failed when a SQL statement fails.

       Without a savepoint, a failed optional UPDATE could
       cause the admission INSERT to be rolled back even
       though the code continues towards COMMIT.
    ===================================================== */

    await client.query('SAVEPOINT sync_admission_number');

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
    } catch (syncError) {
      await client.query(
        'ROLLBACK TO SAVEPOINT sync_admission_number',
      );

      await client.query(
        'RELEASE SAVEPOINT sync_admission_number',
      );

      console.warn(
        'Could not synchronize applications.admission_number. The admission record will still be created:',
        syncError,
      );
    }

    /* =====================================================
       COMMIT TRANSACTION
    ===================================================== */

    await client.query('COMMIT');

    /* =====================================================
       SUCCESS RESPONSE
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
  } catch (error: any) {
    /* =====================================================
       ROLLBACK
    ===================================================== */

    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback errors.
      }
    }

    console.error(
      'POST /api/admin/admissions error:',
      error,
    );

    /* =====================================================
       HANDLE DUPLICATE ADMISSION

       If a unique constraint is triggered, check whether
       another request has already created an admission
       for this application.

       Return that existing admission rather than
       generating another admission number.
    ===================================================== */

    if (error?.code === '23505' && applicationId) {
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

        if (
          existingResult.rowCount &&
          existingResult.rows[0]
        ) {
          const existing = existingResult.rows[0];

          return NextResponse.json({
            success: true,
            existing: true,
            admission: existing,
            has_letter: Boolean(
              existing.admission_letter_path,
            ),
            message:
              'An admission already exists for this application. The existing admission number has been preserved.',
          });
        }
      } catch (lookupError) {
        console.error(
          'Failed to retrieve existing admission after unique constraint:',
          lookupError,
        );
      }
    }

    /* =====================================================
       FINAL ERROR RESPONSE
    ===================================================== */

    return NextResponse.json(
      {
        success: false,
        error:
          error?.message ||
          'Failed to create admission.',
      },
      { status: 500 },
    );
  } finally {
    if (client) {
      client.release();
    }
  }
}