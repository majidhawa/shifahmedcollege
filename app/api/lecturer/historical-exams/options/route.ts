
import { NextResponse } from 'next/server';

import pool from '@/lib/db';
import { requireLecturer } from '@/lib/lecturer-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* =========================================================
   GET /api/lecturer/historical-exams/options

   Returns:
   1. Courses accessible to the lecturer.
   2. Units accessible to the lecturer.
   3. Students enrolled in those accessible units.
   4. Students specifically assigned to the lecturer.
   5. Available academic terms.

   Assignment sources:
   - lms_lecturer_programs
   - lms_lecturer_units
   - lms_lecturer_student_units

   This endpoint only supplies options. Saving and importing
   historical examination results should be handled by
   separate endpoints.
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

    const lecturerId = Number(lecturer.id);

    if (!Number.isInteger(lecturerId) || lecturerId <= 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid lecturer account.',
        },
        { status: 401 }
      );
    }

    /* =====================================================
       1. ACCESSIBLE COURSES
    ===================================================== */

    const coursesResult = await pool.query(
      `
        WITH accessible_programs AS (

          /* Whole-course assignments */

          SELECT lp.program_id
          FROM lms_lecturer_programs lp
          WHERE lp.lecturer_id = $1

          UNION

          /* Courses containing directly assigned units */

          SELECT u.program_id
          FROM lms_lecturer_units lu
          INNER JOIN lms_units u
            ON u.id = lu.unit_id
          WHERE lu.lecturer_id = $1

          UNION

          /* Courses containing student-specific assignments */

          SELECT u.program_id
          FROM lms_lecturer_student_units lsu
          INNER JOIN lms_units u
            ON u.id = lsu.unit_id
          WHERE lsu.lecturer_id = $1
        )

        SELECT
          p.id,
          p.name,
          p.code,
          p.status

        FROM accessible_programs ap

        INNER JOIN lms_programs p
          ON p.id = ap.program_id

        ORDER BY p.name ASC
      `,
      [lecturerId]
    );

    /* =====================================================
       2. ACCESSIBLE UNITS

       A lecturer can access a unit through:
       - Course-level assignment
       - Direct unit assignment
       - Student-specific unit assignment
    ===================================================== */

    const unitsResult = await pool.query(
      `
        WITH accessible_units AS (

          /* All units under assigned courses */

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

        SELECT
          u.id,
          u.program_id,
          u.code,
          u.name,
          u.description,
          u.year_of_study,
          u.term_number,
          u.status,

          p.name AS course_name,
          p.code AS course_code

        FROM accessible_units au

        INNER JOIN lms_units u
          ON u.id = au.unit_id

        INNER JOIN lms_programs p
          ON p.id = u.program_id

        ORDER BY
          p.name ASC,
          u.year_of_study ASC NULLS LAST,
          u.term_number ASC NULLS LAST,
          u.name ASC
      `,
      [lecturerId]
    );

    /* =====================================================
       3. ELIGIBLE STUDENTS

       Students are included when:
       - They are enrolled in an accessible unit through
         lms_unit_enrollments; OR
       - They have a lecturer-specific assignment through
         lms_lecturer_student_units.

       DISTINCT prevents duplicate student/unit entries
       when both assignment paths apply.
    ===================================================== */

    const studentsResult = await pool.query(
      `
        WITH accessible_units AS (

          /* Course-level unit access */

          SELECT
            u.id AS unit_id,
            u.program_id

          FROM lms_units u

          INNER JOIN lms_lecturer_programs lp
            ON lp.program_id = u.program_id

          WHERE lp.lecturer_id = $1

          UNION

          /* Direct unit access */

          SELECT
            lu.unit_id,
            u.program_id

          FROM lms_lecturer_units lu

          INNER JOIN lms_units u
            ON u.id = lu.unit_id

          WHERE lu.lecturer_id = $1

          UNION

          /* Student-specific unit access */

          SELECT
            lsu.unit_id,
            u.program_id

          FROM lms_lecturer_student_units lsu

          INNER JOIN lms_units u
            ON u.id = lsu.unit_id

          WHERE lsu.lecturer_id = $1
        ),

        eligible_student_units AS (

          /* Students enrolled in accessible units */

          SELECT
            e.application_id,
            e.id AS enrollment_id,
            ue.unit_id,
            e.term_id,
            e.student_number

          FROM lms_enrollments e

          INNER JOIN lms_unit_enrollments ue
            ON ue.enrollment_id = e.id

          INNER JOIN accessible_units au
            ON au.unit_id = ue.unit_id

          UNION

          /* Students specifically assigned to lecturer */

          SELECT
            lsu.application_id,
            lsu.enrollment_id,
            lsu.unit_id,
            e.term_id,
            e.student_number

          FROM lms_lecturer_student_units lsu

          INNER JOIN accessible_units au
            ON au.unit_id = lsu.unit_id

          LEFT JOIN lms_enrollments e
            ON e.id = lsu.enrollment_id
           AND e.application_id = lsu.application_id

          WHERE lsu.lecturer_id = $1
        )

        SELECT DISTINCT

          a.id AS student_id,

          a.application_number,
          a.admission_number,

          a.first_name,
          a.middle_name,
          a.surname,

          TRIM(
            CONCAT_WS(
              ' ',
              NULLIF(TRIM(a.first_name), ''),
              NULLIF(TRIM(a.middle_name), ''),
              NULLIF(TRIM(a.surname), '')
            )
          ) AS student_name,

          esu.student_number,

          esu.enrollment_id,
          esu.term_id,

          u.id AS unit_id,
          u.code AS unit_code,
          u.name AS unit_name,

          u.program_id,
          p.name AS course_name,
          p.code AS course_code,

          t.name AS term_name,
          t.academic_year

        FROM eligible_student_units esu

        INNER JOIN applications a
          ON a.id = esu.application_id

        INNER JOIN lms_units u
          ON u.id = esu.unit_id

        INNER JOIN lms_programs p
          ON p.id = u.program_id

        LEFT JOIN lms_terms t
          ON t.id = esu.term_id

        ORDER BY
          p.name ASC,
          u.name ASC,
          student_name ASC
      `,
      [lecturerId]
    );

    /* =====================================================
       4. AVAILABLE ACADEMIC TERMS
    ===================================================== */

    const termsResult = await pool.query(
      `
        SELECT
          id,
          name,
          academic_year,
          term_number,
          start_date,
          end_date,
          status

        FROM lms_terms

        ORDER BY
          academic_year DESC,
          term_number ASC NULLS LAST,
          start_date DESC NULLS LAST
      `
    );

    /* =====================================================
       5. NORMALIZE COURSES
    ===================================================== */

    const courses = coursesResult.rows.map((course) => ({
      id: Number(course.id),
      name: course.name,
      code: course.code,
      status: course.status,
    }));

    /* =====================================================
       6. NORMALIZE UNITS
    ===================================================== */

    const units = unitsResult.rows.map((unit) => ({
      id: Number(unit.id),
      program_id: Number(unit.program_id),
      code: unit.code,
      name: unit.name,
      description: unit.description,
      year_of_study:
        unit.year_of_study === null
          ? null
          : Number(unit.year_of_study),
      term_number:
        unit.term_number === null
          ? null
          : Number(unit.term_number),
      status: unit.status,
      course_name: unit.course_name,
      course_code: unit.course_code,
    }));

    /* =====================================================
       7. NORMALIZE STUDENTS
    ===================================================== */

    const students = studentsResult.rows.map((student) => ({
      student_id: Number(student.student_id),

      application_number: student.application_number,
      admission_number: student.admission_number,

      first_name: student.first_name,
      middle_name: student.middle_name,
      surname: student.surname,

      student_name:
        student.student_name ||
        student.admission_number ||
        student.application_number ||
        'Unnamed Student',

      student_number: student.student_number,

      enrollment_id:
        student.enrollment_id === null
          ? null
          : Number(student.enrollment_id),

      term_id:
        student.term_id === null
          ? null
          : Number(student.term_id),

      unit_id: Number(student.unit_id),
      unit_code: student.unit_code,
      unit_name: student.unit_name,

      program_id: Number(student.program_id),
      course_name: student.course_name,
      course_code: student.course_code,

      term_name: student.term_name,
      academic_year: student.academic_year,
    }));

    /* =====================================================
       8. NORMALIZE TERMS
    ===================================================== */

    const terms = termsResult.rows.map((term) => ({
      id: Number(term.id),
      name: term.name,
      academic_year: term.academic_year,

      term_number:
        term.term_number === null
          ? null
          : Number(term.term_number),

      start_date: term.start_date,
      end_date: term.end_date,
      status: term.status,
    }));

    /* =====================================================
       9. GROUP UNITS UNDER COURSES
    ===================================================== */

    const coursesWithUnits = courses.map((course) => ({
      ...course,

      units: units.filter(
        (unit) => unit.program_id === course.id
      ),
    }));

    /* =====================================================
       10. API RESPONSE
    ===================================================== */

    return NextResponse.json(
      {
        success: true,

        lecturer: {
          id: lecturerId,
          name: lecturer.name,
          email: lecturer.email,
        },

        courses: coursesWithUnits,

        // Alias for interfaces using "programmes".
        programmes: coursesWithUnits,

        units,

        students,

        terms,

        counts: {
          courses: courses.length,
          units: units.length,
          students: students.length,
          terms: terms.length,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error(
      'GET LECTURER HISTORICAL EXAM OPTIONS ERROR:',
      error
    );

    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : 'Unable to load historical examination options.',
      },
      { status: 500 }
    );
  }
}
