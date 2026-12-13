"use client";

import Button from "@/components/button/Button";
import MiniAlert from "@/components/alert/MiniAlert";
import Modal from "@/components/modal/Modal";
import {
  formatOrderAcademicYear, formatOrderDate, formatOrderSemester, formatOrderStatus,
  getOrderDetails, getOrderDownloadName, getOrderFile, approveOrder, type OrderDetails,
} from "@/services/orders";
import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./OrderDetailsModal.module.css";

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd>{children ?? "—"}</dd></div>;
}

function fileSizeLabel(bytes: number): string {
  if (bytes < 1024) return bytes + " Б";
  const megabytes = bytes >= 1024 * 1024;
  return (bytes / (megabytes ? 1024 * 1024 : 1024)).toLocaleString("ru-RU", { maximumFractionDigits: 1 })
    + (megabytes ? " МБ" : " КБ");
}

export default function OrderDetailsModal({ id, onClose, onApproved }: {
  id: number;
  onClose: () => void;
  onApproved?: (order: OrderDetails) => void;
}) {
  const content = useRef<HTMLDivElement>(null);
  const [details, setDetails] = useState<OrderDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(true);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [detailsAttempt, setDetailsAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void getOrderDetails(id, controller.signal).then((result) => {
      if (!controller.signal.aborted) setDetails(result);
    }).catch((caught: unknown) => {
      if (!controller.signal.aborted) setDetailsError(caught instanceof Error ? caught.message : "Не удалось загрузить реквизиты");
    }).finally(() => {
      if (!controller.signal.aborted) setDetailsLoading(false);
    });
    return () => controller.abort();
  }, [id, detailsAttempt]);

  useEffect(() => {
    const containFocus = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || event.defaultPrevented) return;
      const modal = content.current?.closest(".modal");
      if (!modal) return;
      const controls = [...modal.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])')]
        .filter((element) => element.getClientRects().length > 0);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!first || !last) return;
      if (!modal.contains(document.activeElement)
        || (event.shiftKey && document.activeElement === first)
        || (!event.shiftKey && document.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", containFocus);
    return () => document.removeEventListener("keydown", containFocus);
  }, []);

  const download = async (order: OrderDetails) => {
    const file = await getOrderFile(order.id);
    const objectUrl = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = getOrderDownloadName(order.number ?? formatOrderDate(order.orderDate), file.type);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  };

  const approved = details?.status === "issued";
  const handleClose = () => { if (!busy) onClose(); };
  const handleAction = async () => {
    if (!details || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      if (approved) {
        await download(details);
      } else {
        const updated = await approveOrder(id);
        setDetails(updated);
        onApproved?.(updated);
      }
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : "Не удалось выполнить действие");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={handleClose} title={details?.number ? "Приказ № " + details.number : "Сводка приказа"}
      footer={
        <div className={styles.footerActions}>
          {actionError && <div role="alert"><MiniAlert type="error" text={actionError} /></div>}
          <button type="button" className="modal-cancel" disabled={busy} onClick={handleClose}>Закрыть</button>
          {details && <Button title={approved
            ? (busy ? "Загрузка..." : "Скачать приказ")
            : (busy ? "Одобрение..." : "Одобрить")}
            color={approved ? "btn-blue" : "btn-green"} disabled={busy} onClick={() => void handleAction()} />}
        </div>
      }>
      <div ref={content} className={styles.content} aria-busy={detailsLoading || busy}>
        {detailsLoading && <p role="status">Загрузка остальных реквизитов...</p>}
        {detailsError && <div role="alert">
          <MiniAlert type="error" text={detailsError} />
          <Button title="Повторить загрузку реквизитов" color="btn-blue" onClick={() => {
            setDetailsError(null); setDetailsLoading(true); setDetailsAttempt((attempt) => attempt + 1);
          }} />
        </div>}
        {details && <>
          <MiniAlert type={approved ? "success" : "info"} text={approved
            ? "Приказ одобрен. Скачайте PDF для подписания и регистрации в системе документооборота вуза."
            : "Проверьте данные. Одобрение запустит подбор групп на текущий семестр и откроет скачивание PDF."} />
          <section className={styles.section}>
            <h3>Реквизиты документа</h3>
            <dl className={styles.summary}>
              <InfoRow label="Название">{details.name}</InfoRow>
              <InfoRow label="Статус">{formatOrderStatus(details.status)}</InfoRow>
              <InfoRow label="Дата приказа">{formatOrderDate(details.orderDate)}</InfoRow>
              <InfoRow label="Учебный год">{formatOrderAcademicYear(details.semester)}</InfoRow>
              <InfoRow label="Семестр">{formatOrderSemester(details.semester)}</InfoRow>
              <InfoRow label="Общий период мероприятий">{formatOrderDate(details.testingStartDate)} — {formatOrderDate(details.testingEndDate)}</InfoRow>
            </dl>
          </section>
          <section className={styles.section}>
            <h3>Ответственные и сроки отчётов</h3>
            <dl className={styles.summary}>
              <InfoRow label="Начальник отдела контроля образовательного процесса">{details.educationControlDepartmentHead}</InfoRow>
              <InfoRow label="Начальник центра по учебно-методической работе">{details.educationalMethodicalCenterHead}</InfoRow>
              <InfoRow label="Сводный отчёт по проверке до">{formatOrderDate(details.inspectionSummaryDeadline)}</InfoRow>
              <InfoRow label="Сводный отчёт по анкетированию до">{formatOrderDate(details.surveySummaryDeadline)}</InfoRow>
              <InfoRow label="Сдавать бумажные отчёты">{details.requiresPaperReports ? "Да" : "Нет"}</InfoRow>
              {details.requiresPaperReports && <InfoRow label="Бумажные отчёты до">{formatOrderDate(details.paperReportDeadline)}</InfoRow>}
              <InfoRow label="Электронные отчёты до">{formatOrderDate(details.electronicReportDeadline)}</InfoRow>
            </dl>
          </section>
          <section className={styles.section}>
            <h3>Этапы и мероприятия</h3>
            <dl className={styles.summary}>
              <InfoRow label="1 этап — подготовка">{formatOrderDate(details.preparationStartDate)} — {formatOrderDate(details.preparationEndDate)}</InfoRow>
              <InfoRow label="2 этап — тестирование">{formatOrderDate(details.testingStageStartDate)} — {formatOrderDate(details.testingStageEndDate)}</InfoRow>
              <InfoRow label="3 этап — обработка результатов">{formatOrderDate(details.resultsProcessingStartDate)} — {formatOrderDate(details.inspectionSummaryDeadline)}</InfoRow>
              <InfoRow label="Обучающий онлайн-семинар">{formatOrderDate(details.onlineSeminarDate)}</InfoRow>
              <InfoRow label="Анкетирование">{formatOrderDate(details.surveyStartDate)} — {formatOrderDate(details.surveyEndDate)}</InfoRow>
            </dl>
          </section>
          <section className={styles.section}>
            <h3>Файл и создание</h3>
            <dl className={styles.summary}>
              <InfoRow label="ID документа">{details.id}</InfoRow>
              <InfoRow label="Размер PDF">{fileSizeLabel(details.fileSize)}</InfoRow>
              <InfoRow label="Создан">{new Date(details.createdAt).toLocaleString("ru-RU")}</InfoRow>
              <InfoRow label="Автор">{details.createdByName
                ?? (details.createdByUserId ? "Пользователь № " + details.createdByUserId : "Не указан")}</InfoRow>
            </dl>
          </section>
        </>}
      </div>
    </Modal>
  );
}
