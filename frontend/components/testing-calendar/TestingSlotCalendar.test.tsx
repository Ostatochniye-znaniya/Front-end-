import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildBusyIndex } from '@/services/testingAvailability';
import TestingSlotCalendar from './TestingSlotCalendar';

const PAIRS = [
    { pairNumber: 1, startsAt: '09:00:00', endsAt: '10:30:00' },
    { pairNumber: 2, startsAt: '10:40:00', endsAt: '12:10:00' },
    { pairNumber: 3, startsAt: '12:40:00', endsAt: '14:10:00' },
];

const busy = buildBusyIndex([
    {
        teacherId: 1,
        teacherName: 'Харченко Елена Алексеевна',
        scheduleLoaded: true,
        scheduleError: null,
        busy: [
            { date: '2026-11-24', pairNumber: 2, reasons: ['10:40–12:10 Основы программирования (261-362)'] },
            { date: '2026-11-25', pairNumber: 1, reasons: ['Лекция'] },
            { date: '2026-11-25', pairNumber: 2, reasons: ['Лекция'] },
            { date: '2026-11-25', pairNumber: 3, reasons: ['Лекция'] },
        ],
    },
]);

function setup(props: Partial<React.ComponentProps<typeof TestingSlotCalendar>> = {}) {
    const onChange = vi.fn();
    render(
        <TestingSlotCalendar
            periodStart="2026-11-23"
            periodEnd="2026-12-12"
            pairs={PAIRS}
            busy={busy}
            value={null}
            onChange={onChange}
            today="2026-11-20"
            {...props}
        />,
    );
    return { onChange, user: userEvent.setup() };
}

const day = (name: RegExp) => screen.getByRole('button', { name });

describe('TestingSlotCalendar', () => {
    it('показывает только дни периода, свободные пары и занятые дни', () => {
        setup();

        expect(screen.getByText(/ноябрь 2026/i)).toBeInTheDocument();
        expect(day(/^22 ноября: Вне периода/)).toBeDisabled();
        expect(day(/^29 ноября: Воскресенье/)).toBeDisabled();
        expect(day(/^24 ноября: свободно пар: 2/)).toBeEnabled();
        expect(day(/^25 ноября: все пары заняты/)).toBeEnabled();
        expect(day(/^23 ноября: свободно пар: 3/)).toBeEnabled();
    });

    it('закрывает занятые пары дня и показывает, кем они заняты', async () => {
        const { onChange, user } = setup();

        await user.click(day(/^24 ноября/));
        const pairs = screen.getByLabelText('Пары 24.11.2026');
        const busyPair = within(pairs).getByRole('button', { name: /2-я пара/ });
        expect(busyPair).toBeDisabled();
        expect(busyPair).toHaveTextContent('Харченко Е. А.: 10:40–12:10 Основы программирования (261-362)');

        await user.click(within(pairs).getByRole('button', { name: /3-я пара · 12:40–14:10/ }));
        expect(onChange).toHaveBeenCalledWith({ date: '2026-11-24', pairNumber: 3 });
    });

    it('подсвечивает выбранное и рекомендацию кафедры', () => {
        setup({
            value: { date: '2026-11-26', pairNumber: 1 },
            recommended: { date: '2026-11-26', pairNumber: 2 },
        });

        const pairs = screen.getByLabelText('Пары 26.11.2026');
        expect(within(pairs).getByRole('button', { name: /1-я пара/ })).toHaveAttribute('aria-pressed', 'true');
        expect(within(pairs).getByRole('button', { name: /2-я пара/ })).toHaveTextContent('рекомендация');
    });

    it('листает месяцы только в пределах периода', async () => {
        const { user } = setup();

        expect(screen.getByRole('button', { name: 'Предыдущий месяц' })).toBeDisabled();
        await user.click(screen.getByRole('button', { name: 'Следующий месяц' }));
        expect(screen.getByText(/декабрь 2026/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Следующий месяц' })).toBeDisabled();
        expect(day(/^12 декабря: свободно/)).toBeEnabled();
        expect(day(/^14 декабря: Вне периода/)).toBeDisabled();
    });

    it('не предлагает прошедшие дни', () => {
        setup({ today: '2026-11-26' });

        expect(day(/^25 ноября: День уже прошёл/)).toBeDisabled();
        expect(day(/^26 ноября: свободно/)).toBeEnabled();
    });
});
