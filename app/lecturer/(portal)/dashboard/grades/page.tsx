
'use client';

import {
  Award,
  BarChart3,
  ChevronDown,
  ClipboardList,
  Download,
  FileText,
  GraduationCap,
  History,
  Search,
  TrendingUp,
  Upload,
  Users,
  X,
  Save,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import {
  ChangeEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

/* =========================================================
   TYPES
========================================================= */

type GradeRecord = {
  id: number;
  studentId: number;
  studentName: string;
  admissionNumber: string;
  programName: string;
  unitName: string;
  unitCode: string;
  assessmentName: string;
  assessmentType: string;
  score: number;
  totalMarks: number;
  percentage: number;
  grade: string;
  gradePoint: number;
  status: string;
  submittedAt?: string | null;
  source?: string;
  academicYear?: string;
  termName?: string | null;
  examDate?: string | null;
};

type Summary = {
  totalStudents: number;
  totalAssessments: number;
  totalGraded: number;
  averageScore: number;
  passRate: number;
};

type GradesApiResponse = {
  success: boolean;
  message?: string;
  grades?: GradeRecord[];
  summary?: Summary;
};

type EligibleStudent = {
  applicationId: number;
  studentName: string;
  admissionNumber: string;
};

type HistoricalUnit = {
  id: number;
  program_id?: number;
  name: string;
  code?: string | null;
  students: EligibleStudent[];
};

type HistoricalProgram = {
  id: number;
  name: string;
  code?: string | null;
  units: HistoricalUnit[];
};

type HistoricalTerm = {
  id: number;
  name: string;
  academicYear?: string;
  term_number?: number | null;
};

type HistoricalOptionsResponse = {
  success: boolean;
  message?: string;
  programs?: Array<{
    id: number;
    name: string;
    code?: string | null;
    units?: Array<{
      id: number;
      program_id?: number;
      name: string;
      code?: string | null;
      students?: EligibleStudent[];
    }>;
  }>;
  programmes?: HistoricalOptionsResponse['programs'];
  courses?: HistoricalOptionsResponse['programs'];
  units?: Array<{
    id: number;
    program_id?: number;
    name: string;
    code?: string | null;
  }>;
  students?: Array<{
    student_id?: number;
    application_id?: number;
    applicationId?: number;
    application_number?: string | null;
    admission_number?: string | null;
    first_name?: string | null;
    middle_name?: string | null;
    surname?: string | null;
    student_name?: string | null;
    student_number?: string | null;
    unit_id?: number;
    unitId?: number;
    program_id?: number;
    enrollment_id?: number | null;
    term_id?: number | null;
    term_name?: string | null;
    academic_year?: string | null;
  }>;
  academicYears?: string[];
  terms?: Array<{
    id: number;
    name?: string;
    term_name?: string;
    academicYear?: string;
    academic_year?: string | null;
    term_number?: number | null;
  }>;
};

type CsvRow = {
  applicationId: number;
  studentName: string;
  admissionNumber: string;
  score: number;
  valid: boolean;
  error?: string;
};

type HistoricalSaveResponse = {
  success: boolean;
  message?: string;
  saved?: number;
};

/* =========================================================
   HELPERS
========================================================= */

function getAssessmentTypeLabel(type: string): string {
  const value = (type || '').trim().toLowerCase();

  if (
    value === 'exam' ||
    value === 'final examination'
  ) {
    return 'Final Examination';
  }

  if (value === 'quiz' || value === 'cat') {
    return 'CAT';
  }

  if (value === 'assignment') {
    return 'Assignment';
  }

  if (
    value === 'historical_physical' ||
    value === 'historical physical' ||
    value === 'historical physical examination'
  ) {
    return 'Historical Physical Examination';
  }

  return type || 'Assessment';
}

function getStatusClass(status: string): string {
  const value = (status || '').trim().toLowerCase();

  if (value === 'passed' || value === 'pass') {
    return 'bg-green-50 text-green-700 ring-1 ring-inset ring-green-600/10';
  }

  if (value === 'failed' || value === 'fail') {
    return 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/10';
  }

  if (
    value === 'submitted' ||
    value === 'pending' ||
    value === 'pending grading'
  ) {
    return 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/10';
  }

  if (value === 'graded') {
    return 'bg-green-50 text-green-700 ring-1 ring-inset ring-green-600/10';
  }

  return 'bg-gray-50 text-gray-700 ring-1 ring-inset ring-gray-600/10';
}

function getStatusLabel(status: string): string {
  const value = (status || '').trim().toLowerCase();

  if (
    value === 'submitted' ||
    value === 'pending' ||
    value === 'pending grading'
  ) {
    return 'Pending Grading';
  }

  if (value === 'passed' || value === 'pass') {
    return 'Passed';
  }

  if (value === 'failed' || value === 'fail') {
    return 'Failed';
  }

  if (value === 'graded') {
    return 'Graded';
  }

  return status || 'Pending';
}

function getGradeClass(grade: string): string {
  const value = (grade || '').trim().toUpperCase();

  if (['A+', 'A', 'A-'].includes(value)) {
    return 'bg-green-50 text-green-700 ring-1 ring-inset ring-green-600/10';
  }

  if (['B+', 'B', 'B-'].includes(value)) {
    return 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/10';
  }

  if (['C+', 'C', 'C-'].includes(value)) {
    return 'bg-yellow-50 text-yellow-700 ring-1 ring-inset ring-yellow-600/10';
  }

  if (['D+', 'D', 'D-'].includes(value)) {
    return 'bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-600/10';
  }

  if (value === '-') {
    return 'bg-gray-50 text-gray-500 ring-1 ring-inset ring-gray-600/10';
  }

  return 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/10';
}

/**
 * Handles quoted CSV fields, including commas inside quotes.
 */
function parseCsvLine(line: string): string[] {
  const values: string[] = [];
  let current = '';
  let insideQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const character = line[i];

    if (character === '"') {
      if (insideQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        insideQuotes = !insideQuotes;
      }
    } else if (character === ',' && !insideQuotes) {
      values.push(current.trim());
      current = '';
    } else {
      current += character;
    }
  }

  values.push(current.trim());
  return values;
}

function escapeCsv(value: string | number): string {
  const text = String(value ?? '');
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadCsv(
  filename: string,
  rows: (string | number)[][]
): void {
  const csv = rows
    .map((row) => row.map(escapeCsv).join(','))
    .join('\r\n');

  const blob = new Blob(['\uFEFF' + csv], {
    type: 'text/csv;charset=utf-8;',
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
}

/* =========================================================
   PAGE
========================================================= */

export default function LecturerGradesPage() {
  const [grades, setGrades] = useState<GradeRecord[]>([]);

  const [summary, setSummary] = useState<Summary>({
    totalStudents: 0,
    totalAssessments: 0,
    totalGraded: 0,
    averageScore: 0,
    passRate: 0,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [programFilter, setProgramFilter] = useState('all');
  const [unitFilter, setUnitFilter] = useState('all');
  const [assessmentFilter, setAssessmentFilter] = useState('all');
  const [page, setPage] = useState(1);

  const itemsPerPage = 10;

  /* =====================================================
     HISTORICAL RESULTS STATE
  ===================================================== */

  const [showHistoricalForm, setShowHistoricalForm] =
    useState(false);

  const [historicalLoading, setHistoricalLoading] =
    useState(false);

  const [historicalSaving, setHistoricalSaving] =
    useState(false);

  const [historicalError, setHistoricalError] =
    useState('');

  const [historicalSuccess, setHistoricalSuccess] =
    useState('');

  const [historicalOptions, setHistoricalOptions] =
    useState<HistoricalOptionsResponse>({
      success: true,
      programs: [],
      academicYears: [],
      terms: [],
    });

  const [historicalProgramId, setHistoricalProgramId] =
    useState('');

  const [historicalUnitId, setHistoricalUnitId] =
    useState('');

  const [historicalAcademicYear, setHistoricalAcademicYear] =
    useState('');

  const [historicalTermId, setHistoricalTermId] =
    useState('');

  const [historicalExamTitle, setHistoricalExamTitle] =
    useState('Physical Examination');

  const [historicalExamDate, setHistoricalExamDate] =
    useState('');

  const [historicalTotalMarks, setHistoricalTotalMarks] =
    useState('100');

  const [selectedStudentId, setSelectedStudentId] =
    useState('');

  const [individualScore, setIndividualScore] =
    useState('');

  const [studentSearch, setStudentSearch] =
    useState('');

  const [csvRows, setCsvRows] = useState<CsvRow[]>([]);
  const [csvFileName, setCsvFileName] = useState('');
  const [csvPreviewReady, setCsvPreviewReady] =
    useState(false);

  const csvInputRef = useRef<HTMLInputElement>(null);

  /* =====================================================
     LOAD GRADES
  ===================================================== */

  const loadGrades = useCallback(
    async (signal?: AbortSignal): Promise<void> => {
      try {
        setLoading(true);
        setError('');

        const response = await fetch(
          '/api/lecturer/grades',
          {
            method: 'GET',
            credentials: 'include',
            cache: 'no-store',
            signal,
            headers: {
              Accept: 'application/json',
            },
          }
        );

        const data =
          (await response.json()) as GradesApiResponse;

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || 'Failed to load grades.'
          );
        }

        setGrades(
          Array.isArray(data.grades) ? data.grades : []
        );

        setSummary({
          totalStudents:
            Number(data.summary?.totalStudents) || 0,
          totalAssessments:
            Number(data.summary?.totalAssessments) || 0,
          totalGraded:
            Number(data.summary?.totalGraded) || 0,
          averageScore:
            Number(data.summary?.averageScore) || 0,
          passRate:
            Number(data.summary?.passRate) || 0,
        });
      } catch (error: unknown) {
        if (
          error instanceof DOMException &&
          error.name === 'AbortError'
        ) {
          return;
        }

        setError(
          error instanceof Error
            ? error.message
            : 'Failed to load grades.'
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const controller = new AbortController();

    void loadGrades(controller.signal);

    return () => controller.abort();
  }, [loadGrades]);

  /* =====================================================
     LOAD HISTORICAL OPTIONS
  ===================================================== */

  const loadHistoricalOptions = useCallback(
    async (): Promise<void> => {
      try {
        setHistoricalLoading(true);
        setHistoricalError('');

        const response = await fetch(
          '/api/lecturer/historical-exams/options',
          {
            method: 'GET',
            credentials: 'include',
            cache: 'no-store',
            headers: {
              Accept: 'application/json',
            },
          }
        );

        const data =
          (await response.json()) as HistoricalOptionsResponse;

        if (!response.ok || !data.success) {
          throw new Error(
            data.message ||
              'Unable to load your assigned programmes, units and students.'
          );
        }

        // The API may expose the programme collection as programs,
        // programmes or courses. All three are supported here.
        const rawPrograms =
          data.programs || data.programmes || data.courses || [];

        const rawUnits = Array.isArray(data.units) ? data.units : [];
        const assignedStudents = Array.isArray(data.students)
          ? data.students
          : [];

        // These students must come from the lecturer-specific API
        // assignment query. Do not load or infer students from all enrolments.
        const normalizedStudents: Array<
          EligibleStudent & { unitId: number }
        > = assignedStudents
          .map((student) => {
            const applicationId = Number(
              student.student_id ??
                student.application_id ??
                student.applicationId
            );
            const unitId = Number(student.unit_id ?? student.unitId);

            const fullName =
              student.student_name?.trim() ||
              [
                student.first_name,
                student.middle_name,
                student.surname,
              ]
                .filter(Boolean)
                .join(' ')
                .trim();

            const admissionNumber =
              student.admission_number?.trim() ||
              student.student_number?.trim() ||
              student.application_number?.trim() ||
              '';

            if (
              !Number.isInteger(applicationId) ||
              applicationId <= 0 ||
              !Number.isInteger(unitId) ||
              unitId <= 0
            ) {
              return null;
            }

            return {
              applicationId,
              unitId,
              studentName: fullName || admissionNumber || `Student ${applicationId}`,
              admissionNumber: admissionNumber || 'No admission number',
            };
          })
          .filter(
            (
              student
            ): student is EligibleStudent & { unitId: number } =>
              student !== null
          );

        const normalizedPrograms: HistoricalProgram[] = rawPrograms
          .map((program): HistoricalProgram | null => {
            const programId = Number(program.id);

            if (!Number.isInteger(programId) || programId <= 0) {
              return null;
            }

            const nestedUnits = Array.isArray(program.units)
              ? program.units
              : [];

            const programUnits =
              nestedUnits.length > 0
                ? nestedUnits
                : rawUnits.filter(
                    (unit) => Number(unit.program_id) === programId
                  );

            const units: HistoricalUnit[] = programUnits
              .map((unit): HistoricalUnit | null => {
                const unitId = Number(unit.id);

                if (!Number.isInteger(unitId) || unitId <= 0) {
                  return null;
                }

                const studentsForUnit = normalizedStudents
                  .filter((student) => student.unitId === unitId)
                  .map(
                    ({
                      applicationId,
                      studentName,
                      admissionNumber,
                    }) => ({
                      applicationId,
                      studentName,
                      admissionNumber,
                    })
                  );

                return {
                  id: unitId,
                  program_id: Number(unit.program_id ?? programId),
                  name: String(unit.name || `Unit ${unitId}`),
                  code: unit.code ?? null,
                  students: studentsForUnit,
                };
              })
              .filter(
                (unit): unit is HistoricalUnit => unit !== null
              );

            return {
              id: programId,
              name: String(program.name || `Programme ${programId}`),
              code: program.code ?? null,
              units,
            };
          })
          .filter(
            (program): program is HistoricalProgram =>
              program !== null
          );

        const normalizedTerms: HistoricalTerm[] = (
          Array.isArray(data.terms) ? data.terms : []
        )
          .map((term) => ({
            id: Number(term.id),
            name: String(
              term.name || term.term_name || `Term ${term.id}`
            ),
            academicYear:
              term.academicYear || term.academic_year || undefined,
            term_number:
              term.term_number == null
                ? null
                : Number(term.term_number),
          }))
          .filter(
            (term) => Number.isInteger(term.id) && term.id > 0
          );

        const suppliedYears = Array.isArray(data.academicYears)
          ? data.academicYears.filter(
              (year): year is string =>
                typeof year === 'string' && year.trim() !== ''
            )
          : [];

        const academicYears = Array.from(
          new Set([
            ...suppliedYears,
            ...normalizedTerms
              .map((term) => term.academicYear)
              .filter((year): year is string => Boolean(year)),
          ])
        ).sort((a, b) => b.localeCompare(a));

        setHistoricalOptions({
          success: true,
          programs: normalizedPrograms,
          academicYears,
          terms: normalizedTerms,
        });

        setHistoricalProgramId((current) => {
          if (
            current &&
            normalizedPrograms.some(
              (program) => String(program.id) === current
            )
          ) {
            return current;
          }

          return normalizedPrograms.length > 0
            ? String(normalizedPrograms[0].id)
            : '';
        });

        if (normalizedPrograms.length === 0) {
          setHistoricalUnitId('');
          setSelectedStudentId('');
        }
      } catch (error: unknown) {
        setHistoricalError(
          error instanceof Error
            ? error.message
            : 'Unable to load historical examination options.'
        );
      } finally {
        setHistoricalLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (showHistoricalForm) {
      void loadHistoricalOptions();
    }
  }, [showHistoricalForm, loadHistoricalOptions]);

  /* =====================================================
     DERIVED HISTORICAL OPTIONS
  ===================================================== */

  const historicalPrograms =
    historicalOptions.programs || [];

  const selectedHistoricalProgram = useMemo(
    () =>
      historicalPrograms.find(
        (program) =>
          String(program.id) === historicalProgramId
      ) || null,
    [historicalPrograms, historicalProgramId]
  );

  const historicalUnits =
    selectedHistoricalProgram?.units || [];

  const selectedHistoricalUnit = useMemo(
    () =>
      historicalUnits.find(
        (unit) => String(unit.id) === historicalUnitId
      ) || null,
    [historicalUnits, historicalUnitId]
  );

  const eligibleStudents =
    selectedHistoricalUnit?.students || [];

  const selectedStudent = useMemo(
    () =>
      eligibleStudents.find(
        (student) =>
          String(student.applicationId) === selectedStudentId
      ) || null,
    [eligibleStudents, selectedStudentId]
  );

  const filteredEligibleStudents = useMemo(() => {
    const query = studentSearch.trim().toLowerCase();

    if (!query) return eligibleStudents;

    return eligibleStudents.filter((student) => {
      return (
        student.studentName.toLowerCase().includes(query) ||
        student.admissionNumber.toLowerCase().includes(query)
      );
    });
  }, [eligibleStudents, studentSearch]);

  useEffect(() => {
    if (!historicalUnits.length) {
      setHistoricalUnitId('');
      setSelectedStudentId('');
      return;
    }

    setHistoricalUnitId((current) => {
      if (
        current &&
        historicalUnits.some(
          (unit) => String(unit.id) === current
        )
      ) {
        return current;
      }

      return String(historicalUnits[0].id);
    });
  }, [historicalUnits]);

  useEffect(() => {
    setSelectedStudentId('');
    setStudentSearch('');
    setIndividualScore('');
    setCsvRows([]);
    setCsvPreviewReady(false);
    setCsvFileName('');

    if (csvInputRef.current) {
      csvInputRef.current.value = '';
    }
  }, [historicalUnitId, historicalProgramId]);

  /* =====================================================
     FILTER OPTIONS
  ===================================================== */

  const programs = useMemo(
    () =>
      Array.from(
        new Set(
          grades
            .map((grade) => grade.programName)
            .filter(Boolean)
        )
      ).sort(),
    [grades]
  );

  const units = useMemo(() => {
    const filtered =
      programFilter === 'all'
        ? grades
        : grades.filter(
            (grade) => grade.programName === programFilter
          );

    return Array.from(
      new Set(
        filtered
          .map((grade) => grade.unitName)
          .filter(Boolean)
      )
    ).sort();
  }, [grades, programFilter]);

  const assessmentTypes = useMemo(
    () =>
      Array.from(
        new Set(
          grades
            .map((grade) =>
              getAssessmentTypeLabel(grade.assessmentType)
            )
            .filter(Boolean)
        )
      ).sort(),
    [grades]
  );

  /* =====================================================
     FILTERED RESULTS
  ===================================================== */

  const filteredGrades = useMemo(() => {
    const query = search.trim().toLowerCase();

    return grades.filter((grade) => {
      const matchesSearch =
        !query ||
        (grade.studentName || '').toLowerCase().includes(query) ||
        (grade.admissionNumber || '').toLowerCase().includes(query) ||
        (grade.programName || '').toLowerCase().includes(query) ||
        (grade.unitName || '').toLowerCase().includes(query) ||
        (grade.unitCode || '').toLowerCase().includes(query) ||
        (grade.assessmentName || '').toLowerCase().includes(query);

      const matchesProgram =
        programFilter === 'all' ||
        grade.programName === programFilter;

      const matchesUnit =
        unitFilter === 'all' ||
        grade.unitName === unitFilter;

      const matchesAssessment =
        assessmentFilter === 'all' ||
        getAssessmentTypeLabel(grade.assessmentType) ===
          assessmentFilter;

      return (
        matchesSearch &&
        matchesProgram &&
        matchesUnit &&
        matchesAssessment
      );
    });
  }, [
    grades,
    search,
    programFilter,
    unitFilter,
    assessmentFilter,
  ]);

  /* =====================================================
     PAGINATION
  ===================================================== */

  const totalPages = Math.max(
    1,
    Math.ceil(filteredGrades.length / itemsPerPage)
  );

  const safePage = Math.min(page, totalPages);

  const paginatedGrades = filteredGrades.slice(
    (safePage - 1) * itemsPerPage,
    safePage * itemsPerPage
  );

  useEffect(() => {
    setPage(1);
  }, [
    search,
    programFilter,
    unitFilter,
    assessmentFilter,
  ]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  function handleProgramChange(value: string): void {
    setProgramFilter(value);
    setUnitFilter('all');
  }

  /* =====================================================
     HISTORICAL FORM VALIDATION
  ===================================================== */

  function validateHistoricalDetails(): string | null {
    if (!historicalProgramId) {
      return 'Select a programme.';
    }

    if (!historicalUnitId) {
      return 'Select a unit.';
    }

    if (!historicalAcademicYear.trim()) {
      return 'Enter or select the academic year.';
    }

    if (!historicalExamTitle.trim()) {
      return 'Enter the examination title.';
    }

    const total = Number(historicalTotalMarks);

    if (!Number.isFinite(total) || total <= 0) {
      return 'Total marks must be greater than zero.';
    }

    return null;
  }

  /* =====================================================
     SAVE INDIVIDUAL HISTORICAL RESULT
  ===================================================== */

  async function saveIndividualResult(): Promise<void> {
    setHistoricalError('');
    setHistoricalSuccess('');

    const detailsError = validateHistoricalDetails();

    if (detailsError) {
      setHistoricalError(detailsError);
      return;
    }

    if (!selectedStudent) {
      setHistoricalError('Select a student.');
      return;
    }

    const score = Number(individualScore);
    const totalMarks = Number(historicalTotalMarks);

    if (
      individualScore.trim() === '' ||
      !Number.isFinite(score) ||
      score < 0 ||
      score > totalMarks
    ) {
      setHistoricalError(
        `Enter a valid score between 0 and ${totalMarks}.`
      );
      return;
    }

    try {
      setHistoricalSaving(true);

      const response = await fetch(
        '/api/lecturer/historical-exams',
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            mode: 'single',
            programId: Number(historicalProgramId),
            unitId: Number(historicalUnitId),
            academicYear: historicalAcademicYear.trim(),
            termId: historicalTermId
              ? Number(historicalTermId)
              : null,
            examTitle: historicalExamTitle.trim(),
            examDate: historicalExamDate || null,
            totalMarks,
            results: [
              {
                applicationId: selectedStudent.applicationId,
                score,
              },
            ],
          }),
        }
      );

      const data =
        (await response.json()) as HistoricalSaveResponse;

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Unable to save the historical result.'
        );
      }

      setHistoricalSuccess(
        data.message || 'Historical result saved successfully.'
      );

      setIndividualScore('');
      setSelectedStudentId('');

      await loadGrades();
    } catch (error: unknown) {
      setHistoricalError(
        error instanceof Error
          ? error.message
          : 'Unable to save the historical result.'
      );
    } finally {
      setHistoricalSaving(false);
    }
  }

  /* =====================================================
     DOWNLOAD CSV TEMPLATE
  ===================================================== */

  function downloadHistoricalTemplate(): void {
    const detailsError = validateHistoricalDetails();

    if (detailsError) {
      setHistoricalError(detailsError);
      return;
    }

    if (eligibleStudents.length === 0) {
      setHistoricalError(
        'There are no eligible students in the selected unit.'
      );
      return;
    }

    const rows: (string | number)[][] = [
      [
        'application_id',
        'admission_number',
        'student_name',
        'score',
      ],
      ...eligibleStudents.map((student) => [
        student.applicationId,
        student.admissionNumber,
        student.studentName,
        '',
      ]),
    ];

    const safeUnit = (selectedHistoricalUnit?.code ||
      selectedHistoricalUnit?.name ||
      'unit')
      .replace(/[^a-z0-9-_]/gi, '_');

    downloadCsv(
      `historical_results_${safeUnit}.csv`,
      rows
    );

    setHistoricalError('');
    setHistoricalSuccess(
      'CSV template downloaded. Enter each student’s score in the score column, then upload the completed file.'
    );
  }

  /* =====================================================
     PROCESS UPLOADED CSV
  ===================================================== */

  async function handleCsvUpload(
    event: ChangeEvent<HTMLInputElement>
  ): Promise<void> {
    const file = event.target.files?.[0];

    if (!file) return;

    setHistoricalError('');
    setHistoricalSuccess('');
    setCsvRows([]);
    setCsvPreviewReady(false);
    setCsvFileName(file.name);

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setHistoricalError('Please upload a CSV file.');
      event.target.value = '';
      return;
    }

    try {
      const text = await file.text();

      const lines = text
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)
        .filter((line) => line.trim() !== '');

      if (lines.length < 2) {
        throw new Error(
          'The CSV file does not contain any student results.'
        );
      }

      const headers = parseCsvLine(lines[0]).map((header) =>
        header.trim().toLowerCase()
      );

      const applicationIdIndex =
        headers.indexOf('application_id');

      const admissionIndex =
        headers.indexOf('admission_number');

      const scoreIndex = headers.indexOf('score');

      if (scoreIndex === -1) {
        throw new Error(
          'The CSV must contain a score column. Download the provided template and use it.'
        );
      }

      if (
        applicationIdIndex === -1 &&
        admissionIndex === -1
      ) {
        throw new Error(
          'The CSV must contain application_id or admission_number.'
        );
      }

      const totalMarks = Number(historicalTotalMarks);

      if (!Number.isFinite(totalMarks) || totalMarks <= 0) {
        throw new Error('Enter valid total marks before uploading.');
      }

      const byApplicationId = new Map(
        eligibleStudents.map((student) => [
          String(student.applicationId),
          student,
        ])
      );

      const byAdmissionNumber = new Map(
        eligibleStudents.map((student) => [
          student.admissionNumber.trim().toLowerCase(),
          student,
        ])
      );

      const seen = new Set<string>();

      const parsedRows: CsvRow[] = lines
        .slice(1)
        .map((line, index) => {
          const values = parseCsvLine(line);

          const applicationId =
            applicationIdIndex >= 0
              ? values[applicationIdIndex]?.trim()
              : '';

          const admissionNumber =
            admissionIndex >= 0
              ? values[admissionIndex]?.trim()
              : '';

          const rawScore = values[scoreIndex]?.trim();

          const student =
            (applicationId
              ? byApplicationId.get(applicationId)
              : undefined) ||
            (admissionNumber
              ? byAdmissionNumber.get(
                  admissionNumber.toLowerCase()
                )
              : undefined);

          if (!student) {
            return {
              applicationId: 0,
              studentName: `CSV row ${index + 2}`,
              admissionNumber: admissionNumber || '-',
              score: 0,
              valid: false,
              error:
                'Student is not in the eligible students list for this unit.',
            };
          }

          const key = String(student.applicationId);

          if (seen.has(key)) {
            return {
              applicationId: student.applicationId,
              studentName: student.studentName,
              admissionNumber: student.admissionNumber,
              score: 0,
              valid: false,
              error: 'Duplicate student entry in the CSV.',
            };
          }

          seen.add(key);

          const score = Number(rawScore);

          if (
            rawScore === '' ||
            !Number.isFinite(score) ||
            score < 0 ||
            score > totalMarks
          ) {
            return {
              applicationId: student.applicationId,
              studentName: student.studentName,
              admissionNumber: student.admissionNumber,
              score: Number.isFinite(score) ? score : 0,
              valid: false,
              error: `Score must be between 0 and ${totalMarks}.`,
            };
          }

          return {
            applicationId: student.applicationId,
            studentName: student.studentName,
            admissionNumber: student.admissionNumber,
            score,
            valid: true,
          };
        });

      setCsvRows(parsedRows);
      setCsvPreviewReady(true);

      const invalidCount = parsedRows.filter(
        (row) => !row.valid
      ).length;

      if (invalidCount > 0) {
        setHistoricalError(
          `${invalidCount} row(s) need correction. Only valid rows can be saved.`
        );
      } else {
        setHistoricalSuccess(
          `${parsedRows.length} student result(s) passed validation. Review the preview before saving.`
        );
      }
    } catch (error: unknown) {
      setHistoricalError(
        error instanceof Error
          ? error.message
          : 'Unable to process the CSV file.'
      );
    } finally {
      event.target.value = '';
    }
  }

  /* =====================================================
     SAVE BULK CSV RESULTS
  ===================================================== */

  async function saveBulkResults(): Promise<void> {
    setHistoricalError('');
    setHistoricalSuccess('');

    const detailsError = validateHistoricalDetails();

    if (detailsError) {
      setHistoricalError(detailsError);
      return;
    }

    if (!csvPreviewReady || csvRows.length === 0) {
      setHistoricalError(
        'Upload and preview a CSV file before saving.'
      );
      return;
    }

    const invalidCount = csvRows.filter(
      (row) => !row.valid
    ).length;

    if (invalidCount > 0) {
      setHistoricalError(
        'Correct the invalid rows in your CSV and upload it again before saving.'
      );
      return;
    }

    try {
      setHistoricalSaving(true);

      const response = await fetch(
        '/api/lecturer/historical-exams',
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            mode: 'bulk',
            programId: Number(historicalProgramId),
            unitId: Number(historicalUnitId),
            academicYear: historicalAcademicYear.trim(),
            termId: historicalTermId
              ? Number(historicalTermId)
              : null,
            examTitle: historicalExamTitle.trim(),
            examDate: historicalExamDate || null,
            totalMarks: Number(historicalTotalMarks),
            results: csvRows.map((row) => ({
              applicationId: row.applicationId,
              score: row.score,
            })),
          }),
        }
      );

      const data =
        (await response.json()) as HistoricalSaveResponse;

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Unable to save uploaded results.'
        );
      }

      setHistoricalSuccess(
        data.message ||
          `${data.saved ?? csvRows.length} historical result(s) saved successfully.`
      );

      setCsvRows([]);
      setCsvPreviewReady(false);
      setCsvFileName('');

      await loadGrades();
    } catch (error: unknown) {
      setHistoricalError(
        error instanceof Error
          ? error.message
          : 'Unable to save uploaded results.'
      );
    } finally {
      setHistoricalSaving(false);
    }
  }

  function resetHistoricalForm(): void {
    setHistoricalError('');
    setHistoricalSuccess('');
    setIndividualScore('');
    setSelectedStudentId('');
    setStudentSearch('');
    setCsvRows([]);
    setCsvPreviewReady(false);
    setCsvFileName('');
    setHistoricalExamTitle('Physical Examination');
    setHistoricalExamDate('');
    setHistoricalTotalMarks('100');
    setHistoricalTermId('');

    if (csvInputRef.current) {
      csvInputRef.current.value = '';
    }
  }

  /* =====================================================
     LOADING STATE
  ===================================================== */

  if (loading && grades.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <div className="h-8 w-64 animate-pulse rounded-lg bg-gray-100" />
          <div className="mt-2 h-4 w-96 max-w-full animate-pulse rounded bg-gray-100" />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <div
              key={index}
              className="h-32 animate-pulse rounded-2xl border border-gray-100 bg-white shadow-soft"
            />
          ))}
        </div>

        <div className="h-24 animate-pulse rounded-2xl border border-gray-100 bg-white shadow-soft" />
        <div className="h-96 animate-pulse rounded-2xl border border-gray-100 bg-white shadow-soft" />
      </div>
    );
  }

  /* =====================================================
     ERROR STATE
  ===================================================== */

  if (error && grades.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-brand-dark">
            Grades & Results
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            View and monitor student assessment results.
          </p>
        </div>

        <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
          <div className="flex items-start gap-3">
            <FileText className="mt-0.5 h-5 w-5 text-red-600" />

            <div>
              <h2 className="font-semibold text-red-800">
                Unable to load grades
              </h2>

              <p className="mt-1 text-sm text-red-700">
                {error}
              </p>

              <button
                type="button"
                onClick={() => void loadGrades()}
                className="mt-4 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700"
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* =====================================================
     PAGE UI
  ===================================================== */

  return (
    <div className="space-y-6 pb-8">
      {/* HEADER */}

      <div className="relative overflow-hidden rounded-2xl border border-gray-100 bg-white p-6 shadow-soft">
        <div className="absolute right-0 top-0 h-32 w-32 rounded-full bg-brand-green/5 blur-2xl" />

        <div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-brand-green/5 px-3 py-1 text-xs font-semibold text-brand-green">
              <GraduationCap className="h-3.5 w-3.5" />
              Academic Performance
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-brand-dark sm:text-3xl">
              Grades & Results
            </h1>

            <p className="mt-1.5 max-w-2xl text-sm text-gray-500">
              View and monitor student assessment results across
              your assigned programmes.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setShowHistoricalForm((current) => !current);
                setHistoricalError('');
                setHistoricalSuccess('');
              }}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-green px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-green/90"
            >
              <History className="h-4 w-4" />
              {showHistoricalForm
                ? 'Close Historical Entry'
                : 'Enter Historical Results'}
            </button>

            <button
              type="button"
              onClick={() => void loadGrades()}
              disabled={loading}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-brand-green/20 bg-brand-green/5 px-4 py-2.5 text-sm font-semibold text-brand-green transition hover:border-brand-green/30 hover:bg-brand-green/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <TrendingUp
                className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
              />
              {loading ? 'Refreshing...' : 'Refresh Results'}
            </button>
          </div>
        </div>
      </div>

      {/* HISTORICAL ENTRY PANEL */}

      {showHistoricalForm && (
        <section className="overflow-hidden rounded-2xl border border-brand-green/20 bg-white shadow-soft">
          <div className="flex flex-col justify-between gap-3 border-b border-gray-100 bg-brand-green/[0.035] px-5 py-5 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-brand-green/10 p-2.5">
                <History className="h-5 w-5 text-brand-green" />
              </div>

              <div>
                <h2 className="font-semibold text-brand-dark">
                  Historical Physical Examination Results
                </h2>
                <p className="mt-1 text-xs leading-5 text-gray-500">
                  Record marks for students who completed physical
                  examinations before the LMS was introduced.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                resetHistoricalForm();
                setShowHistoricalForm(false);
              }}
              className="inline-flex items-center gap-2 self-start rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50"
            >
              <X className="h-4 w-4" />
              Close
            </button>
          </div>

          <div className="space-y-6 p-5">
            {/* ALERTS */}

            {historicalError && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{historicalError}</span>
              </div>
            )}

            {historicalSuccess && (
              <div className="flex items-start gap-2 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{historicalSuccess}</span>
              </div>
            )}

            {historicalLoading && (
              <div className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3 text-sm text-gray-600">
                Loading your assigned programmes, units and eligible students...
              </div>
            )}

            {/* EXAMINATION DETAILS */}

            <div>
              <h3 className="mb-3 text-sm font-semibold text-brand-dark">
                1. Examination Details
              </h3>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                    Programme
                  </label>

                  <select
                    value={historicalProgramId}
                    onChange={(event) =>
                      setHistoricalProgramId(event.target.value)
                    }
                    disabled={historicalLoading}
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-brand-green focus:ring-4 focus:ring-brand-green/10 disabled:bg-gray-50"
                  >
                    <option value="">Select programme</option>
                    {historicalPrograms.map((program) => (
                      <option key={program.id} value={program.id}>
                        {program.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                    Unit
                  </label>

                  <select
                    value={historicalUnitId}
                    onChange={(event) =>
                      setHistoricalUnitId(event.target.value)
                    }
                    disabled={!historicalProgramId || historicalLoading}
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-brand-green focus:ring-4 focus:ring-brand-green/10 disabled:bg-gray-50"
                  >
                    <option value="">Select unit</option>
                    {historicalUnits.map((unit) => (
                      <option key={unit.id} value={unit.id}>
                        {unit.code ? `${unit.code} - ` : ''}
                        {unit.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                    Academic Year
                  </label>

                  <input
                    type="text"
                    list="historical-academic-years"
                    value={historicalAcademicYear}
                    onChange={(event) =>
                      setHistoricalAcademicYear(event.target.value)
                    }
                    placeholder="e.g. 2024/2025"
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-brand-green focus:ring-4 focus:ring-brand-green/10"
                  />

                  <datalist id="historical-academic-years">
                    {(historicalOptions.academicYears || []).map(
                      (year) => (
                        <option key={year} value={year} />
                      )
                    )}
                  </datalist>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                    Term <span className="font-normal text-gray-400">(optional)</span>
                  </label>

                  <select
                    value={historicalTermId}
                    onChange={(event) =>
                      setHistoricalTermId(event.target.value)
                    }
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-brand-green focus:ring-4 focus:ring-brand-green/10"
                  >
                    <option value="">Not specified</option>
                    {(historicalOptions.terms || [])
                      .filter(
                        (term) =>
                          !term.academicYear ||
                          !historicalAcademicYear ||
                          term.academicYear === historicalAcademicYear
                      )
                      .map((term) => (
                        <option key={term.id} value={term.id}>
                          {term.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                    Examination Title
                  </label>

                  <input
                    type="text"
                    value={historicalExamTitle}
                    onChange={(event) =>
                      setHistoricalExamTitle(event.target.value)
                    }
                    placeholder="e.g. Physical Examination"
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-brand-green focus:ring-4 focus:ring-brand-green/10"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                    Examination Date
                  </label>

                  <input
                    type="date"
                    value={historicalExamDate}
                    onChange={(event) =>
                      setHistoricalExamDate(event.target.value)
                    }
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-brand-green focus:ring-4 focus:ring-brand-green/10"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                    Total Marks
                  </label>

                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={historicalTotalMarks}
                    onChange={(event) =>
                      setHistoricalTotalMarks(event.target.value)
                    }
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-brand-green focus:ring-4 focus:ring-brand-green/10"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-gray-100" />

            {/* INDIVIDUAL ENTRY */}

            <div>
              <div className="mb-3">
                <h3 className="text-sm font-semibold text-brand-dark">
                  2. Individual Result Entry
                </h3>
                <p className="mt-1 text-xs text-gray-500">
                  Select an eligible student and enter their physical
                  examination score.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="md:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                    Student
                  </label>

                  <select
                    value={selectedStudentId}
                    onChange={(event) =>
                      setSelectedStudentId(event.target.value)
                    }
                    disabled={!selectedHistoricalUnit}
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-brand-green focus:ring-4 focus:ring-brand-green/10 disabled:bg-gray-50"
                  >
                    <option value="">
                      {historicalLoading
                        ? 'Loading assigned students...'
                        : eligibleStudents.length === 0
                          ? 'No assigned students in this unit'
                          : 'Select student'}
                    </option>
                    {filteredEligibleStudents.map((student) => (
                      <option
                        key={student.applicationId}
                        value={student.applicationId}
                      >
                        {student.studentName} — {student.admissionNumber}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(event) =>
                      setStudentSearch(event.target.value)
                    }
                    placeholder="Filter eligible students..."
                    className="mt-2 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs outline-none focus:border-brand-green focus:ring-4 focus:ring-brand-green/10"
                  />

                  <p className="mt-1.5 text-xs text-gray-400">
                    {eligibleStudents.length} eligible student(s) in
                    this unit.
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                    Score
                  </label>

                  <input
                    type="number"
                    min="0"
                    max={historicalTotalMarks}
                    step="0.01"
                    value={individualScore}
                    onChange={(event) =>
                      setIndividualScore(event.target.value)
                    }
                    placeholder="Enter score"
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-brand-green focus:ring-4 focus:ring-brand-green/10"
                  />

                  <p className="mt-1.5 text-xs text-gray-400">
                    Maximum: {historicalTotalMarks || '—'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void saveIndividualResult()}
                disabled={historicalSaving || historicalLoading}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-brand-green px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-green/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {historicalSaving ? 'Saving...' : 'Save Individual Result'}
              </button>
            </div>

            <div className="border-t border-gray-100" />

            {/* CSV BULK UPLOAD */}

            <div>
              <div className="mb-3">
                <h3 className="text-sm font-semibold text-brand-dark">
                  3. CSV Bulk Upload
                </h3>
                <p className="mt-1 text-xs leading-5 text-gray-500">
                  Download the unit-specific template, enter scores,
                  upload it and review the validation preview before
                  saving.
                </p>
              </div>

              <div className="flex flex-col gap-3 rounded-xl border border-dashed border-gray-300 bg-gray-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-gray-700">
                    Download eligible students template
                  </p>
                  <p className="mt-1 text-xs text-gray-500">
                    The CSV contains application IDs and admission
                    numbers to identify students correctly.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={downloadHistoricalTemplate}
                  disabled={
                    !selectedHistoricalUnit ||
                    eligibleStudents.length === 0 ||
                    historicalLoading
                  }
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-brand-green/20 bg-white px-4 py-2.5 text-sm font-semibold text-brand-green transition hover:bg-brand-green/5 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Download className="h-4 w-4" />
                  Download CSV Template
                </button>
              </div>

              <div className="mt-4">
                <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                  Upload completed CSV file
                </label>

                <input
                  ref={csvInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(event) => void handleCsvUpload(event)}
                  className="block w-full cursor-pointer rounded-xl border border-gray-200 bg-white text-sm text-gray-600 file:mr-4 file:cursor-pointer file:border-0 file:bg-brand-green/5 file:px-4 file:py-3 file:text-sm file:font-semibold file:text-brand-green hover:file:bg-brand-green/10"
                />

                {csvFileName && (
                  <p className="mt-2 text-xs text-gray-500">
                    Selected file: <strong>{csvFileName}</strong>
                  </p>
                )}
              </div>

              {/* CSV PREVIEW */}

              {csvPreviewReady && (
                <div className="mt-5 overflow-hidden rounded-xl border border-gray-200">
                  <div className="flex flex-col justify-between gap-2 border-b border-gray-100 bg-gray-50 px-4 py-3 sm:flex-row sm:items-center">
                    <div>
                      <h4 className="text-sm font-semibold text-gray-800">
                        CSV Validation Preview
                      </h4>
                      <p className="mt-1 text-xs text-gray-500">
                        {csvRows.filter((row) => row.valid).length} valid
                        {' · '}
                        {csvRows.filter((row) => !row.valid).length} invalid
                        {' · '}
                        {csvRows.length} total
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setCsvRows([]);
                        setCsvPreviewReady(false);
                        setCsvFileName('');
                        setHistoricalError('');
                        setHistoricalSuccess('');
                      }}
                      className="inline-flex items-center gap-1 self-start rounded-lg px-2 py-1 text-xs font-semibold text-gray-500 hover:bg-gray-100"
                    >
                      <X className="h-3.5 w-3.5" />
                      Clear preview
                    </button>
                  </div>

                  <div className="max-h-72 overflow-auto">
                    <table className="min-w-full divide-y divide-gray-100 text-sm">
                      <thead className="sticky top-0 bg-white">
                        <tr>
                          <th className="px-4 py-3 text-left text-[10px] font-bold uppercase tracking-wider text-gray-500">
                            Student
                          </th>
                          <th className="px-4 py-3 text-left text-[10px] font-bold uppercase tracking-wider text-gray-500">
                            Admission No.
                          </th>
                          <th className="px-4 py-3 text-left text-[10px] font-bold uppercase tracking-wider text-gray-500">
                            Score
                          </th>
                          <th className="px-4 py-3 text-left text-[10px] font-bold uppercase tracking-wider text-gray-500">
                            Validation
                          </th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-gray-100">
                        {csvRows.map((row, index) => (
                          <tr key={`${row.applicationId}-${index}`}>
                            <td className="px-4 py-3 text-gray-700">
                              {row.studentName}
                            </td>
                            <td className="px-4 py-3 text-gray-500">
                              {row.admissionNumber}
                            </td>
                            <td className="px-4 py-3 font-semibold text-gray-700">
                              {row.score}
                              <span className="font-normal text-gray-400">
                                {' '}/ {historicalTotalMarks}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              {row.valid ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-1 text-xs font-semibold text-green-700">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Valid
                                </span>
                              ) : (
                                <span
                                  title={row.error}
                                  className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-1 text-xs font-semibold text-red-700"
                                >
                                  <AlertCircle className="h-3 w-3" />
                                  {row.error || 'Invalid'}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex flex-col justify-between gap-3 border-t border-gray-100 bg-gray-50/60 px-4 py-3 sm:flex-row sm:items-center">
                    <p className="text-xs text-gray-500">
                      {csvRows.every((row) => row.valid)
                        ? 'All rows passed validation.'
                        : 'Resolve all invalid rows and upload the corrected CSV.'}
                    </p>

                    <button
                      type="button"
                      onClick={() => void saveBulkResults()}
                      disabled={
                        historicalSaving ||
                        csvRows.length === 0 ||
                        csvRows.some((row) => !row.valid)
                      }
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-green px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-green/90 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Upload className="h-4 w-4" />
                      {historicalSaving
                        ? 'Saving Results...'
                        : `Save ${csvRows.length} Results`}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
              <p className="text-xs leading-5 text-amber-800">
                <strong>Important:</strong> These records are saved as
                historical physical examination results. They are
                separate from online CATs, quizzes and assignments.
                Confirm the programme, unit, academic year and total
                marks before saving.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* ERROR BANNER */}

      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <FileText className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* STATISTICS */}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="group relative overflow-hidden rounded-2xl border border-gray-100 bg-white p-5 shadow-soft transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
          <div className="absolute inset-x-0 top-0 h-1 bg-brand-green" />
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                Students
              </p>
              <p className="mt-2 text-3xl font-bold text-brand-dark">
                {summary.totalStudents}
              </p>
              <p className="mt-1 text-xs text-gray-400">
                Students represented
              </p>
            </div>
            <div className="rounded-xl bg-brand-green/10 p-3 transition group-hover:scale-105">
              <Users className="h-5 w-5 text-brand-green" />
            </div>
          </div>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-gray-100 bg-white p-5 shadow-soft transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
          <div className="absolute inset-x-0 top-0 h-1 bg-blue-500" />
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                Assessments
              </p>
              <p className="mt-2 text-3xl font-bold text-brand-dark">
                {summary.totalAssessments}
              </p>
              <p className="mt-1 text-xs text-gray-400">
                Recorded assessments
              </p>
            </div>
            <div className="rounded-xl bg-blue-50 p-3 transition group-hover:scale-105">
              <ClipboardList className="h-5 w-5 text-blue-600" />
            </div>
          </div>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-gray-100 bg-white p-5 shadow-soft transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
          <div className="absolute inset-x-0 top-0 h-1 bg-brand-gold" />
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                Graded
              </p>
              <p className="mt-2 text-3xl font-bold text-brand-dark">
                {summary.totalGraded}
              </p>
              <p className="mt-1 text-xs text-gray-400">
                Finalized results
              </p>
            </div>
            <div className="rounded-xl bg-brand-gold/10 p-3 transition group-hover:scale-105">
              <Award className="h-5 w-5 text-brand-gold" />
            </div>
          </div>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-gray-100 bg-white p-5 shadow-soft transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
          <div className="absolute inset-x-0 top-0 h-1 bg-yellow-500" />
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                Average Score
              </p>
              <p className="mt-2 text-3xl font-bold text-brand-dark">
                {summary.averageScore.toFixed(2)}
                <span className="ml-0.5 text-lg text-gray-400">%</span>
              </p>
              <p className="mt-1 text-xs text-gray-400">
                Across finalized results
              </p>
            </div>
            <div className="rounded-xl bg-yellow-50 p-3 transition group-hover:scale-105">
              <BarChart3 className="h-5 w-5 text-yellow-600" />
            </div>
          </div>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-gray-100 bg-white p-5 shadow-soft transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
          <div className="absolute inset-x-0 top-0 h-1 bg-emerald-500" />
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                Pass Rate
              </p>
              <p className="mt-2 text-3xl font-bold text-brand-dark">
                {summary.passRate.toFixed(2)}
                <span className="ml-0.5 text-lg text-gray-400">%</span>
              </p>
              <p className="mt-1 text-xs text-gray-400">
                Finalized assessments
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50 p-3 transition group-hover:scale-105">
              <GraduationCap className="h-5 w-5 text-emerald-600" />
            </div>
          </div>
        </div>
      </div>

      {/* FILTERS */}

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-soft">
        <div className="border-b border-gray-100 bg-gradient-to-r from-brand-green/[0.03] to-transparent px-5 py-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold text-brand-dark">
                Filter Results
              </h2>
              <p className="mt-0.5 text-xs text-gray-500">
                Search and narrow down assessment records.
              </p>
            </div>

            <span className="inline-flex w-fit items-center rounded-full bg-brand-green/5 px-3 py-1 text-xs font-semibold text-brand-green">
              {filteredGrades.length} result
              {filteredGrades.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        <div className="p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search student, admission no..."
                className="w-full rounded-xl border border-gray-200 bg-gray-50/50 py-2.5 pl-10 pr-3 text-sm text-gray-700 outline-none transition placeholder:text-gray-400 hover:bg-white focus:border-brand-green focus:bg-white focus:ring-4 focus:ring-brand-green/10"
              />
            </div>

            <div className="relative">
              <select
                value={programFilter}
                onChange={(event) =>
                  handleProgramChange(event.target.value)
                }
                className="w-full appearance-none rounded-xl border border-gray-200 bg-gray-50/50 px-3 py-2.5 pr-9 text-sm text-gray-700 outline-none transition hover:bg-white focus:border-brand-green focus:bg-white focus:ring-4 focus:ring-brand-green/10"
              >
                <option value="all">All Programmes</option>
                {programs.map((program) => (
                  <option key={program} value={program}>
                    {program}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            </div>

            <div className="relative">
              <select
                value={unitFilter}
                onChange={(event) =>
                  setUnitFilter(event.target.value)
                }
                className="w-full appearance-none rounded-xl border border-gray-200 bg-gray-50/50 px-3 py-2.5 pr-9 text-sm text-gray-700 outline-none transition hover:bg-white focus:border-brand-green focus:bg-white focus:ring-4 focus:ring-brand-green/10"
              >
                <option value="all">All Units</option>
                {units.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            </div>

            <div className="relative">
              <select
                value={assessmentFilter}
                onChange={(event) =>
                  setAssessmentFilter(event.target.value)
                }
                className="w-full appearance-none rounded-xl border border-gray-200 bg-gray-50/50 px-3 py-2.5 pr-9 text-sm text-gray-700 outline-none transition hover:bg-white focus:border-brand-green focus:bg-white focus:ring-4 focus:ring-brand-green/10"
              >
                <option value="all">All Assessments</option>
                {assessmentTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            </div>
          </div>
        </div>
      </div>

      {/* RESULTS TABLE */}

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-soft">
        <div className="flex flex-col justify-between gap-3 border-b border-gray-100 bg-white px-5 py-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-brand-green/10 p-2.5">
              <ClipboardList className="h-5 w-5 text-brand-green" />
            </div>

            <div>
              <h2 className="font-semibold text-brand-dark">
                Assessment Results
              </h2>
              <p className="mt-1 text-xs text-gray-500">
                {filteredGrades.length} result
                {filteredGrades.length === 1 ? '' : 's'} matching
                your current filters
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 font-medium text-amber-700 ring-1 ring-inset ring-amber-600/10">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              Pending Grading
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-3 py-1.5 font-medium text-green-700 ring-1 ring-inset ring-green-600/10">
              <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
              Finalized
            </span>
          </div>
        </div>

        {paginatedGrades.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
            <div className="rounded-2xl bg-gray-100 p-4">
              <ClipboardList className="h-8 w-8 text-gray-400" />
            </div>

            <h3 className="mt-4 font-semibold text-gray-700">
              No results found
            </h3>

            <p className="mt-1 max-w-md text-sm leading-6 text-gray-500">
              There are no assessment results matching the current
              search and filters.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-100">
                <thead className="bg-gray-50/80">
                  <tr>
                    {[
                      'Student',
                      'Programme',
                      'Unit',
                      'Assessment',
                      'Score',
                      '%',
                      'Grade',
                      'Status',
                    ].map((heading) => (
                      <th
                        key={heading}
                        className="whitespace-nowrap px-5 py-3.5 text-left text-[11px] font-bold uppercase tracking-wider text-gray-500"
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100 bg-white">
                  {paginatedGrades.map((grade) => {
                    const assessmentType =
                      getAssessmentTypeLabel(grade.assessmentType);

                    const status = getStatusLabel(grade.status);

                    const isHistorical =
                      grade.source === 'historical_physical' ||
                      grade.assessmentType === 'historical_physical' ||
                      assessmentType ===
                        'Historical Physical Examination';

                    return (
                      <tr
                        key={`${grade.assessmentType}-${grade.id}`}
                        className="group transition hover:bg-brand-green/[0.025]"
                      >
                        <td className="whitespace-nowrap px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-green/10 text-xs font-bold text-brand-green">
                              {grade.studentName
                                .trim()
                                .charAt(0)
                                .toUpperCase() || '?'}
                            </div>

                            <div>
                              <p className="font-semibold text-gray-800">
                                {grade.studentName}
                              </p>
                              <p className="mt-0.5 text-xs text-gray-500">
                                {grade.admissionNumber ||
                                  'No admission number'}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="px-5 py-4">
                          <p className="max-w-[220px] text-sm leading-5 text-gray-700">
                            {grade.programName}
                          </p>
                        </td>

                        <td className="px-5 py-4">
                          <p className="text-sm font-semibold text-gray-700">
                            {grade.unitName}
                          </p>
                          {grade.unitCode && (
                            <p className="mt-0.5 text-xs font-medium text-brand-green/70">
                              {grade.unitCode}
                            </p>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <div>
                            <p className="max-w-[220px] text-sm font-semibold leading-5 text-gray-700">
                              {grade.assessmentName}
                            </p>

                            <span
                              className={`mt-1.5 inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                                isHistorical
                                  ? 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20'
                                  : assessmentType ===
                                      'Final Examination'
                                    ? 'bg-purple-50 text-purple-700 ring-1 ring-inset ring-purple-600/10'
                                    : assessmentType === 'CAT'
                                      ? 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/10'
                                      : 'bg-gray-50 text-gray-600 ring-1 ring-inset ring-gray-600/10'
                              }`}
                            >
                              {assessmentType}
                            </span>

                            {isHistorical && grade.academicYear && (
                              <p className="mt-1 text-[11px] text-gray-400">
                                Academic year: {grade.academicYear}
                              </p>
                            )}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-5 py-4">
                          <span className="text-sm font-bold text-brand-dark">
                            {grade.score}
                          </span>
                          <span className="text-sm text-gray-400">
                            {' '}/ {grade.totalMarks}
                          </span>
                        </td>

                        <td className="whitespace-nowrap px-5 py-4">
                          <span className="text-sm font-semibold text-gray-700">
                            {Number(grade.percentage).toFixed(2)}%
                          </span>
                        </td>

                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex min-w-[44px] items-center justify-center rounded-full px-2.5 py-1 text-xs font-bold ${getGradeClass(
                              grade.grade
                            )}`}
                          >
                            {grade.grade || '-'}
                          </span>
                        </td>

                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${getStatusClass(
                              grade.status
                            )}`}
                          >
                            {status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* PAGINATION */}

            <div className="flex flex-col justify-between gap-3 border-t border-gray-100 bg-gray-50/40 px-5 py-4 sm:flex-row sm:items-center">
              <p className="text-sm text-gray-500">
                Showing{' '}
                <span className="font-semibold text-gray-700">
                  {(safePage - 1) * itemsPerPage + 1}
                </span>
                {' '}to{' '}
                <span className="font-semibold text-gray-700">
                  {Math.min(
                    safePage * itemsPerPage,
                    filteredGrades.length
                  )}
                </span>
                {' '}of{' '}
                <span className="font-semibold text-gray-700">
                  {filteredGrades.length}
                </span>
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPage((current) => Math.max(1, current - 1))
                  }
                  disabled={safePage <= 1}
                  className="rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm font-medium text-gray-600 shadow-sm transition hover:border-brand-green/30 hover:bg-brand-green/5 hover:text-brand-green disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>

                <span className="rounded-xl border border-gray-100 bg-white px-3.5 py-2 text-sm text-gray-500 shadow-sm">
                  Page{' '}
                  <span className="font-semibold text-brand-dark">
                    {safePage}
                  </span>
                  {' '}of{' '}
                  <span className="font-semibold text-brand-dark">
                    {totalPages}
                  </span>
                </span>

                <button
                  type="button"
                  onClick={() =>
                    setPage((current) =>
                      Math.min(totalPages, current + 1)
                    )
                  }
                  disabled={safePage >= totalPages}
                  className="rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm font-medium text-gray-600 shadow-sm transition hover:border-brand-green/30 hover:bg-brand-green/5 hover:text-brand-green disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
