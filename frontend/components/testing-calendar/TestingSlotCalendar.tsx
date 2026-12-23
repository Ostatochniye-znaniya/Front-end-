"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
    busyReasons,
    dateKey,
    dateRestriction,
    firstAvailableDate,
    formatDay,
    formatPairTime,
    freePairs,
    type BusyIndex,
    type PairSlotLike,
    type SlotChoice,
} from "@/services/testingAvailability";
import styles from "./TestingSlotCalendar.module.css";

interface TestingSlotCalendarProps {
    /** Период 2-го этапа приказа: выбирать можно только внутри него. */
    periodStart: string;
    periodEnd: string;
    pairs: PairSlotLike[];
    /** Занятые пары (расписание преподавателей и другие проверки). */
    busy: BusyIndex;
    value: SlotChoice | null;
    onChange: (value: SlotChoice) => void;
    /** Рекомендация кафедры — подсвечивается, если отличается от выбранного. */
    recommended?: SlotChoice | null;
    disabled?: boolean;
    /** Для тестов: «сегодня» в формате YYYY-MM-DD. */
    today?: string;
}

const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const monthStart = (date: string) => new Date(`${date.slice(0, 7)}-01T12:00:00`);

/**
 * Календарь выбора даты и пары внутри периода тестирования. В дне виден счётчик свободных пар,
 * по клику — список пар дня: занятые недоступны, рядом причина (чья пара и чем занята).
 * Заменяет date-input и выпадающий список пар: с модульными дисциплинами занятость зависит от даты.
 */
export default function TestingSlotCalendar({
    periodStart,
    periodEnd,
    pairs,
    busy,
    value,
    onChange,
    recommended,
    disabled = false,
    today = dateKey(new Date()),
}: TestingSlotCalendarProps) {
    const [activeDate, setActiveDate] = useState<string | null>(
        () =>
            value?.date ??
            recommended?.date ??
            firstAvailableDate(busy, pairs, periodStart, periodEnd, today) ??
            (periodStart > today ? periodStart : today),
    );
    const [month, setMonth] = useState(() => {
        const initial = activeDate && activeDate >= periodStart && activeDate <= periodEnd ? activeDate : periodStart;
        return monthStart(initial);
    });

    const firstMonth = monthStart(periodStart);
    const lastMonth = monthStart(periodEnd);
    const offset = (month.getDay() + 6) % 7;
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const cells = Math.ceil((offset + daysInMonth) / 7) * 7;
    const monthTitle = new Intl.DateTimeFormat("ru", { month: "long", year: "numeric" }).format(month);

    const moveMonth = (delta: number) => {
        const next = new Date(month);
        next.setMonth(next.getMonth() + delta);
        setMonth(next);
    };

    const activeRestriction = activeDate ? dateRestriction(activeDate, periodStart, periodEnd, today) : null;

    return (
        <div className={styles.calendar}>
            <div className={styles.navigation}>
                <button
                    type="button"
                    aria-label="Предыдущий месяц"
                    onClick={() => moveMonth(-1)}
                    disabled={month <= firstMonth}
                >
                    <ChevronLeft size={18} />
                </button>
                <strong aria-live="polite">{monthTitle}</strong>
                <button
                    type="button"
                    aria-label="Следующий месяц"
                    onClick={() => moveMonth(1)}
                    disabled={month >= lastMonth}
                >
                    <ChevronRight size={18} />
                </button>
            </div>

            <div className={styles.days} role="grid" aria-label="Дни периода тестирования">
                {WEEKDAYS.map(day => (
                    <span key={day} className={styles.weekday}>
                        {day}
                    </span>
                ))}
                {Array.from({ length: cells }, (_, index) => {
                    const day = index - offset + 1;
                    if (day < 1 || day > daysInMonth) return <span key={index} aria-hidden="true" />;
                    const date = new Date(month);
                    date.setDate(day);
                    const key = dateKey(date);
                    const restriction = dateRestriction(key, periodStart, periodEnd, today);
                    const free = restriction ? 0 : freePairs(busy, key, pairs).length;
                    const full = !restriction && free === 0;
                    const classes = [
                        styles.day,
                        restriction ? styles.unavailable : "",
                        full ? styles.full : "",
                        key === activeDate ? styles.active : "",
                        key === value?.date ? styles.selected : "",
                        key === recommended?.date ? styles.recommended : "",
                    ].join(" ");
                    const label = new Intl.DateTimeFormat("ru", { day: "numeric", month: "long" }).format(date);
                    return (
                        <button
                            key={index}
                            type="button"
                            className={classes}
                            disabled={Boolean(restriction) || disabled}
                            onClick={() => setActiveDate(key)}
                            aria-label={`${label}: ${restriction ?? (full ? "все пары заняты" : `свободно пар: ${free}`)}`}
                            aria-pressed={key === activeDate}
                            aria-current={key === today ? "date" : undefined}
                            title={restriction ?? (full ? "Все пары заняты" : `Свободно пар: ${free}`)}
                        >
                            <span>{day}</span>
                            {!restriction && <span className={styles.counter}>{full ? "—" : free}</span>}
                        </button>
                    );
                })}
            </div>

            <div className={styles.legend} aria-hidden="true">
                <span><i className={styles.legendSelected} /> выбрано</span>
                <span><i className={styles.legendRecommended} /> рекомендация кафедры</span>
                <span><i className={styles.legendFull} /> нет свободных пар</span>
            </div>

            {activeDate && !activeRestriction && (
                <div className={styles.pairs} aria-label={`Пары ${formatDay(activeDate)}`}>
                    <p className={styles.pairsTitle}>{formatDay(activeDate)}</p>
                    {pairs.map(pair => {
                        const reasons = busyReasons(busy, activeDate, pair.pairNumber);
                        const selected = value?.date === activeDate && value.pairNumber === pair.pairNumber;
                        const isRecommended =
                            recommended?.date === activeDate && recommended.pairNumber === pair.pairNumber;
                        return (
                            <button
                                key={pair.pairNumber}
                                type="button"
                                className={[
                                    styles.pair,
                                    selected ? styles.pairSelected : "",
                                    reasons.length > 0 ? styles.pairBusy : "",
                                ].join(" ")}
                                disabled={disabled || (reasons.length > 0 && !selected)}
                                aria-pressed={selected}
                                onClick={() => onChange({ date: activeDate, pairNumber: pair.pairNumber })}
                            >
                                <span className={styles.pairName}>
                                    {pair.pairNumber}-я пара · {formatPairTime(pair)}
                                    {isRecommended && <span className={styles.pairTag}>рекомендация</span>}
                                </span>
                                {reasons.length > 0 ? (
                                    <span className={styles.pairReasons}>
                                        {reasons.map(reason => (
                                            <span key={reason}>{reason}</span>
                                        ))}
                                    </span>
                                ) : (
                                    <span className={styles.pairFree}>свободно</span>
                                )}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
