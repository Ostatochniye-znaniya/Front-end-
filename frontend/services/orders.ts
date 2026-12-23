const API_BASE_URL = "/csh/api";

export type OrderStatus = "draft" | "project" | "issued";

export interface CreateOrderRequest {
  semesterId: number;
  testingStartDate: string;
  testingEndDate: string;
  educationControlDepartmentHead: string;
  educationalMethodicalCenterHead: string;
  inspectionSummaryDeadline: string;
  surveySummaryDeadline: string;
  requiresPaperReports: boolean;
  paperReportDeadline: string | null;
  electronicReportDeadline: string;
  preparationStartDate: string;
  preparationEndDate: string;
  testingStageStartDate: string;
  testingStageEndDate: string;
  resultsProcessingStartDate: string;
  surveyStartDate: string;
  surveyEndDate: string;
  onlineSeminarDate: string;
}

export interface OrderSemester {
  id: number;
  semesterYear: number;
  semesterPart: 1 | 2;
}

export interface OrderEssentials {
  id: number;
  number: string | null;
  name: string;
  status: OrderStatus;
  orderDate: string | null;
  testingStartDate: string;
  testingEndDate: string;
  semester: OrderSemester;
}

export interface OrderDetails extends OrderEssentials {
  educationControlDepartmentHead: string;
  educationalMethodicalCenterHead: string;
  inspectionSummaryDeadline: string;
  surveySummaryDeadline: string;
  requiresPaperReports: boolean;
  paperReportDeadline: string | null;
  electronicReportDeadline: string;
  preparationStartDate: string | null;
  preparationEndDate: string | null;
  testingStageStartDate: string | null;
  testingStageEndDate: string | null;
  resultsProcessingStartDate: string | null;
  surveyStartDate: string | null;
  surveyEndDate: string | null;
  onlineSeminarDate: string | null;
  version: string;
  fileSize: number;
  createdAt: string;
  createdByUserId: number | null;
  createdByName: string | null;
}

export function formatOrderDate(value: string | null): string {
  return value === null ? "Не указано" : value.split("-").reverse().join(".");
}

export function formatOrderStatus(status: OrderStatus): string {
  return { draft: "Черновик", project: "Проект", issued: "Утверждён" }[status];
}

export function formatOrderAcademicYear(semester: OrderSemester): string {
  const start = semester.semesterPart === 1 ? semester.semesterYear - 1 : semester.semesterYear;
  return `${start}/${start + 1}`;
}

export function formatOrderSemester(semester: OrderSemester): string {
  return `${semester.semesterPart === 1 ? "Весенний" : "Осенний"} ${semester.semesterYear}`;
}

type JsonObject = Record<string, unknown>;
const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

function isSemester(value: unknown): value is OrderSemester {
  return isObject(value) && isId(value.id) && isId(value.semesterYear)
    && value.semesterYear <= 9999 && (value.semesterPart === 1 || value.semesterPart === 2);
}

function isOrderStatus(value: unknown): value is OrderStatus {
  return value === "draft" || value === "project" || value === "issued";
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isOrder(value: unknown): value is OrderEssentials {
  return isObject(value) && isId(value.id) && (value.number === null || typeof value.number === "string")
    && typeof value.name === "string"
    && isOrderStatus(value.status) && (value.orderDate === null || isCalendarDate(value.orderDate))
    && isCalendarDate(value.testingStartDate) && isCalendarDate(value.testingEndDate)
    && value.testingEndDate >= value.testingStartDate && isSemester(value.semester);
}

function isOrderDetails(value: unknown): value is OrderDetails {
  return isObject(value) && isOrder(value)
    && typeof value.educationControlDepartmentHead === "string" && typeof value.educationalMethodicalCenterHead === "string"
    && isCalendarDate(value.inspectionSummaryDeadline) && isCalendarDate(value.surveySummaryDeadline)
    && typeof value.requiresPaperReports === "boolean"
    && (value.requiresPaperReports ? isCalendarDate(value.paperReportDeadline) : value.paperReportDeadline === null)
    && isCalendarDate(value.electronicReportDeadline)
    && (value.preparationStartDate === null || isCalendarDate(value.preparationStartDate)) && (value.preparationEndDate === null || isCalendarDate(value.preparationEndDate))
    && (value.resultsProcessingStartDate === null || isCalendarDate(value.resultsProcessingStartDate))
    && (value.surveyStartDate === null || isCalendarDate(value.surveyStartDate)) && (value.surveyEndDate === null || isCalendarDate(value.surveyEndDate))
    && (value.testingStageStartDate === null || isCalendarDate(value.testingStageStartDate))
    && (value.testingStageEndDate === null || isCalendarDate(value.testingStageEndDate))
    && (value.onlineSeminarDate === null || isCalendarDate(value.onlineSeminarDate))
    && typeof value.version === "string" && value.version.length > 0
    && typeof value.fileSize === "number" && Number.isSafeInteger(value.fileSize) && value.fileSize >= 0
    && typeof value.createdAt === "string" && !Number.isNaN(Date.parse(value.createdAt))
    && (value.createdByUserId === null || isId(value.createdByUserId))
    && (value.createdByName === null || typeof value.createdByName === "string");
}

export function getOrderDownloadName(order: OrderDetails): string {
  const name = order.number || formatOrderSemester(order.semester);
  const safeName = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim();
  return `Приказ-${safeName}-${order.id}.docx`;
}

async function getErrorMessage(
  response: Response,
  fallback: string,
): Promise<string> {
  try {
    const body: unknown = await response.json();

    if (typeof body === "object" && body !== null) {
      const error = "error" in body ? body.error : undefined;
      const detail = "detail" in body ? body.detail : undefined;
      const title = "title" in body ? body.title : undefined;

      if (typeof error === "string" && error) return error;
      if (typeof detail === "string" && detail) return detail;
      if (typeof title === "string" && title) return title;
    }
  } catch {
  }

  return `${fallback} (HTTP ${response.status})`;
}

export async function createOrder(data: CreateOrderRequest): Promise<number> {
  const response = await fetch(`${API_BASE_URL}/createOrder`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    throw new Error(
      await getErrorMessage(response, "Не удалось сформировать приказ"),
    );
  }
  const created: unknown = await response.json();
  if (!isObject(created) || !isId(created.id)) throw new Error("Проверьте список приказов. Сервер не вернул идентификатор.");
  return created.id;
}

export async function getOrderSemesters(signal?: AbortSignal): Promise<OrderSemester[]> {
  const response = await fetch(`${API_BASE_URL}/Semester/GetSemesters`, {
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw new Error(await getErrorMessage(response, "Не удалось загрузить список семестров"));
  }
  const data: unknown = await response.json();
  if (!Array.isArray(data) || !data.every(isSemester)
    || new Set(data.map((semester) => semester.id)).size !== data.length) {
    throw new Error("Сервер вернул некорректный справочник семестров");
  }
  return data.sort((a, b) => b.semesterYear - a.semesterYear || b.semesterPart - a.semesterPart);
}

export async function getOrders(signal?: AbortSignal, status?: OrderStatus): Promise<OrderEssentials[]> {
  if (status !== undefined && !isOrderStatus(status)) throw new Error("Некорректный статус приказа");
  const query = status ? `?status=${status}` : "";
  const response = await fetch(`${API_BASE_URL}/getOrdersEssentials${query}`, {
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    throw new Error(
      await getErrorMessage(response, "Не удалось получить приказы"),
    );
  }

  const data: unknown = await response.json();

  if (!Array.isArray(data) || !data.every(isOrder)
    || (status && data.some((order) => order.status !== status))
    || new Set(data.map((order) => order.id)).size !== data.length) {
    throw new Error("Сервер вернул некорректный список приказов");
  }

  return data as OrderEssentials[];
}

export async function getOrderDetails(id: number, signal?: AbortSignal): Promise<OrderDetails> {
  if (!isId(id)) throw new Error("Некорректный идентификатор приказа");
  const response = await fetch(`${API_BASE_URL}/getOrderDetails/${id}`, { cache: "no-store", signal });
  if (!response.ok) throw new Error(await getErrorMessage(response, "Не удалось загрузить реквизиты приказа"));
  const data: unknown = await response.json();
  if (!isOrderDetails(data) || data.id !== id) {
    throw new Error("Сервер вернул некорректные реквизиты приказа");
  }
  return data;
}

export async function getOrderFile(id: number, signal?: AbortSignal): Promise<Blob> {
  if (!isId(id)) throw new Error("Некорректный идентификатор приказа");
  const response = await fetch(
    `${API_BASE_URL}/getOrder/${encodeURIComponent(id)}`,
    { cache: "no-store", signal },
  );

  if (!response.ok) {
    throw new Error(
      await getErrorMessage(response, "Не удалось получить файл приказа"),
    );
  }

  const file = await response.blob();
  if (file.type.split(";")[0].trim().toLowerCase() !== "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || file.size === 0) {
    throw new Error("Сервер вернул некорректный DOCX приказа");
  }
  return file;
}

export interface Registration {
  number: string | null;
  orderDate: string | null;
}

export async function updateOrder(order: OrderDetails, fields: CreateOrderRequest, registration: Registration) {
  return saveChanges(order, "updateOrder", { ...fields, ...registration });
}

export async function startOrderProject(order: OrderDetails) {
  return saveChanges(order, "startOrderProject", {});
}

async function saveChanges(order: OrderDetails, action: "updateOrder" | "startOrderProject", fields: object) {
  const response = await fetch(`${API_BASE_URL}/${action}/${order.id}`, {
    method: action === "updateOrder" ? "PUT" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...fields, version: order.version }),
  });
  if (!response.ok) throw new Error(await getErrorMessage(response, "Не удалось изменить приказ"));
  const data: unknown = await response.json();
  if (!isOrderDetails(data) || data.id !== order.id) throw new Error("Проверьте изменения в списке приказов.");
  return data;
}
