const API_BASE_URL = '/csh/api';

export interface StatisticsSemesterOption {
  id: number;
  label: string;
  isSpring: boolean;
}

export interface ReportSubmissionProgress {
  semesters: StatisticsSemesterOption[];
  currentSemesterId: number | null;
  currentSemesterLabel: string;
  semesterId: number | null;
  semesterLabel: string | null;
  selectedGroupCount: number;
  expectedReports: number;
  submittedReports: number;
  signedReports: number;
}

export interface StatisticsCounts {
  groupCount: number;
  expectedReports: number;
  submittedReports: number;
  eReportDone: number;
  pReportDone: number;
  eReportRemarks: number;
  pReportRemarks: number;
}

export type ReportStatus = 'done' | 'remarks' | 'pending';

export interface GroupStatistics extends StatisticsCounts {
  id: number;
  groupNumber: string;
  eReportStatus: ReportStatus;
  pReportStatus: ReportStatus;
}

export interface StudyProgramStatistics extends StatisticsCounts {
  id: number;
  name: string;
  code: string;
  groups: GroupStatistics[];
}

export interface DepartmentStatistics extends StatisticsCounts {
  id: number;
  name: string;
  studyPrograms: StudyProgramStatistics[];
}

export interface FacultyStatistics extends StatisticsCounts {
  id: number;
  code: string;
  name: string;
  departments: DepartmentStatistics[];
}

export interface StatisticsSummary {
  semesterId: number;
  semesterLabel: string;
  isSpring: boolean;
  orderId: number | null;
  requiresPaperReports: boolean;
  faculties: FacultyStatistics[];
}


export interface DepartmentStatisticsDetails {
  departmentId: number;
  departmentName: string;
  facultyCode: string | null;
  semesterId: number;
  requiresPaperReports: boolean;
  studyPrograms: StudyProgramStatistics[];
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, { cache: 'no-store', signal });
  if (!response.ok) {
    let detail = '';
    try {
      const body = await response.json();
      detail = body?.error || body?.title || '';
    } catch {
      detail = '';
    }
    throw new Error(detail || `Ошибка загрузки статистики (HTTP ${response.status})`);
  }
  return response.json() as Promise<T>;
}

function query(params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === null || value === undefined || value === '') return;
    search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

export async function getStatisticsFilters(): Promise<{ semesters: StatisticsSemesterOption[] }> {
  return getJson('/Statistics/GetFilters');
}

export async function getReportSubmissionProgress(
  semesterId?: number,
  signal?: AbortSignal,
): Promise<ReportSubmissionProgress> {
  return getJson(`/Statistics/GetReportProgress${query({ semesterId })}`, signal);
}

export async function getStatisticsSummary(params: {
  semesterId?: number | null;
  facultyId?: number | null;
  departmentId?: number | null;
}): Promise<StatisticsSummary> {
  return getJson(`/Statistics/GetSummary${query(params)}`);
}

export async function getDepartmentStatisticsDetails(params: {
  semesterId?: number | null;
  departmentId?: number | null;
}): Promise<DepartmentStatisticsDetails> {
  return getJson(`/Statistics/GetDepartmentDetails${query(params)}`);
}
