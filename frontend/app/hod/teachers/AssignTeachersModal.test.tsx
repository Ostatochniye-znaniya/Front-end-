import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { json, mockApi } from '@/tests/api';
import type { DepartmentTesting } from '@/services/teacherAssignments';
import AssignTeachersModal from './AssignTeachersModal';

const PAIRS = [
    { pairNumber: 1, startsAt: '09:00:00', endsAt: '10:30:00' },
    { pairNumber: 2, startsAt: '10:40:00', endsAt: '12:10:00' },
    { pairNumber: 3, startsAt: '12:40:00', endsAt: '14:10:00' },
];

const testing: DepartmentTesting = {
    testingId: 7,
    groupId: 1,
    groupName: '221-321',
    groupDepartmentName: 'ИиИТ',
    groupFacultyName: 'ФИТ',
    disciplineId: 1,
    disciplineName: 'Базы данных',
    disciplineDepartmentName: 'ИиИТ',
    kind: 'own',
    canManage: true,
    externalRequestSentAt: null,
    periodStart: '2026-11-23',
    periodEnd: '2026-12-12',
    recommendedDate: null,
    recommendedPair: null,
    scheduledDate: null,
    scheduledTime: null,
    scheduledPair: null,
    teachers: [{ teacherId: 1, teacherName: 'Харченко Елена Алексеевна', status: 'pending', comment: null, respondedAt: null }],
};

const schedules: Record<string, { teacherName: string; busy: { date: string; pairNumber: number; reasons: string[] }[]; error?: string }> = {
    '1': {
        teacherName: 'Харченко Елена Алексеевна',
        busy: [{ date: '2026-11-24', pairNumber: 2, reasons: ['10:40–12:10 Основы программирования'] }],
    },
    '2': {
        teacherName: 'Петров Пётр Петрович',
        busy: [{ date: '2026-11-24', pairNumber: 3, reasons: ['Лекция по модулю'] }],
    },
    '3': { teacherName: 'Сидоров Сидор', busy: [], error: 'Admin API вернул HTTP 502 при получении расписания.' },
};

function setupApi() {
    const api = mockApi();
    api.on('GET /csh/api/Testing/7/available-teachers', () =>
        json(Object.entries(schedules).map(([id, s]) => ({ teacherId: Number(id), teacherName: s.teacherName }))));
    api.on('GET /csh/api/Testing/7/availability', () => {
        // mockApi оставляет только последнее значение повторяющегося teacherIds, поэтому состав задаёт тест
        const ids = lastAvailabilityIds;
        return json({
            periodStart: '2026-11-23',
            periodEnd: '2026-12-12',
            orderNumber: '12-ОД',
            groupBusy: [{ date: '2026-11-26', pairNumber: 1, reasons: ['Проверка: 221-321 — Сети'] }],
            teachers: ids.map((id) => ({
                teacherId: Number(id),
                teacherName: schedules[id].teacherName,
                scheduleLoaded: !schedules[id].error,
                scheduleError: schedules[id].error ?? null,
                busy: schedules[id].busy,
            })),
        });
    });
    api.on('PUT /csh/api/Testing/7/teacher-assignments', () => json({}));
    return api;
}

let lastAvailabilityIds: string[] = [];

function renderModal(props: Partial<React.ComponentProps<typeof AssignTeachersModal>> = {}) {
    const onSaved = vi.fn();
    render(<AssignTeachersModal testing={testing} pairs={PAIRS} onClose={() => {}} onSaved={onSaved} {...props} />);
    return { onSaved, user: userEvent.setup() };
}

const dialog = () => screen.getByRole('dialog');
const save = () => within(dialog()).getByRole('button', { name: 'Сохранить' });

describe('AssignTeachersModal', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-11-20T10:00:00+03:00'));
        lastAvailabilityIds = [];
        // CheckBox следит за системной темой, а в jsdom matchMedia нет
        vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    });

    it('показывает период из приказа вместо полей периода', async () => {
        setupApi();
        renderModal();

        expect(await screen.findByText(/2-й этап приказа № 12-ОД/)).toBeInTheDocument();
        expect(screen.getByText(/23\.11\.2026 – 12\.12\.2026/)).toBeInTheDocument();
        expect(dialog().querySelector('input[type="date"]')).toBeNull();
    });

    it('без выданного приказа назначать нельзя', async () => {
        const api = setupApi();
        const { user } = renderModal({ testing: { ...testing, periodStart: null, periodEnd: null } });

        expect(screen.getByText(/ЛПР ещё не выдал приказ на текущий семестр/)).toBeInTheDocument();
        await user.click(await screen.findByText('Петров Пётр Петрович'));
        expect(save()).toBeDisabled();
        expect(api.calls('GET /csh/api/Testing/7/availability')).toHaveLength(0);
    });

    it('рекомендует только свободное у всех выбранных время и сохраняет без периода', async () => {
        const api = setupApi();
        lastAvailabilityIds = ['1'];
        const { onSaved, user } = renderModal();

        await screen.findByRole('button', { name: /^24 ноября/ });
        await user.click(screen.getByRole('button', { name: /^24 ноября/ }));
        const pairs = screen.getByLabelText('Пары 24.11.2026');
        expect(within(pairs).getByRole('button', { name: /2-я пара/ })).toBeDisabled();
        expect(within(pairs).getByRole('button', { name: /2-я пара/ })).toHaveTextContent('Харченко Е. А.');
        // Пара 3 пока свободна
        await user.click(within(pairs).getByRole('button', { name: /3-я пара/ }));
        expect(screen.getByText('Рекомендация: 24.11.2026, 3-я пара (12:40–14:10)')).toBeInTheDocument();

        // Добавили преподавателя, у которого 3-я пара занята — рекомендация становится недопустимой
        lastAvailabilityIds = ['1', '2'];
        await user.click(screen.getByText('Петров Пётр Петрович'));
        expect(await screen.findByText(/Рекомендуемое время занято: Петров П\. П\.: Лекция по модулю/)).toBeInTheDocument();
        expect(save()).toBeDisabled();

        // Выбираем свободную у обоих пару и сохраняем
        await user.click(within(screen.getByLabelText('Пары 24.11.2026')).getByRole('button', { name: /1-я пара/ }));
        await waitFor(() => expect(save()).toBeEnabled());
        await user.click(save());

        await waitFor(() => expect(onSaved).toHaveBeenCalled());
        const [put] = api.calls('PUT /csh/api/Testing/7/teacher-assignments');
        expect(put.body).toEqual({ teacherIds: [1, 2], recommendedDate: '2026-11-24', recommendedPair: 1 });
        expect(api.unexpected).toEqual([]);
    });

    it('предупреждает, если расписание преподавателя не загрузилось, и учитывает проверки группы', async () => {
        setupApi();
        lastAvailabilityIds = ['1', '3'];
        const { user } = renderModal({
            testing: {
                ...testing,
                teachers: [...testing.teachers, { teacherId: 3, teacherName: 'Сидоров Сидор', status: 'pending', comment: null, respondedAt: null }],
            },
        });

        expect(await screen.findByText(/Расписание Сидоров С\. не загружено: Admin API вернул HTTP 502/)).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: /^26 ноября/ }));
        expect(within(screen.getByLabelText('Пары 26.11.2026')).getByRole('button', { name: /1-я пара/ }))
            .toHaveTextContent('Группа: Проверка: 221-321 — Сети');
    });
});
