"use client";

import React, { useEffect, useMemo, useState } from "react";
import Modal from "@/components/modal/Modal";
import Button from "@/components/button/Button";
import CheckBox from "@/components/checkbox/CheckBox";
import TestingSlotCalendar from "@/components/testing-calendar/TestingSlotCalendar";
import {
    getAvailableTeachers,
    saveTeacherAssignments,
    type AvailableTeacher,
    type DepartmentTesting,
    type PairSlot,
} from "@/services/teacherAssignments";
import {
    buildBusyIndex,
    busyReasons,
    formatDay,
    getDepartmentTestingAvailability,
    shortName,
    type SlotChoice,
    type TestingAvailability,
} from "@/services/testingAvailability";

interface AssignTeachersModalProps {
    testing: DepartmentTesting;
    /** Сетка пар для рекомендуемого времени. */
    pairs: PairSlot[];
    onClose: () => void;
    /** Вызывается после успешного сохранения (страница обновляет список). */
    onSaved: () => void;
}

const sameIds = (a: number[], b: number[]) =>
    a.length === b.length && [...a].sort((x, y) => x - y).join() === [...b].sort((x, y) => x - y).join();

/**
 * Модалка «Назначение преподавателей»: преподаватели дисциплины и необязательная рекомендация даты и пары.
 * Период тестирования задаёт 2-й этап выданного приказа ЛПР на семестр — здесь он только показан.
 * Рекомендация выбирается в календаре, где закрыты пары, занятые у выбранных преподавателей по расписанию
 * личного кабинета (с учётом модульных дисциплин) и другими проверками. Окончательные дату и пару
 * выбирает преподаватель. Рендерится только пока открыта — состояние сбрасывается при каждом открытии.
 */
export default function AssignTeachersModal({ testing, pairs, onClose, onSaved }: AssignTeachersModalProps) {
    const initialIds = testing.teachers.map(t => t.teacherId);
    const initialRecommendation: SlotChoice | null =
        testing.recommendedDate && testing.recommendedPair
            ? { date: testing.recommendedDate, pairNumber: testing.recommendedPair }
            : null;
    const periodStart = testing.periodStart;
    const periodEnd = testing.periodEnd;
    const hasPeriod = Boolean(periodStart && periodEnd);

    const [available, setAvailable] = useState<AvailableTeacher[] | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [recommendation, setRecommendation] = useState<SlotChoice | null>(initialRecommendation);
    const [selectedIds, setSelectedIds] = useState<number[]>(initialIds);
    const [availability, setAvailability] = useState<TestingAvailability | null>(null);
    const [availabilityKey, setAvailabilityKey] = useState<string | null>(null);
    const [availabilityError, setAvailabilityError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        getAvailableTeachers(testing.testingId)
            .then(list => {
                if (!cancelled) setAvailable(list);
            })
            .catch((e: unknown) => {
                if (!cancelled) {
                    setLoadError(e instanceof Error ? e.message : "Не удалось загрузить преподавателей");
                }
            });
        return () => {
            cancelled = true;
        };
    }, [testing.testingId]);

    // Занятость пересчитывается при каждом изменении состава: свободное время должно быть свободно у всех
    const selectedKey = [...selectedIds].sort((a, b) => a - b).join(",");
    useEffect(() => {
        if (!hasPeriod) return;
        const controller = new AbortController();
        const timer = window.setTimeout(() => {
            getDepartmentTestingAvailability(
                testing.testingId,
                selectedKey ? selectedKey.split(",").map(Number) : [],
                controller.signal,
            )
                .then(result => {
                    setAvailability(result);
                    setAvailabilityKey(selectedKey);
                    setAvailabilityError(null);
                })
                .catch((e: unknown) => {
                    if (controller.signal.aborted) return;
                    setAvailabilityError(e instanceof Error ? e.message : "Не удалось загрузить расписание");
                    setAvailabilityKey(selectedKey);
                });
        }, 250);
        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [testing.testingId, selectedKey, hasPeriod]);

    const busy = useMemo(
        () => buildBusyIndex(availability?.teachers ?? [], availability?.groupBusy ?? []),
        [availability],
    );
    const availabilityLoading = hasPeriod && availabilityKey !== selectedKey;
    const unavailableSchedules = (availability?.teachers ?? []).filter(t => !t.scheduleLoaded);

    const recommendationChanged =
        recommendation?.date !== initialRecommendation?.date ||
        recommendation?.pairNumber !== initialRecommendation?.pairNumber;
    const changed = recommendationChanged || !sameIds(selectedIds, initialIds);
    const recommendationOutside =
        !!recommendation && hasPeriod && (recommendation.date < periodStart! || recommendation.date > periodEnd!);
    const recommendationBusyReasons =
        recommendation && !availabilityLoading ? busyReasons(busy, recommendation.date, recommendation.pairNumber) : [];
    const canSave =
        changed && hasPeriod && !recommendationOutside && recommendationBusyReasons.length === 0 &&
        !availabilityLoading && selectedIds.length > 0 && !saving;

    const toggle = (id: number) => {
        setSaveError(null);
        setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
    };

    const handleSave = async () => {
        setSaving(true);
        setSaveError(null);
        try {
            await saveTeacherAssignments(testing.testingId, selectedIds, recommendation);
            onSaved();
        } catch (e) {
            setSaveError(e instanceof Error ? e.message : "Не удалось сохранить");
            setSaving(false);
        }
    };

    const pairLabel = (choice: SlotChoice) => {
        const pair = pairs.find(p => p.pairNumber === choice.pairNumber);
        return `${formatDay(choice.date)}, ${choice.pairNumber}-я пара${
            pair ? ` (${pair.startsAt.slice(0, 5)}–${pair.endsAt.slice(0, 5)})` : ""
        }`;
    };

    return (
        <Modal
            open
            onClose={onClose}
            title={
                <>
                    Назначение преподавателей
                    <span className="modal-subtitle">
                        {testing.groupName} · {testing.disciplineName}
                    </span>
                </>
            }
            footer={
                <>
                    <button type="button" className="modal-cancel" onClick={onClose}>
                        Отмена
                    </button>
                    <Button
                        title={saving ? "Сохранение..." : "Сохранить"}
                        color="btn-blue"
                        disabled={!canSave}
                        onClick={handleSave}
                    />
                </>
            }
        >
            <p className="assign-section-title">Период тестирования</p>
            {hasPeriod ? (
                <p className="assign-hint">
                    {formatDay(periodStart!)} – {formatDay(periodEnd!)} — 2-й этап приказа
                    {availability?.orderNumber ? ` № ${availability.orderNumber}` : ""} на текущий семестр.
                    Дату и пару внутри периода выберет преподаватель.
                </p>
            ) : (
                <p className="modal-error">
                    ЛПР ещё не выдал приказ на текущий семестр: период тестирования не определён, назначение недоступно.
                </p>
            )}

            <p className="assign-section-title">Преподаватели</p>
            {loadError && <p className="modal-error">{loadError}</p>}
            {!loadError && !available && <p className="assign-hint">Загрузка...</p>}
            {available && available.length === 0 && (
                <p className="assign-hint">К дисциплине не привязан ни один преподаватель.</p>
            )}
            {available && available.length > 0 && (
                <div className="assign-teachers">
                    {available.map(t => (
                        <CheckBox
                            key={t.teacherId}
                            text={t.teacherName ?? `Преподаватель #${t.teacherId}`}
                            type="blue"
                            state={selectedIds.includes(t.teacherId)}
                            onChange={() => toggle(t.teacherId)}
                        />
                    ))}
                </div>
            )}
            {selectedIds.length === 0 && available && available.length > 0 && (
                <p className="assign-hint">Отметьте хотя бы одного преподавателя.</p>
            )}

            {hasPeriod && (
                <>
                    <p className="assign-section-title">Рекомендуемые дата и время</p>
                    <p className="assign-hint">
                        Необязательно. Доступны только пары, свободные у всех выбранных преподавателей по расписанию
                        и не занятые другими проверками. Преподаватель увидит рекомендацию, но сможет выбрать другое время.
                    </p>
                    {availabilityError && <p className="modal-error">{availabilityError}</p>}
                    {unavailableSchedules.map(t => (
                        <p key={t.teacherId} className="assign-warning">
                            Расписание {shortName(t.teacherName, `преподавателя #${t.teacherId}`)} не загружено
                            {t.scheduleError ? `: ${t.scheduleError.replace(/\.$/, "")}` : ""}. Его занятость в календаре не учтена.
                        </p>
                    ))}
                    {availabilityLoading && !availability && <p className="assign-hint">Загрузка расписания...</p>}
                    {availability && (
                        <div style={{ opacity: availabilityLoading ? 0.6 : 1 }} aria-busy={availabilityLoading}>
                            <TestingSlotCalendar
                                key={availability.periodStart ?? ""}
                                periodStart={periodStart!}
                                periodEnd={periodEnd!}
                                pairs={pairs}
                                busy={busy}
                                value={recommendation}
                                recommended={initialRecommendation}
                                onChange={choice => {
                                    setSaveError(null);
                                    setRecommendation(choice);
                                }}
                            />
                        </div>
                    )}
                    <div className="assign-period" style={{ marginTop: 8, alignItems: "center" }}>
                        <span className="assign-hint" style={{ margin: 0 }}>
                            {recommendation ? `Рекомендация: ${pairLabel(recommendation)}` : "Рекомендация не выбрана"}
                        </span>
                        {recommendation && (
                            <button
                                type="button"
                                className="modal-cancel"
                                onClick={() => {
                                    setSaveError(null);
                                    setRecommendation(null);
                                }}
                            >
                                Очистить
                            </button>
                        )}
                    </div>
                    {recommendationOutside && (
                        <p className="modal-error">
                            Рекомендация вне периода тестирования по приказу — выберите другую дату или очистите её.
                        </p>
                    )}
                    {recommendationBusyReasons.length > 0 && (
                        <p className="modal-error">
                            Рекомендуемое время занято: {recommendationBusyReasons.join("; ")}. Выберите другую пару.
                        </p>
                    )}
                </>
            )}

            {saveError && <p className="modal-error">{saveError}</p>}
        </Modal>
    );
}
