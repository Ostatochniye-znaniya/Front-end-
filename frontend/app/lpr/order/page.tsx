"use client";

import Button from "@/components/button/Button";
import MiniAlert from "@/components/alert/MiniAlert";
import CreateOrderModal from "@/components/orders/CreateOrderModal";
import OrderDetailsModal from "@/components/orders/OrderDetailsModal";
import Search from "@/components/search/Search";
import Table, { type Column } from "@/components/table/Table";
import {
  createOrder, formatOrderDate, formatOrderSemester, getOrders,
  formatOrderStatus, type OrderEssentials,
} from "@/services/orders";
import { matchesOrderNumber } from "@/services/orderForm";
import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "./page.module.css";

const orderColumns: Column<OrderEssentials>[] = [
  { header: "Дата приказа", accessor: (order) => formatOrderDate(order.orderDate) },
  { header: "Название", accessor: (order) => order.number ? `№ ${order.number} · ${order.name}` : order.name },
  { header: "Семестр", accessor: (order) => formatOrderSemester(order.semester) },
  { header: "Начало тестирования", accessor: (order) => formatOrderDate(order.testingStartDate) },
  { header: "Окончание тестирования", accessor: (order) => formatOrderDate(order.testingEndDate) },
  { header: "Статус", accessor: (order) => (
    <span className={order.status === "issued" ? styles.approved : styles.pending}>{formatOrderStatus(order.status)}</span>
  ) },
];

export default function LprOrderPage() {
  const [searchValue, setSearchValue] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [orders, setOrders] = useState<OrderEssentials[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);
  const closeOrderDetails = useCallback(() => setSelectedId(null), []);
  const closeCreateModal = useCallback(() => setIsCreateOpen(false), []);

  useEffect(() => {
    const controller = new AbortController();
    void getOrders(controller.signal).then((result) => {
      if (!controller.signal.aborted) setOrders(result);
    }).catch((caught: unknown) => {
      if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Не удалось загрузить приказы");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [reloadVersion]);

  const refreshOrders = () => {
    setLoading(true);
    setError(null);
    setReloadVersion((version) => version + 1);
  };

  const handleCreated = (id: number) => {
    setIsCreateOpen(false);
    setSearchValue("");
    setNotice(null);
    setSelectedId(id);
    refreshOrders();
  };

  const filteredOrders = useMemo(() => {
    const query = searchValue.trim().toLocaleLowerCase("ru-RU");
    return orders.filter(order => matchesOrderNumber(order.number, query)
      || [order.name, formatOrderDate(order.orderDate), formatOrderSemester(order.semester), formatOrderStatus(order.status)]
        .some(value => value.toLocaleLowerCase("ru-RU").includes(query)));
  }, [orders, searchValue]);

  return (
    <div className="main-container">
      {selectedId && <OrderDetailsModal key={selectedId} id={selectedId} onClose={closeOrderDetails}
        onApproved={() => {
          setNotice("Приказ одобрен. План тестирований доступен в списке рекомендуемых групп.");
          refreshOrders();
        }} />}
      {isCreateOpen && <CreateOrderModal onClose={closeCreateModal} onSubmit={createOrder} onCreated={handleCreated} />}
      <div className={`p-block-header ${styles.header}`}>
        <h1 className="text-bold">Приказы</h1>
        <Button title={loading ? "Загрузка..." : "Обновить список"} color="btn-blue"
          disabled={loading} onClick={refreshOrders} />
        <Button
          title="Сформировать новый приказ"
          color="btn-blue"
          onClick={() => setIsCreateOpen(true)}
        />
      </div>

      {notice && <div className="p-block-with-padding" role="status">
        <MiniAlert type="success" text={notice} />
      </div>}
      {error && <div className="p-block-with-padding" role="alert">
        <MiniAlert type="error" text={error} />
      </div>}

      <div className="p-block-with-padding">
        <Search
          hint="Поиск по номеру, дате, семестру или статусу"
          label="Поиск по номеру, дате, семестру или статусу"
          value={searchValue}
          onChange={setSearchValue}
          size="large"
        />
      </div>

      {loading ? (
        <div className="p-block-with-padding text" role="status">Загрузка документов...</div>
      ) : error && orders.length === 0 ? null : filteredOrders.length === 0 ? (
        <div className="p-block-with-padding text">
          {searchValue.trim()
            ? "По вашему запросу ничего не найдено"
            : "Приказов пока нет"}
        </div>
      ) : (
        <div className="table-wrapper">
          <Table<OrderEssentials>
            columns={orderColumns}
            data={filteredOrders}
            onRowClick={(order) => setSelectedId(order.id)}
          />
        </div>
      )}
    </div>
  );
}
