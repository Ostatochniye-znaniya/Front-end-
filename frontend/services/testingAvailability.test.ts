import { describe, expect, it } from 'vitest';
import { json, mockApi } from '@/tests/api';
import {
    buildBusyIndex,
    busyReasons,
    dateRestriction,
    firstAvailableDate,
    freePairs,
    getDepartmentTestingAvailability,
    getTeacherTestingAvailability,
    shortName,
    type TeacherBusySchedule,
} from './testingAvailability';

const PAIRS = [
    { pairNumber: 1, startsAt: '09:00:00', endsAt: '10:30:00' },
    { pairNumber: 2, startsAt: '10:40:00', endsAt: '12:10:00' },
];

const teacher = (id: number, name: string | null, busy: TeacherBusySchedule['busy']): TeacherBusySchedule => ({
    teacherId: id,
    teacherName: name,
    scheduleLoaded: true,
    scheduleError: null,
    busy,
});

describe('testingAvailability', () => {
    it('сокращает ФИО до фамилии с инициалами', () => {
        expect(shortName('Харченко Елена Алексеевна', '?')).toBe('Харченко Е. А.');
        expect(shortName('  Иванов  ', '?')).toBe('Иванов');
        expect(shortName(null, 'Преподаватель #3')).toBe('Преподаватель #3');
    });

    it('объединяет занятость всех преподавателей и группы по дате и паре', () => {
        const index = buildBusyIndex(
            [
                teacher(1, 'Харченко Елена Алексеевна', [
                    { date: '2026-11-24', pairNumber: 2, reasons: ['10:40–12:10 Основы программирования'] },
                ]),
                teacher(2, 'Петров Пётр Петрович', [
                    { date: '2026-11-24', pairNumber: 2, reasons: ['Проверка: 221-321 — Базы данных'] },
                    { date: '2026-11-25', pairNumber: 1, reasons: [] },
                ]),
            ],
            [{ date: '2026-11-24', pairNumber: 1, reasons: ['Проверка: 221-321 — Сети'] }],
        );

        expect(busyReasons(index, '2026-11-24', 2)).toEqual([
            'Харченко Е. А.: 10:40–12:10 Основы программирования',
            'Петров П. П.: Проверка: 221-321 — Базы данных',
        ]);
        expect(busyReasons(index, '2026-11-24', 1)).toEqual(['Группа: Проверка: 221-321 — Сети']);
        expect(busyReasons(index, '2026-11-25', 1)).toEqual(['Петров П. П.: занято']);
        expect(freePairs(index, '2026-11-24', PAIRS)).toEqual([]);
        expect(freePairs(index, '2026-11-26', PAIRS)).toEqual([1, 2]);
    });

    it('не даёт выбрать дату вне периода, воскресенье и прошедший день', () => {
        const restriction = (date: string) => dateRestriction(date, '2026-11-23', '2026-12-12', '2026-11-25');
        expect(restriction('2026-11-22')).toBe('Вне периода тестирования');
        expect(restriction('2026-12-13')).toBe('Вне периода тестирования');
        expect(restriction('2026-11-29')).toBe('Воскресенье');
        expect(restriction('2026-11-24')).toBe('День уже прошёл');
        expect(restriction('2026-11-25')).toBeNull();
        expect(restriction('2026-12-12')).toBeNull();
    });

    it('находит первый день с свободной парой', () => {
        const index = buildBusyIndex([
            teacher(1, 'Иванов И', [
                { date: '2026-11-25', pairNumber: 1, reasons: ['a'] },
                { date: '2026-11-25', pairNumber: 2, reasons: ['b'] },
            ]),
        ]);
        expect(firstAvailableDate(index, PAIRS, '2026-11-23', '2026-12-12', '2026-11-25')).toBe('2026-11-26');
        expect(firstAvailableDate(index, PAIRS, '2026-11-25', '2026-11-25', '2026-11-20')).toBeNull();
    });

    it('запрашивает занятость выбранных преподавателей и назначенных на проверку', async () => {
        const api = mockApi();
        const body = { periodStart: '2026-11-23', periodEnd: '2026-12-12', orderNumber: '12-ОД', teachers: [], groupBusy: [] };
        api.on('GET /csh/api/Testing/7/availability', () => json(body));
        api.on('GET /csh/api/TeacherWorkflow/GetTestingAvailability/7/availability', () => json(body));

        await expect(getDepartmentTestingAvailability(7, [5, 3, 5])).resolves.toEqual(body);
        await expect(getTeacherTestingAvailability(7)).resolves.toEqual(body);

        const [hod] = api.calls('GET /csh/api/Testing/7/availability');
        expect(hod.query).toEqual({ teacherIds: '5' });
        expect(api.unexpected).toEqual([]);
    });

    it('показывает ошибку бэкенда', async () => {
        const api = mockApi();
        api.on('GET /csh/api/Testing/7/availability', () => json({ error: 'Нельзя управлять тестированием другой кафедры.' }, 403));

        await expect(getDepartmentTestingAvailability(7, [1])).rejects.toThrow('Нельзя управлять тестированием другой кафедры.');
    });
});
