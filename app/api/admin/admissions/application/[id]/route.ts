
import { NextResponse } from 'next/server';
import pool from '@/lib/db';
import { requireAdmin } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

/* =========================================================
   RESOLVE APPLICATION ID

   Supports:
   1. Numeric database ID
   2. Application number, e.g. SMTC/2026/0EC71D68

   Returns applications.id because admissions.application_id
   references applications.id.
========================================================= */

async function resolveApplicationId(
  identifier: string
): Promise<number | null> {
  let value: string;

  try {
    value = decodeURIComponent(identifier).trim();
  } catch {
    return null;
  }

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

  if (result.rows.length === 0) {
    return null;
  }

  return Number(result.rows[0].id);
}

/* =========================================================
   GET ADMISSION BY APPLICATION ID OR APPLICATION NUMBER
========================================================= */

export async function GET(
  request: Request,
  context: RouteContext
) {
  try {
    // Verify administrator access.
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

    // Resolve route parameter.
    const { id: identifier } = await context.params;

    if (!identifier || !identifier.trim()) {
      return NextResponse.json(
        {
          success: false,
          message: 'Application ID or application number is required.',
        },
        { status: 400 }
      );
    }

    // Resolve the actual database application ID.
    const applicationId = await resolveApplicationId(identifier);

    if (!applicationId) {
      return NextResponse.json(
        {
          success: false,
          message: 'Application not found. Check the application ID or application number.',
        },
        { status: 404 }
      );
    }

    // Retrieve the admission associated with the application.
    const result = await pool.query(
      `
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
        WHERE application_id = $1
        ORDER BY created_at DESC
        LIMIT 1
      `,
      [applicationId]
    );

    if (result.rows.length === 0) {
      return NextResponse.json(
        {
          success: false,
          exists: false,
          application_id: applicationId,
          message: 'No admission has been created for this application yet.',
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        exists: true,
        admission: result.rows[0],
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('GET ADMISSION ERROR:', error);

    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : 'Unable to load admission.',
      },
      { status: 500 }
    );
  }
}
