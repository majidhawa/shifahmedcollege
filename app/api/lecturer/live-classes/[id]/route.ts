
import { NextRequest, NextResponse } from 'next/server';
import type { PoolClient } from 'pg';

import pool from '@/lib/db';
import { requireLecturer } from '@/lib/lecturer-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/* =========================================================
   TYPES
========================================================= */

type RouteContext = {
  params:
    | { id: string }
    | Promise<{ id: string }>;
};

type UpdateLiveClassBody = {
  programId?: number;
  unitId?: number;
  title?: string;
  description?: string | null;
  scheduledStart?: string;
  scheduledEnd?: string | null;
  durationMinutes?: number;
  recordingEnabled?: boolean;
  chatEnabled?: boolean;
  studentMicrophoneEnabled?: boolean;
  studentCameraEnabled?: boolean;
  studentScreenShareEnabled?: boolean;
  studentsCanJoinBeforeLecturer?: boolean;
  isLocked?: boolean;
};

type LiveClassRow = {
  id: number;
  program_id: number;
  unit_id: number;
  lecturer_id: number;
  program_name: string;
  unit_name: string;
  unit_code: string | null;
  lecturer_name: string | null;
  title: string;
  description: string | null;
  room_code: string;
  scheduled_start: Date;
  scheduled_end: Date | null;
  actual_start: Date | null;
  actual_end: Date | null;
  status: string;
  recording_enabled: boolean;
  chat_enabled: boolean;
  student_microphone_enabled: boolean;
  student_camera_enabled: boolean;
  student_screen_share_enabled: boolean;
  students_can_join_before_lecturer: boolean;
  is_locked: boolean;
  recording_status: string | null;
  created_at: Date;
  updated_at: Date;
  participant_count: number;
  recording_count: number;
};

type ExistingLiveClass = {
  id: number;
  program_id: number;
  unit_id: number;
  lecturer_id: number;
  title: string;
  description: string | null;
  scheduled_start: Date;
  scheduled_end: Date | null;
  status: string;
  recording_enabled: boolean;
  chat_enabled: boolean;
  student_microphone_enabled: boolean;
  student_camera_enabled: boolean;
  student_screen_share_enabled: boolean;
  students_can_join_before_lecturer: boolean;
  is_locked: boolean;
};

/* =========================================================
   HELPERS
========================================================= */

function errorResponse(
  message: string,
  status: number,
  extra: Record<string, unknown> = {}
) {
  return NextResponse.json(
    {
      success: false,
      message,
      ...extra,
    },
    {
      status,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}

function successResponse(
  data: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(
    data,
    {
      status,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}

async function getClassId(
  context: RouteContext
): Promise<number | null> {
  const params = await context.params;
  const id = Number(params.id);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return null;
  }

  return id;
}

function getLecturerId(
  lecturer: { id?: string | number } | null | undefined
): number | null {
  if (!lecturer) {
    return null;
  }

  const id = Number(lecturer.id);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return null;
  }

  return id;
}

function isPositiveInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value > 0
  );
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

function cleanString(
  value: unknown,
  maxLength: number
): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const cleaned = value.trim();

  if (!cleaned) {
    return null;
  }

  return cleaned.slice(0, maxLength);
}

/*
 * Interpret datetime-local values without an explicit
 * timezone as Africa/Nairobi time (UTC+03:00).
 *
 * Supported examples:
 * 2026-12-20T10:30
 * 2026-12-20T10:30:00
 * 2026-12-20T10:30:00+03:00
 * 2026-12-20T07:30:00.000Z
 */
function parseScheduledDate(value: unknown): Date | null {
  if (typeof value !== 'string') {
    return null;
  }

  const cleaned = value.trim();

  if (!cleaned) {
    return null;
  }

  const hasTimezone =
    /Z$/i.test(cleaned) ||
    /[+-]\d{2}:\d{2}$/.test(cleaned);

  const normalized = hasTimezone
    ? cleaned
    : `${cleaned}+03:00`;

  const date = new Date(normalized);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
}

function serializeLiveClass(row: LiveClassRow) {
  return {
    id: Number(row.id),
    programId: Number(row.program_id),
    unitId: Number(row.unit_id),
    lecturerId: Number(row.lecturer_id),

    programName: row.program_name,
    unitName: row.unit_name,
    unitCode: row.unit_code,
    lecturerName: row.lecturer_name,

    title: row.title,
    description: row.description,
    roomCode: row.room_code,

    scheduledStart: row.scheduled_start,
    scheduledEnd: row.scheduled_end,

    actualStart: row.actual_start,
    actualEnd: row.actual_end,

    status: row.status,

    recordingEnabled: row.recording_enabled,
    chatEnabled: row.chat_enabled,

    studentMicrophoneEnabled:
      row.student_microphone_enabled,

    studentCameraEnabled:
      row.student_camera_enabled,

    studentScreenShareEnabled:
      row.student_screen_share_enabled,

    studentsCanJoinBeforeLecturer:
      row.students_can_join_before_lecturer,

    isLocked: row.is_locked,
    recordingStatus: row.recording_status,

    participantCount: Number(row.participant_count || 0),
    recordingCount: Number(row.recording_count || 0),

    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/*
 * Shared SQL for retrieving a complete live class.
 */
async function fetchLiveClass(
  classId: number,
  lecturerId: number
) {
  return pool.query<LiveClassRow>(
    `
    SELECT
      llc.id,
      llc.program_id,
      llc.unit_id,
      llc.lecturer_id,

      lp.name AS program_name,
      lu.name AS unit_name,
      lu.code AS unit_code,

      usr.name AS lecturer_name,

      llc.title,
      llc.description,
      llc.room_code,

      llc.scheduled_start,
      llc.scheduled_end,

      llc.actual_start,
      llc.actual_end,

      llc.status,

      llc.recording_enabled,
      llc.chat_enabled,

      llc.student_microphone_enabled,
      llc.student_camera_enabled,
      llc.student_screen_share_enabled,

      llc.students_can_join_before_lecturer,

      llc.is_locked,
      llc.recording_status,

      llc.created_at,
      llc.updated_at,

      (
        SELECT COUNT(*)::integer
        FROM lms_live_class_participants llcp
        WHERE llcp.live_class_id = llc.id
          AND llcp.role = 'student'
          AND llcp.removed_at IS NULL
      ) AS participant_count,

      (
        SELECT COUNT(*)::integer
        FROM lms_live_class_recordings llcr
        WHERE llcr.live_class_id = llc.id
      ) AS recording_count

    FROM lms_live_classes llc

    INNER JOIN lms_programs lp
      ON lp.id = llc.program_id

    INNER JOIN lms_units lu
      ON lu.id = llc.unit_id

    INNER JOIN users usr
      ON usr.id = llc.lecturer_id

    WHERE llc.id = $1
      AND llc.lecturer_id = $2

    LIMIT 1
    `,
    [classId, lecturerId]
  );
}

/* =========================================================
   GET
   Retrieve One Live Class
========================================================= */

export async function GET(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const lecturer = await requireLecturer();

    if (!lecturer) {
      return errorResponse(
        'Lecturer authentication required.',
        401
      );
    }

    const lecturerId = getLecturerId(lecturer);

    if (lecturerId === null) {
      return errorResponse(
        'Invalid lecturer session.',
        401
      );
    }

    const classId = await getClassId(context);

    if (classId === null) {
      return errorResponse(
        'Invalid live class ID.',
        400
      );
    }

    /*
     * Fetch the requested live class.
     */
    const result = await fetchLiveClass(
      classId,
      lecturerId
    );

    if (result.rowCount === 0) {
      return errorResponse(
        'Live class not found or you are not authorized to access it.',
        404
      );
    }

    const liveClass = serializeLiveClass(result.rows[0]);

    /*
     * Get programs assigned to the lecturer.
     *
     * IMPORTANT:
     * The outer program alias is p.
     * ORDER BY must therefore use p.name.
     */
    const programsResult = await pool.query<{
      id: number;
      name: string;
    }>(
      `
      SELECT DISTINCT
        p.id,
        p.name

      FROM lms_programs p

      WHERE EXISTS (
        SELECT 1
        FROM lms_lecturer_programs llp
        WHERE llp.program_id = p.id
          AND llp.lecturer_id = $1
      )

      OR EXISTS (
        SELECT 1
        FROM lms_lecturer_units llu

        INNER JOIN lms_units u
          ON u.id = llu.unit_id

        WHERE llu.lecturer_id = $1
          AND u.program_id = p.id
      )

      ORDER BY p.name ASC
      `,
      [lecturerId]
    );

    /*
     * Get units assigned to the lecturer.
     */
    const unitsResult = await pool.query<{
      id: number;
      program_id: number;
      name: string;
      code: string | null;
    }>(
      `
      SELECT
        lu.id,
        lu.program_id,
        lu.name,
        lu.code

      FROM lms_units lu

      WHERE EXISTS (
        SELECT 1
        FROM lms_lecturer_units llu
        WHERE llu.lecturer_id = $1
          AND llu.unit_id = lu.id
      )

      OR EXISTS (
        SELECT 1
        FROM lms_lecturer_programs llp
        WHERE llp.lecturer_id = $1
          AND llp.program_id = lu.program_id
      )

      ORDER BY
        lu.program_id ASC,
        lu.name ASC
      `,
      [lecturerId]
    );

    return successResponse(
      {
        success: true,
        class: liveClass,

        programs: programsResult.rows.map((program) => ({
          id: Number(program.id),
          name: program.name,
        })),

        units: unitsResult.rows.map((unit) => ({
          id: Number(unit.id),
          programId: Number(unit.program_id),
          name: unit.name,
          code: unit.code,
        })),
      }
    );
  } catch (error) {
    console.error(
      'GET /api/lecturer/live-classes/[id] error:',
      error
    );

    return errorResponse(
      'Failed to load the live class.',
      500
    );
  }
}

/* =========================================================
   PATCH
   Update Live Class
========================================================= */

export async function PATCH(
  request: NextRequest,
  context: RouteContext
) {
  let client: PoolClient | null = null;

  let transactionStarted = false;

  try {
    const lecturer = await requireLecturer();

    if (!lecturer) {
      return errorResponse(
        'Lecturer authentication required.',
        401
      );
    }

    const lecturerId = getLecturerId(lecturer);

    if (lecturerId === null) {
      return errorResponse(
        'Invalid lecturer session.',
        401
      );
    }

    const classId = await getClassId(context);

    if (classId === null) {
      return errorResponse(
        'Invalid live class ID.',
        400
      );
    }

    let body: UpdateLiveClassBody;

    try {
      body = await request.json() as UpdateLiveClassBody;
    } catch {
      return errorResponse(
        'Invalid JSON request body.',
        400
      );
    }

    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    ) {
      return errorResponse(
        'Invalid request body.',
        400
      );
    }

    client = await pool.connect();

    await client.query('BEGIN');
    transactionStarted = true;

    /*
     * Lock the class being edited.
     */
    const existingResult = await client.query<ExistingLiveClass>(
      `
      SELECT
        id,
        program_id,
        unit_id,
        lecturer_id,
        title,
        description,
        scheduled_start,
        scheduled_end,
        status,
        recording_enabled,
        chat_enabled,
        student_microphone_enabled,
        student_camera_enabled,
        student_screen_share_enabled,
        students_can_join_before_lecturer,
        is_locked

      FROM lms_live_classes

      WHERE id = $1
        AND lecturer_id = $2

      FOR UPDATE
      `,
      [classId, lecturerId]
    );

    if (existingResult.rowCount === 0) {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return errorResponse(
        'Live class not found or you are not authorized to edit it.',
        404
      );
    }

    const existing = existingResult.rows[0];

    /*
     * Prevent editing ended or cancelled classes.
     */
    if (
      existing.status === 'ended' ||
      existing.status === 'cancelled'
    ) {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return errorResponse(
        'An ended or cancelled class cannot be edited.',
        400
      );
    }

    /*
     * Validate program and unit IDs.
     */
    const programId =
      body.programId !== undefined
        ? Number(body.programId)
        : Number(existing.program_id);

    const unitId =
      body.unitId !== undefined
        ? Number(body.unitId)
        : Number(existing.unit_id);

    if (!isPositiveInteger(programId)) {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return errorResponse(
        'Invalid program.',
        400
      );
    }

    if (!isPositiveInteger(unitId)) {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return errorResponse(
        'Invalid unit.',
        400
      );
    }

    /*
     * Verify that the selected unit belongs to
     * the selected program and that the lecturer
     * has permission to use it.
     */
    const authorizationResult = await client.query(
      `
      SELECT 1

      FROM lms_units u

      WHERE u.id = $1
        AND u.program_id = $2

        AND (
          EXISTS (
            SELECT 1
            FROM lms_lecturer_units llu
            WHERE llu.lecturer_id = $3
              AND llu.unit_id = u.id
          )

          OR EXISTS (
            SELECT 1
            FROM lms_lecturer_programs llp
            WHERE llp.lecturer_id = $3
              AND llp.program_id = u.program_id
          )
        )

      LIMIT 1
      `,
      [unitId, programId, lecturerId]
    );

    if (authorizationResult.rowCount === 0) {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return errorResponse(
        'You are not authorized to use the selected program or unit.',
        403
      );
    }

    /*
     * Validate title.
     */
    let title = existing.title;

    if (body.title !== undefined) {
      const suppliedTitle = cleanString(
        body.title,
        200
      );

      if (!suppliedTitle) {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return errorResponse(
          'Live class title cannot be empty.',
          400
        );
      }

      title = suppliedTitle;
    }

    /*
     * Validate description.
     */
    let description: string | null = existing.description;

    if (body.description !== undefined) {
      if (body.description === null) {
        description = null;
      } else if (typeof body.description !== 'string') {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return errorResponse(
          'Description must be a string or null.',
          400
        );
      } else {
        description =
          body.description.trim().slice(0, 5000) || null;
      }
    }

    /*
     * Validate scheduled start.
     */
    let scheduledStart = new Date(existing.scheduled_start);

    if (body.scheduledStart !== undefined) {
      const parsedStart = parseScheduledDate(
        body.scheduledStart
      );

      if (!parsedStart) {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return errorResponse(
          'Invalid scheduled start time.',
          400
        );
      }

      scheduledStart = parsedStart;
    }

    /*
     * Validate scheduled end.
     */
    let scheduledEnd: Date | null =
      existing.scheduled_end
        ? new Date(existing.scheduled_end)
        : null;

    if (body.scheduledEnd !== undefined) {
      if (
        body.scheduledEnd === null ||
        body.scheduledEnd === ''
      ) {
        scheduledEnd = null;
      } else {
        const parsedEnd = parseScheduledDate(
          body.scheduledEnd
        );

        if (!parsedEnd) {
          await client.query('ROLLBACK');
          transactionStarted = false;

          return errorResponse(
            'Invalid scheduled end time.',
            400
          );
        }

        scheduledEnd = parsedEnd;
      }
    }

    /*
     * Calculate scheduled end from duration
     * when an explicit end time is not supplied.
     */
    if (
      body.durationMinutes !== undefined &&
      body.scheduledEnd === undefined
    ) {
      const durationMinutes = Number(
        body.durationMinutes
      );

      if (
        !Number.isSafeInteger(durationMinutes) ||
        durationMinutes <= 0
      ) {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return errorResponse(
          'Duration must be a positive number of minutes.',
          400
        );
      }

      scheduledEnd = new Date(
        scheduledStart.getTime() +
          durationMinutes * 60 * 1000
      );
    }

    /*
     * Ensure the end time is after the start time.
     */
    if (
      scheduledEnd &&
      scheduledEnd.getTime() <= scheduledStart.getTime()
    ) {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return errorResponse(
        'The class end time must be after the start time.',
        400
      );
    }

    /*
     * Scheduled classes must have a future start time.
     */
    if (
      existing.status === 'scheduled' &&
      scheduledStart.getTime() <= Date.now()
    ) {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return errorResponse(
        'A scheduled class must have a future start time.',
        400
      );
    }

    /*
     * Validate all boolean settings.
     */
    const booleanSettings = [
      {
        key: 'recordingEnabled',
        current: Boolean(existing.recording_enabled),
      },
      {
        key: 'chatEnabled',
        current: Boolean(existing.chat_enabled),
      },
      {
        key: 'studentMicrophoneEnabled',
        current: Boolean(existing.student_microphone_enabled),
      },
      {
        key: 'studentCameraEnabled',
        current: Boolean(existing.student_camera_enabled),
      },
      {
        key: 'studentScreenShareEnabled',
        current: Boolean(existing.student_screen_share_enabled),
      },
      {
        key: 'studentsCanJoinBeforeLecturer',
        current: Boolean(existing.students_can_join_before_lecturer),
      },
      {
        key: 'isLocked',
        current: Boolean(existing.is_locked),
      },
    ] as const;

    const booleanValues: Record<string, boolean> = {};

    for (const setting of booleanSettings) {
      const suppliedValue = (
        body as Record<string, unknown>
      )[setting.key];

      if (suppliedValue === undefined) {
        booleanValues[setting.key] = setting.current;
        continue;
      }

      if (!isBoolean(suppliedValue)) {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return errorResponse(
          `${setting.key} must be a boolean.`,
          400
        );
      }

      booleanValues[setting.key] = suppliedValue;
    }

    const recordingEnabled =
      booleanValues.recordingEnabled;

    const chatEnabled =
      booleanValues.chatEnabled;

    const studentMicrophoneEnabled =
      booleanValues.studentMicrophoneEnabled;

    const studentCameraEnabled =
      booleanValues.studentCameraEnabled;

    const studentScreenShareEnabled =
      booleanValues.studentScreenShareEnabled;

    const studentsCanJoinBeforeLecturer =
      booleanValues.studentsCanJoinBeforeLecturer;

    const isLocked =
      booleanValues.isLocked;

    /*
     * Update the live class.
     *
     * recording_status is intentionally not modified.
     */
    const updateResult = await client.query(
      `
      UPDATE lms_live_classes

      SET
        program_id = $1,
        unit_id = $2,
        title = $3,
        description = $4,

        scheduled_start = $5,
        scheduled_end = $6,

        recording_enabled = $7,
        chat_enabled = $8,

        student_microphone_enabled = $9,
        student_camera_enabled = $10,
        student_screen_share_enabled = $11,

        students_can_join_before_lecturer = $12,

        is_locked = $13,

        updated_at = NOW()

      WHERE id = $14
        AND lecturer_id = $15

      RETURNING id
      `,
      [
        programId,
        unitId,
        title,
        description,
        scheduledStart,
        scheduledEnd,
        recordingEnabled,
        chatEnabled,
        studentMicrophoneEnabled,
        studentCameraEnabled,
        studentScreenShareEnabled,
        studentsCanJoinBeforeLecturer,
        isLocked,
        classId,
        lecturerId,
      ]
    );

    if (updateResult.rowCount === 0) {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return errorResponse(
        'The live class could not be updated.',
        404
      );
    }

    /*
     * Record the update event.
     */
    await client.query(
      `
      INSERT INTO lms_live_class_events (
        live_class_id,
        actor_user_id,
        event_type,
        event_data
      )

      VALUES (
        $1,
        $2,
        $3,
        $4::jsonb
      )
      `,
      [
        classId,
        lecturerId,
        'class_updated',
        JSON.stringify({
          programId,
          unitId,
          title,
          description,

          scheduledStart: scheduledStart.toISOString(),

          scheduledEnd: scheduledEnd
            ? scheduledEnd.toISOString()
            : null,

          recordingEnabled,
          chatEnabled,

          studentMicrophoneEnabled,
          studentCameraEnabled,
          studentScreenShareEnabled,

          studentsCanJoinBeforeLecturer,
          isLocked,
        }),
      ]
    );

    /*
     * Retrieve the complete updated class using
     * the same transaction connection.
     */
    const finalResult = await client.query<LiveClassRow>(
      `
      SELECT
        llc.id,
        llc.program_id,
        llc.unit_id,
        llc.lecturer_id,

        lp.name AS program_name,
        lu.name AS unit_name,
        lu.code AS unit_code,

        usr.name AS lecturer_name,

        llc.title,
        llc.description,
        llc.room_code,

        llc.scheduled_start,
        llc.scheduled_end,

        llc.actual_start,
        llc.actual_end,

        llc.status,

        llc.recording_enabled,
        llc.chat_enabled,

        llc.student_microphone_enabled,
        llc.student_camera_enabled,
        llc.student_screen_share_enabled,

        llc.students_can_join_before_lecturer,

        llc.is_locked,
        llc.recording_status,

        llc.created_at,
        llc.updated_at,

        (
          SELECT COUNT(*)::integer
          FROM lms_live_class_participants llcp
          WHERE llcp.live_class_id = llc.id
            AND llcp.role = 'student'
            AND llcp.removed_at IS NULL
        ) AS participant_count,

        (
          SELECT COUNT(*)::integer
          FROM lms_live_class_recordings llcr
          WHERE llcr.live_class_id = llc.id
        ) AS recording_count

      FROM lms_live_classes llc

      INNER JOIN lms_programs lp
        ON lp.id = llc.program_id

      INNER JOIN lms_units lu
        ON lu.id = llc.unit_id

      INNER JOIN users usr
        ON usr.id = llc.lecturer_id

      WHERE llc.id = $1
        AND llc.lecturer_id = $2

      LIMIT 1
      `,
      [classId, lecturerId]
    );

    if (finalResult.rowCount === 0) {
      throw new Error(
        'Updated live class could not be retrieved.'
      );
    }

    await client.query('COMMIT');
    transactionStarted = false;

    return successResponse({
      success: true,
      message: 'Live class updated successfully.',
      class: serializeLiveClass(finalResult.rows[0]),
    });
  } catch (error) {
    if (client && transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error(
          'Live class update rollback error:',
          rollbackError
        );
      }

      transactionStarted = false;
    }

    console.error(
      'PATCH /api/lecturer/live-classes/[id] error:',
      error
    );

    const databaseError = error as {
      code?: string;
      constraint?: string;
      detail?: string;
      message?: string;
    };

    if (databaseError.code === '23503') {
      return errorResponse(
        'The selected program or unit is not valid.',
        400,
        {
          detail: databaseError.detail || null,
        }
      );
    }

    if (databaseError.code === '23514') {
      return errorResponse(
        'One of the supplied values violates a database rule.',
        400,
        {
          constraint: databaseError.constraint || null,
          detail: databaseError.detail || null,
        }
      );
    }

    if (databaseError.code === '42P01') {
      return errorResponse(
        'A required database table could not be found. Check the live class database schema.',
        500
      );
    }

    if (databaseError.code === '42703') {
      return errorResponse(
        'A required database column could not be found. Check the live class database schema.',
        500
      );
    }

    return errorResponse(
      'Failed to update the live class.',
      500,
      {
        detail: databaseError.message || null,
      }
    );
  } finally {
    client?.release();
  }
}

/* =========================================================
   DELETE
   Cancel Live Class
========================================================= */

export async function DELETE(
  request: NextRequest,
  context: RouteContext
) {
  let client: PoolClient | null = null;

  let transactionStarted = false;

  try {
    const lecturer = await requireLecturer();

    if (!lecturer) {
      return errorResponse(
        'Lecturer authentication required.',
        401
      );
    }

    const lecturerId = getLecturerId(lecturer);

    if (lecturerId === null) {
      return errorResponse(
        'Invalid lecturer session.',
        401
      );
    }

    const classId = await getClassId(context);

    if (classId === null) {
      return errorResponse(
        'Invalid live class ID.',
        400
      );
    }

    client = await pool.connect();

    await client.query('BEGIN');
    transactionStarted = true;

    /*
     * Lock the class before changing its status.
     */
    const existingResult = await client.query<{
      id: number;
      status: string;
      title: string;
    }>(
      `
      SELECT
        id,
        status,
        title

      FROM lms_live_classes

      WHERE id = $1
        AND lecturer_id = $2

      FOR UPDATE
      `,
      [classId, lecturerId]
    );

    if (existingResult.rowCount === 0) {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return errorResponse(
        'Live class not found or you are not authorized to cancel it.',
        404
      );
    }

    const existing = existingResult.rows[0];

    /*
     * Ended classes cannot be cancelled.
     */
    if (existing.status === 'ended') {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return errorResponse(
        'An ended class cannot be cancelled.',
        400
      );
    }

    /*
     * Avoid duplicate cancellation events.
     */
    if (existing.status === 'cancelled') {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return successResponse({
        success: true,
        message: 'The live class is already cancelled.',
      });
    }

    /*
     * A live class must be ended first.
     */
    if (existing.status === 'live') {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return errorResponse(
        'A live class cannot be cancelled while it is in progress. End the class first.',
        400
      );
    }

    /*
     * Cancel the class.
     */
    const updateResult = await client.query<{
      id: number;
      status: string;
      title: string;
    }>(
      `
      UPDATE lms_live_classes

      SET
        status = 'cancelled',
        is_locked = true,
        updated_at = NOW()

      WHERE id = $1
        AND lecturer_id = $2

      RETURNING
        id,
        status,
        title
      `,
      [classId, lecturerId]
    );

    if (updateResult.rowCount === 0) {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return errorResponse(
        'The live class could not be cancelled.',
        404
      );
    }

    /*
     * Record cancellation event.
     */
    await client.query(
      `
      INSERT INTO lms_live_class_events (
        live_class_id,
        actor_user_id,
        event_type,
        event_data
      )

      VALUES (
        $1,
        $2,
        $3,
        $4::jsonb
      )
      `,
      [
        classId,
        lecturerId,
        'class_cancelled',
        JSON.stringify({
          title: existing.title,
        }),
      ]
    );

    await client.query('COMMIT');
    transactionStarted = false;

    const cancelledClass = updateResult.rows[0];

    return successResponse({
      success: true,
      message: 'Live class cancelled successfully.',
      class: {
        id: Number(cancelledClass.id),
        title: cancelledClass.title,
        status: cancelledClass.status,
      },
    });
  } catch (error) {
    if (client && transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error(
          'Live class cancellation rollback error:',
          rollbackError
        );
      }

      transactionStarted = false;
    }

    console.error(
      'DELETE /api/lecturer/live-classes/[id] error:',
      error
    );

    const databaseError = error as {
      code?: string;
      message?: string;
    };

    if (databaseError.code === '23503') {
      return errorResponse(
        'The live class cannot be cancelled because related records prevent the operation.',
        400
      );
    }

    return errorResponse(
      'Failed to cancel the live class.',
      500
    );
  } finally {
    client?.release();
  }
}
