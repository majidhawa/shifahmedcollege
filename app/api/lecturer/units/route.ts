
import { NextResponse } from 'next/server';

import pool from '@/lib/db';
import { requireLecturer } from '@/lib/lecturer-auth';

export const runtime = 'nodejs';

/* =========================================================
   HELPER
   Safely read JSON from a request
========================================================= */

async function getRequestBody(
  request: Request
): Promise<Record<string, unknown> | null> {
  try {
    const text = await request.text();

    if (!text.trim()) return null;

    const parsed: unknown = JSON.parse(text);

    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return null;
    }

    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

/* =========================================================
   HELPER
   Verify lecturer has course-level assignment
========================================================= */

async function hasCourseAssignment(
  lecturerId: number,
  programId: number
): Promise<boolean> {
  const result = await pool.query(
    `
      SELECT 1
      FROM lms_lecturer_programs
      WHERE lecturer_id = $1
        AND program_id = $2
      LIMIT 1
    `,
    [lecturerId, programId]
  );

  return (result.rowCount ?? 0) > 0;
}

/* =========================================================
   HELPER
   Verify lecturer can access a unit.

   Supports:
   - Direct unit assignment
   - Whole course assignment
========================================================= */

async function hasUnitAccess(
  lecturerId: number,
  unitId: number
): Promise<boolean> {
  const result = await pool.query(
    `
      SELECT 1
      FROM lms_units u
      WHERE u.id = $1
        AND (
          EXISTS (
            SELECT 1
            FROM lms_lecturer_units lu
            WHERE lu.lecturer_id = $2
              AND lu.unit_id = u.id
          )

          OR EXISTS (
            SELECT 1
            FROM lms_lecturer_programs lp
            WHERE lp.lecturer_id = $2
              AND lp.program_id = u.program_id
          )
        )
      LIMIT 1
    `,
    [unitId, lecturerId]
  );

  return (result.rowCount ?? 0) > 0;
}

/* =========================================================
   GET /api/lecturer/units

   Returns ALL courses and units assigned to the
   authenticated lecturer.

   Assignment sources:

   1. lms_lecturer_programs
      Lecturer assigned to an entire course.

   2. lms_lecturer_units
      Lecturer assigned directly to units.

   3. lms_lecturer_student_units
      Lecturer assigned to specific student units.

   Multiple assignment sources are combined using UNION
   to prevent duplicate courses and units.
========================================================= */

export async function GET() {
  try {
    const lecturer = await requireLecturer();

    if (!lecturer) {
      return NextResponse.json(
        {
          success: false,
          message: 'Unauthorized.',
        },
        { status: 401 }
      );
    }

    const result = await pool.query(
      `
        /* =============================================
           IDENTIFY ALL COURSES ACCESSIBLE TO LECTURER
        ============================================= */

        WITH accessible_programs AS (

          /* Course-level assignments */

          SELECT
            lp.program_id
          FROM lms_lecturer_programs lp
          WHERE lp.lecturer_id = $1

          UNION

          /* Courses containing directly assigned units */

          SELECT
            u.program_id
          FROM lms_lecturer_units lu
          INNER JOIN lms_units u
            ON u.id = lu.unit_id
          WHERE lu.lecturer_id = $1

          UNION

          /* Courses containing student-specific units */

          SELECT
            u.program_id
          FROM lms_lecturer_student_units lsu
          INNER JOIN lms_units u
            ON u.id = lsu.unit_id
          WHERE lsu.lecturer_id = $1
        ),

        /* =============================================
           IDENTIFY ALL ACCESSIBLE UNITS
        ============================================= */

        accessible_units AS (

          /* All units under course-level assignments */

          SELECT
            u.id AS unit_id,
            u.program_id
          FROM lms_units u
          INNER JOIN lms_lecturer_programs lp
            ON lp.program_id = u.program_id
          WHERE lp.lecturer_id = $1

          UNION

          /* Direct unit assignments */

          SELECT
            lu.unit_id,
            u.program_id
          FROM lms_lecturer_units lu
          INNER JOIN lms_units u
            ON u.id = lu.unit_id
          WHERE lu.lecturer_id = $1

          UNION

          /* Student-specific unit assignments */

          SELECT
            lsu.unit_id,
            u.program_id
          FROM lms_lecturer_student_units lsu
          INNER JOIN lms_units u
            ON u.id = lsu.unit_id
          WHERE lsu.lecturer_id = $1
        )

        /* =============================================
           RETURN COURSES AND THEIR UNITS
        ============================================= */

        SELECT
          u.id,
          u.program_id,
          u.code,
          u.name,
          u.description,
          u.credit_hours,
          u.year_of_study,
          u.term_number,
          u.status,
          u.created_at,
          u.updated_at,

          p.id AS course_id,
          p.name AS course_name,
          p.code AS course_code,

          COUNT(DISTINCT t.id)::int AS topic_count

        FROM accessible_programs ap

        INNER JOIN lms_programs p
          ON p.id = ap.program_id

        LEFT JOIN accessible_units au
          ON au.program_id = p.id

        LEFT JOIN lms_units u
          ON u.id = au.unit_id

        LEFT JOIN lms_topics t
          ON t.unit_id = u.id

        GROUP BY
          u.id,
          u.program_id,
          u.code,
          u.name,
          u.description,
          u.credit_hours,
          u.year_of_study,
          u.term_number,
          u.status,
          u.created_at,
          u.updated_at,
          p.id,
          p.name,
          p.code

        ORDER BY
          p.name ASC,
          u.year_of_study ASC NULLS LAST,
          u.term_number ASC NULLS LAST,
          u.name ASC
      `,
      [lecturer.id]
    );

    /* =============================================
       GROUP UNITS UNDER THEIR RESPECTIVE COURSES
    ============================================= */

    const coursesMap = new Map<
      number,
      {
        id: number;
        name: string;
        code: string | null;
        units: typeof result.rows;
      }
    >();

    const units: typeof result.rows = [];

    for (const row of result.rows) {
      const courseId = Number(row.course_id);

      if (!coursesMap.has(courseId)) {
        coursesMap.set(courseId, {
          id: courseId,
          name: row.course_name,
          code: row.course_code,
          units: [],
        });
      }

      /* A course without units must still be returned. */

      if (row.id === null) {
        continue;
      }

      const unit = {
        ...row,
        topic_count: Number(row.topic_count ?? 0),
      };

      units.push(unit);

      coursesMap.get(courseId)!.units.push(unit);
    }

    const courses = Array.from(coursesMap.values());

    /* =============================================
       API RESPONSE
    ============================================= */

    return NextResponse.json(
      {
        success: true,

        lecturer: {
          id: lecturer.id,
          name: lecturer.name,
          email: lecturer.email,
        },

        courses,

        units,

        count: units.length,

        course_count: courses.length,
      },
      { status: 200 }
    );

  } catch (error) {
    console.error('GET LECTURER UNITS ERROR:', error);

    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : 'Unable to load lecturer units.',
      },
      { status: 500 }
    );
  }
}

/* =========================================================
   POST /api/lecturer/units

   Create a new course unit.

   Only lecturers assigned to the entire course
   can create new units under that course.
========================================================= */

export async function POST(request: Request) {
  try {
    const lecturer = await requireLecturer();

    if (!lecturer) {
      return NextResponse.json(
        {
          success: false,
          message: 'Unauthorized.',
        },
        { status: 401 }
      );
    }

    const body = await getRequestBody(request);

    if (!body) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid or empty request body.',
        },
        { status: 400 }
      );
    }

    const programId = Number(body.program_id);

    const name =
      typeof body.name === 'string'
        ? body.name.trim()
        : '';

    const code =
      typeof body.code === 'string'
        ? body.code.trim()
        : '';

    const description =
      typeof body.description === 'string'
        ? body.description.trim()
        : '';

    const creditHours =
      body.credit_hours === null ||
      body.credit_hours === undefined ||
      body.credit_hours === ''
        ? 0
        : Number(body.credit_hours);

    const yearOfStudy =
      body.year_of_study === null ||
      body.year_of_study === undefined ||
      body.year_of_study === ''
        ? 1
        : Number(body.year_of_study);

    const termNumber =
      body.term_number === null ||
      body.term_number === undefined ||
      body.term_number === ''
        ? 1
        : Number(body.term_number);

    const status =
      typeof body.status === 'string' &&
      body.status.trim()
        ? body.status.trim().toLowerCase()
        : 'active';

    /* =============================================
       VALIDATION
    ============================================= */

    if (
      !Number.isInteger(programId) ||
      programId <= 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'A valid course is required.',
        },
        { status: 400 }
      );
    }

    if (!name) {
      return NextResponse.json(
        {
          success: false,
          message: 'Unit name is required.',
        },
        { status: 400 }
      );
    }

    if (
      !Number.isFinite(creditHours) ||
      creditHours < 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Credit hours must be a valid number.',
        },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(yearOfStudy) ||
      yearOfStudy < 1
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Year of study must be at least 1.',
        },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(termNumber) ||
      termNumber < 1
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Term number must be at least 1.',
        },
        { status: 400 }
      );
    }

    if (!['active', 'inactive'].includes(status)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Status must be either active or inactive.',
        },
        { status: 400 }
      );
    }

    /* =============================================
       VERIFY COURSE ASSIGNMENT
    ============================================= */

    const assigned = await hasCourseAssignment(
      Number(lecturer.id),
      programId
    );

    if (!assigned) {
      return NextResponse.json(
        {
          success: false,
          message: 'You are not assigned to this course.',
        },
        { status: 403 }
      );
    }

    /* =============================================
       CREATE UNIT
    ============================================= */

    const result = await pool.query(
      `
        INSERT INTO lms_units (
          program_id,
          code,
          name,
          description,
          credit_hours,
          year_of_study,
          term_number,
          status
        )
        VALUES (
          $1,
          NULLIF($2, ''),
          $3,
          NULLIF($4, ''),
          $5,
          $6,
          $7,
          $8
        )
        RETURNING *
      `,
      [
        programId,
        code,
        name,
        description,
        creditHours,
        yearOfStudy,
        termNumber,
        status,
      ]
    );

    const newUnit = result.rows[0];

    /* =============================================
       GIVE LECTURER DIRECT ACCESS TO NEW UNIT
    ============================================= */

    await pool.query(
      `
        INSERT INTO lms_lecturer_units (
          lecturer_id,
          unit_id,
          direct_access
        )
        VALUES ($1, $2, TRUE)

        ON CONFLICT (lecturer_id, unit_id)
        DO UPDATE SET
          direct_access = TRUE,
          updated_at = CURRENT_TIMESTAMP
      `,
      [lecturer.id, newUnit.id]
    );

    return NextResponse.json(
      {
        success: true,
        message: 'Course unit created successfully.',
        unit: newUnit,
      },
      { status: 201 }
    );

  } catch (error) {
    console.error('CREATE LECTURER UNIT ERROR:', error);

    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : 'Unable to create course unit.',
      },
      { status: 500 }
    );
  }
}

/* =========================================================
   UPDATE UNIT

   Supports:

   PUT   /api/lecturer/units
   PATCH /api/lecturer/units

   Only lecturers authorized for the existing unit
   can edit it.

   Moving a unit to another course requires
   course-level assignment to the destination.
========================================================= */

async function updateUnit(request: Request) {
  try {
    const lecturer = await requireLecturer();

    if (!lecturer) {
      return NextResponse.json(
        {
          success: false,
          message: 'Unauthorized.',
        },
        { status: 401 }
      );
    }

    const body = await getRequestBody(request);

    if (!body) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid or empty request body.',
        },
        { status: 400 }
      );
    }

    const unitId = Number(body.id);
    const programId = Number(body.program_id);

    const name =
      typeof body.name === 'string'
        ? body.name.trim()
        : '';

    const code =
      typeof body.code === 'string'
        ? body.code.trim()
        : '';

    const description =
      typeof body.description === 'string'
        ? body.description.trim()
        : '';

    const creditHours =
      body.credit_hours === null ||
      body.credit_hours === undefined ||
      body.credit_hours === ''
        ? 0
        : Number(body.credit_hours);

    const yearOfStudy =
      body.year_of_study === null ||
      body.year_of_study === undefined ||
      body.year_of_study === ''
        ? 1
        : Number(body.year_of_study);

    const termNumber =
      body.term_number === null ||
      body.term_number === undefined ||
      body.term_number === ''
        ? 1
        : Number(body.term_number);

    const status =
      typeof body.status === 'string' &&
      body.status.trim()
        ? body.status.trim().toLowerCase()
        : 'active';

    /* =============================================
       VALIDATION
    ============================================= */

    if (
      !Number.isInteger(unitId) ||
      unitId <= 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'A valid unit is required.',
        },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(programId) ||
      programId <= 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'A valid course is required.',
        },
        { status: 400 }
      );
    }

    if (!name) {
      return NextResponse.json(
        {
          success: false,
          message: 'Unit name is required.',
        },
        { status: 400 }
      );
    }

    if (
      !Number.isFinite(creditHours) ||
      creditHours < 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Credit hours must be a valid number.',
        },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(yearOfStudy) ||
      yearOfStudy < 1
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Year of study must be at least 1.',
        },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(termNumber) ||
      termNumber < 1
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Term number must be at least 1.',
        },
        { status: 400 }
      );
    }

    if (!['active', 'inactive'].includes(status)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Status must be either active or inactive.',
        },
        { status: 400 }
      );
    }

    /* =============================================
       VERIFY CURRENT UNIT ACCESS
    ============================================= */

    const ownership = await hasUnitAccess(
      Number(lecturer.id),
      unitId
    );

    if (!ownership) {
      return NextResponse.json(
        {
          success: false,
          message: 'You are not authorized to edit this unit.',
        },
        { status: 403 }
      );
    }

    /* =============================================
       VERIFY DESTINATION COURSE ASSIGNMENT

       Prevent unauthorized movement of units
       between courses.
    ============================================= */

    const assigned = await hasCourseAssignment(
      Number(lecturer.id),
      programId
    );

    if (!assigned) {
      return NextResponse.json(
        {
          success: false,
          message: 'You are not assigned to the selected course.',
        },
        { status: 403 }
      );
    }

    /* =============================================
       UPDATE UNIT
    ============================================= */

    const result = await pool.query(
      `
        UPDATE lms_units
        SET
          program_id = $1,
          code = NULLIF($2, ''),
          name = $3,
          description = NULLIF($4, ''),
          credit_hours = $5,
          year_of_study = $6,
          term_number = $7,
          status = $8,
          updated_at = CURRENT_TIMESTAMP

        WHERE id = $9

        RETURNING *
      `,
      [
        programId,
        code,
        name,
        description,
        creditHours,
        yearOfStudy,
        termNumber,
        status,
        unitId,
      ]
    );

    if (result.rowCount === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Unit not found.',
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Course unit updated successfully.',
        unit: result.rows[0],
      },
      { status: 200 }
    );

  } catch (error) {
    console.error('UPDATE LECTURER UNIT ERROR:', error);

    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : 'Unable to update course unit.',
      },
      { status: 500 }
    );
  }
}

/* =========================================================
   PUT
========================================================= */

export async function PUT(request: Request) {
  return updateUnit(request);
}

/* =========================================================
   PATCH
========================================================= */

export async function PATCH(request: Request) {
  return updateUnit(request);
}

/* =========================================================
   DELETE /api/lecturer/units

   Supports:

   DELETE /api/lecturer/units?id=123

   OR

   DELETE /api/lecturer/units
   Body: { "id": 123 }

   A lecturer must have direct unit access or
   course-level assignment to delete the unit.
========================================================= */

export async function DELETE(request: Request) {
  try {
    const lecturer = await requireLecturer();

    if (!lecturer) {
      return NextResponse.json(
        {
          success: false,
          message: 'Unauthorized.',
        },
        { status: 401 }
      );
    }

    /* =============================================
       GET UNIT ID FROM QUERY STRING
    ============================================= */

    const { searchParams } = new URL(request.url);

    const queryId = searchParams.get('id');

    let unitId: number | null = null;

    if (queryId) {
      const parsedQueryId = Number(queryId);

      if (
        Number.isInteger(parsedQueryId) &&
        parsedQueryId > 0
      ) {
        unitId = parsedQueryId;
      }
    }

    /* =============================================
       FALLBACK TO REQUEST BODY
    ============================================= */

    if (unitId === null) {
      const body = await getRequestBody(request);

      const bodyId = Number(body?.id);

      if (
        Number.isInteger(bodyId) &&
        bodyId > 0
      ) {
        unitId = bodyId;
      }
    }

    /* =============================================
       VALIDATE UNIT ID
    ============================================= */

    if (unitId === null) {
      return NextResponse.json(
        {
          success: false,
          message: 'A valid unit ID is required.',
        },
        { status: 400 }
      );
    }

    /* =============================================
       VERIFY LECTURER ACCESS
    ============================================= */

    const ownership = await hasUnitAccess(
      Number(lecturer.id),
      unitId
    );

    if (!ownership) {
      return NextResponse.json(
        {
          success: false,
          message: 'You are not authorized to delete this unit.',
        },
        { status: 403 }
      );
    }

    /* =============================================
       CHECK WHETHER UNIT HAS TOPICS
    ============================================= */

    const topics = await pool.query(
      `
        SELECT COUNT(*)::int AS count
        FROM lms_topics
        WHERE unit_id = $1
      `,
      [unitId]
    );

    const topicCount = Number(
      topics.rows[0]?.count ?? 0
    );

    if (topicCount > 0) {
      return NextResponse.json(
        {
          success: false,
          message:
            `This unit cannot be deleted because it contains ${topicCount} ${
              topicCount === 1 ? 'topic' : 'topics'
            }. Delete or move the topics first.`,
          topic_count: topicCount,
        },
        { status: 409 }
      );
    }

    /* =============================================
       DELETE UNIT
    ============================================= */

    const result = await pool.query(
      `
        DELETE FROM lms_units
        WHERE id = $1
        RETURNING id, name
      `,
      [unitId]
    );

    if (result.rowCount === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Unit not found.',
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Course unit deleted successfully.',
        id: unitId,
        unit: result.rows[0],
      },
      { status: 200 }
    );

  } catch (error) {
    console.error('DELETE LECTURER UNIT ERROR:', error);

    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : 'Unable to delete course unit.',
      },
      { status: 500 }
    );
  }
}
