
import { NextResponse } from 'next/server';

import pool from '@/lib/db';
import { requireLecturer } from '@/lib/lecturer-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/* =========================================================
   GET /api/lecturer/historical-exams/options

   Automatically loads options for the authenticated lecturer.

   PROGRAMS:
   - lms_lecturer_programs
   - lms_lecturer_units
   - lms_lecturer_student_units

   UNITS:
   - Program assignments
   - Direct unit assignments
   - Student-specific unit assignments

   STUDENTS:
   - ONLY students in lms_lecturer_student_units
   - Never automatically includes all students enrolled
     in an accessible unit.

   TERMS:
   - Available academic terms.
========================================================= */

export async function GET() {
  try {
    /* =====================================================
       1. AUTHENTICATE LECTURER
    ===================================================== */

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

    if (
      !Number.isInteger(lecturerId) ||
      lecturerId <= 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid lecturer account.',
        },
        { status: 401 }
      );
    }

    /* =====================================================
       2. GET LECTURER PROGRAMS

       A program is accessible when:
       - The lecturer is assigned to the entire program.
       - The lecturer is assigned to at least one unit.
       - The lecturer has students assigned under that program.
    ===================================================== */

    const coursesResult = await pool.query(
      `
      WITH accessible_programs AS (

        SELECT lp.program_id
        FROM lms_lecturer_programs lp
        WHERE lp.lecturer_id = $1

        UNION

        SELECT u.program_id
        FROM lms_lecturer_units llu
        INNER JOIN lms_units u
          ON u.id = llu.unit_id
        WHERE llu.lecturer_id = $1

        UNION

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
       3. GET LECTURER UNITS

       Includes:
       - Units under assigned programs.
       - Directly assigned units.
       - Units with assigned students.

       UNION removes duplicate unit assignments.
    ===================================================== */

    const unitsResult = await pool.query(
      `
      WITH accessible_units AS (

        /* Program-level assignments */

        SELECT u.id AS unit_id

        FROM lms_units u

        INNER JOIN lms_lecturer_programs lp
          ON lp.program_id = u.program_id

        WHERE lp.lecturer_id = $1

        UNION

        /* Direct unit assignments */

        SELECT llu.unit_id

        FROM lms_lecturer_units llu

        WHERE llu.lecturer_id = $1

        UNION

        /* Student-specific assignments */

        SELECT lsu.unit_id

        FROM lms_lecturer_student_units lsu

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
       4. GET ONLY STUDENTS ASSIGNED TO THIS LECTURER

       IMPORTANT:

       We deliberately do NOT use lms_unit_enrollments
       to retrieve all students enrolled in accessible units.

       The source of student assignments is exclusively:

       lms_lecturer_student_units

       This ensures lecturers only see their assigned students.

       Each assignment is connected to:
       - applications
       - lms_enrollments
       - lms_units
       - lms_programs
       - lms_terms
    ===================================================== */

    const studentsResult = await pool.query(
      `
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

        e.student_number,

        lsu.enrollment_id,

        e.term_id,

        u.id AS unit_id,
        u.code AS unit_code,
        u.name AS unit_name,

        u.program_id,

        p.name AS course_name,
        p.code AS course_code,

        t.name AS term_name,
        t.academic_year

      FROM lms_lecturer_student_units lsu

      INNER JOIN applications a
        ON a.id = lsu.application_id

      INNER JOIN lms_units u
        ON u.id = lsu.unit_id

      INNER JOIN lms_programs p
        ON p.id = u.program_id

      LEFT JOIN lms_enrollments e
        ON e.id = lsu.enrollment_id
       AND e.application_id = lsu.application_id

      LEFT JOIN lms_terms t
        ON t.id = e.term_id

      WHERE lsu.lecturer_id = $1

      ORDER BY
        p.name ASC,
        u.name ASC,
        student_name ASC
      `,
      [lecturerId]
    );

    /* =====================================================
       5. GET AVAILABLE ACADEMIC TERMS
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
       6. NORMALIZE PROGRAMS
    ===================================================== */

    const courses = coursesResult.rows.map(
      (course) => ({
        id: Number(course.id),
        name: course.name,
        code: course.code,
        status: course.status,
      })
    );

    /* =====================================================
       7. NORMALIZE UNITS
    ===================================================== */

    const units = unitsResult.rows.map(
      (unit) => ({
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
      })
    );

    /* =====================================================
       8. NORMALIZE ASSIGNED STUDENTS
    ===================================================== */

    const students = studentsResult.rows.map(
      (student) => ({
        student_id: Number(student.student_id),

        application_number:
          student.application_number,

        admission_number:
          student.admission_number,

        first_name: student.first_name,
        middle_name: student.middle_name,
        surname: student.surname,

        student_name:
          student.student_name ||
          student.admission_number ||
          student.application_number ||
          'Unnamed Student',

        student_number:
          student.student_number,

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
      })
    );

    /* =====================================================
       9. NORMALIZE ACADEMIC TERMS
    ===================================================== */

    const terms = termsResult.rows.map(
      (term) => ({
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
      })
    );

    /* =====================================================
       10. GROUP UNITS UNDER THEIR PROGRAMS
    ===================================================== */

    const coursesWithUnits = courses.map(
      (course) => ({
        ...course,

        units: units.filter(
          (unit) =>
            unit.program_id === course.id
        ),
      })
    );

    /* =====================================================
       11. GROUP ASSIGNED STUDENTS UNDER PROGRAMS
    ===================================================== */

    const coursesWithStudents =
      coursesWithUnits.map((course) => ({
        ...course,

        students: students.filter(
          (student) =>
            student.program_id === course.id
        ),
      }));

    /* =====================================================
       12. API RESPONSE
    ===================================================== */

    return NextResponse.json(
      {
        success: true,

        lecturer: {
          id: lecturerId,
          name: lecturer.name,
          email: lecturer.email,
        },

        courses: coursesWithStudents,

        programmes: coursesWithStudents,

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
      {
        status: 200,
        headers: {
          'Cache-Control':
            'no-store, no-cache, must-revalidate',
        },
      }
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
