/**
 * Занятость для календаря выбора даты и пары тестирования.
 *
 * Бэкенд (KnowledgeApp, TestingAvailabilityService) берёт период из 2-го этапа выданного приказа ЛПР на семестр,
 * расписание преподавателей — из личного кабинета через Admin API (lk_api getScheduleTeacher, с учётом периода
 * модульных дисциплин), и добавляет уже назначенные в системе проверки преподавателей и группы:
 *
 *   GET /csh/api/Testing/{id}/availability?teacherIds=1&teacherIds=2      — зав. кафедрой, любые преподаватели дисциплины
 *   GET /csh/api/TeacherWorkflow/GetTestingAvailability/{id}/availability — преподаватель, все назначенные на проверку
 */

export type BusySlot = {
    date: string;
    pairNumber: number;
    /** Чем занята пара: занятия по расписанию, другие проверки. */
    reasons: string[];
};

export type TeacherBusySchedule = {
    teacherId: number;
    teacherName: string | null;
    /** false — расписание из личного кабинета не получено (причина в scheduleError), в busy только проверки системы. */
    scheduleLoaded: boolean;
    scheduleError: string | null;
    busy: BusySlot[];
};

export type TestingAvailability = {
    /** null — на семестр нет выданного приказа, период тестирования не определён. */
    periodStart: string | null;
    periodEnd: string | null;
    orderNumber: string | null;
    teachers: TeacherBusySchedule[];
    /** Пары, в которые у группы уже стоят другие проверки. */
    groupBusy: BusySlot[];
};

export type SlotChoice = {
    date: string;
    pairNumber: number;
};

/** Пара сетки тестирований (startsAt/endsAt — «HH:mm» или «HH:mm:ss»). */
export type PairSlotLike = {
    pairNumber: number;
    startsAt: string;
    endsAt: string;
};

/** Причины занятости по дате и номеру пары, у каждой — чья она («Харченко Е. А.: …», «Группа: …»). */
export type BusyIndex = Map<string, Map<number, string[]>>;

async function errorMessage(res: Response, fallback: string): Promise<string> {
    try {
        const body = (await res.json()) as { error?: string; title?: string } | null;
        if (body?.error) return body.error;
        if (body?.title) return body.title;
    } catch {
        // тело не JSON — используем запасной текст
    }
    return `${fallback} (код ${res.status})`;
}

async function load(url: string, signal?: AbortSignal): Promise<TestingAvailability> {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(await errorMessage(res, "Не удалось загрузить расписание преподавателей"));
    return (await res.json()) as TestingAvailability;
}

/** Для зав. кафедрой: занятость выбранных преподавателей дисциплины. */
export function getDepartmentTestingAvailability(
    testingId: number,
    teacherIds: number[],
    signal?: AbortSignal,
): Promise<TestingAvailability> {
    const query = new URLSearchParams();
    [...new Set(teacherIds)].sort((a, b) => a - b).forEach(id => query.append("teacherIds", String(id)));
    const suffix = query.toString() ? `?${query}` : "";
    return load(`/csh/api/Testing/${testingId}/availability${suffix}`, signal);
}

/** Для преподавателя: занятость всех назначенных на его проверку преподавателей. */
export function getTeacherTestingAvailability(testingId: number, signal?: AbortSignal): Promise<TestingAvailability> {
    return load(`/csh/api/TeacherWorkflow/GetTestingAvailability/${testingId}/availability`, signal);
}

/** «Харченко Елена Алексеевна» → «Харченко Е. А.». */
export function shortName(fullName: string | null, fallback: string): string {
    const parts = (fullName ?? "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return fallback;
    const [surname, ...rest] = parts;
    return [surname, ...rest.map(part => `${part[0]}.`)].join(" ");
}

export function buildBusyIndex(teachers: TeacherBusySchedule[], groupBusy: BusySlot[] = []): BusyIndex {
    const index: BusyIndex = new Map();
    const add = (slot: BusySlot, owner: string) => {
        let byPair = index.get(slot.date);
        if (!byPair) index.set(slot.date, (byPair = new Map()));
        const reasons = byPair.get(slot.pairNumber) ?? [];
        for (const reason of slot.reasons.length > 0 ? slot.reasons : ["занято"]) {
            const text = `${owner}: ${reason}`;
            if (!reasons.includes(text)) reasons.push(text);
        }
        byPair.set(slot.pairNumber, reasons);
    };
    for (const teacher of teachers) {
        const owner = shortName(teacher.teacherName, `Преподаватель #${teacher.teacherId}`);
        teacher.busy.forEach(slot => add(slot, owner));
    }
    groupBusy.forEach(slot => add(slot, "Группа"));
    return index;
}

export function busyReasons(index: BusyIndex, date: string, pairNumber: number): string[] {
    return index.get(date)?.get(pairNumber) ?? [];
}

/** Дата в формате YYYY-MM-DD по местному времени. */
export function dateKey(date: Date): string {
    return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Почему дату нельзя выбрать, или null. Воскресенье — выходной, прошедшие дни не предлагаем. */
export function dateRestriction(date: string, periodStart: string, periodEnd: string, today: string): string | null {
    if (date < periodStart || date > periodEnd) return "Вне периода тестирования";
    if (new Date(`${date}T12:00:00`).getDay() === 0) return "Воскресенье";
    if (date < today) return "День уже прошёл";
    return null;
}

/** Номера свободных пар даты (дата сама по себе выбираемая — проверяется отдельно). */
export function freePairs(index: BusyIndex, date: string, pairs: PairSlotLike[]): number[] {
    return pairs.map(p => p.pairNumber).filter(pair => busyReasons(index, date, pair).length === 0);
}

/** Первый день периода, в который есть свободная пара (для начального показа календаря). */
export function firstAvailableDate(
    index: BusyIndex,
    pairs: PairSlotLike[],
    periodStart: string,
    periodEnd: string,
    today: string,
): string | null {
    const cursor = new Date(`${periodStart > today ? periodStart : today}T12:00:00`);
    for (let i = 0; i < 400; i++) {
        const key = dateKey(cursor);
        if (key > periodEnd) return null;
        if (!dateRestriction(key, periodStart, periodEnd, today) && freePairs(index, key, pairs).length > 0) return key;
        cursor.setDate(cursor.getDate() + 1);
    }
    return null;
}

export function formatDay(date: string): string {
    return date.split("-").reverse().join(".");
}

export function formatPairTime(pair: PairSlotLike): string {
    return `${pair.startsAt.slice(0, 5)}–${pair.endsAt.slice(0, 5)}`;
}
