import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { json, mockApi } from '@/tests/api';
import type { TeacherTesting } from '@/services/teacherWorkflow';
import TeacherDates from './page';

const BASE = '/csh/api/TeacherWorkflow';

const testing: TeacherTesting = {
    testingId: 7,
    reportId: null,
    groupName: '221-321',
    disciplineName: 'Базы данных',
    scheduledDate: null,
    scheduledTime: null,
    scheduledPair: null,
    selectionPeriodStart: '2026-11-23',
    selectionPeriodEnd: '2026-12-12',
    recommendedDate: '2026-11-24',
    recommendedPair: 2,
    isInPerson: true,
    room: 'Пр2301',
    lmsUrl: null,
    approvalStatus: 'pending',
    comment: null,
    respondedAt: null,
};

function setupApi() {
    const api = mockApi();
    api.on(`GET ${BASE}/GetTestings`, () => json([testing]));
    api.on(`GET ${BASE}/GetStageDeadlines`, () => json(null));
    api.on(`GET ${BASE}/GetTestingAvailability/7/availability`, () => json({
        periodStart: '2026-11-23',
        periodEnd: '2026-12-12',
        orderNumber: '12-ОД',
        groupBusy: [],
        teachers: [{
            teacherId: 4,
            teacherName: 'Харченко Елена Алексеевна',
            scheduleLoaded: true,
            scheduleError: null,
            busy: [{ date: '2026-11-24', pairNumber: 2, reasons: ['10:40–12:10 Основы программирования'] }],
        }],
    }));
    api.on(`POST ${BASE}/ValidateTestingSchedule/7/availability`, () => new Response(null, { status: 204 }));
    api.on(`PUT ${BASE}/ChooseTestingTime/7/choose-time`, (request) => {
        const { date, pairNumber } = request.body as { date: string; pairNumber: number };
        return json({ ...testing, scheduledDate: date, scheduledPair: pairNumber, scheduledTime: '12:40:00' });
    });
    return api;
}

describe('Страница преподавателя: выбор даты и пары', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-11-20T10:00:00+03:00'));
        vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    });

    it('выбирает время в календаре, где занятые у преподавателей пары закрыты', async () => {
        const api = setupApi();
        const user = userEvent.setup();
        render(<TeacherDates />);

        await user.click(await screen.findByRole('button', { name: 'Выбрать в календаре' }));
        const dialog = await screen.findByRole('dialog');
        expect(await within(dialog).findByText(/Период тестирования по приказу: 23\.11\.2026 – 12\.12\.2026/))
            .toBeInTheDocument();

        // Открывается день рекомендации кафедры, но её пара занята у преподавателя по расписанию
        const pairs = within(dialog).getByLabelText('Пары 24.11.2026');
        const recommendedPair = within(pairs).getByRole('button', { name: /2-я пара/ });
        expect(recommendedPair).toHaveTextContent('Харченко Е. А.: 10:40–12:10 Основы программирования');
        expect(within(dialog).getByText(/Это время занято/)).toBeInTheDocument();
        expect(within(dialog).getByRole('button', { name: 'Сохранить' })).toBeDisabled();

        await user.click(within(pairs).getByRole('button', { name: /3-я пара/ }));
        await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(api.calls(`PUT ${BASE}/ChooseTestingTime/7/choose-time`)[0].body)
            .toEqual({ date: '2026-11-24', pairNumber: 3 });
        expect(screen.getByText('3-я пара (12:40–14:10)')).toBeInTheDocument();
        expect(screen.getByRole('status')).toHaveTextContent('Дата и время тестирования сохранены.');
        expect(api.unexpected).toEqual([]);
    });
});
