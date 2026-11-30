"use client";

import React, { useEffect, useState } from 'react';
import Dropdown from '@/components/dropdown/Dropdown';
import Button from '@/components/button/Button';
import { getUserData } from '@/services/getUserData';
import type { UserMeResponse } from '@/api/types';
import { ChevronDown, ChevronRight } from 'lucide-react';
import {
  getStatisticsFilters, getStatisticsSummary, getDepartmentStatisticsDetails,
  type StatisticsSemesterOption, type StatisticsCounts, type FacultyStatistics,
  type DepartmentStatistics, type StudyProgramStatistics, type GroupStatistics,
  type ReportStatus,
} from '@/services/statistics';

interface FacultiesStatisticsProps {
  title: string;
  summaryLabel: string;
  level?: 'university' | 'faculty' | 'department';
}

type StatisticsNode = FacultyStatistics | DepartmentStatistics | StudyProgramStatistics | GroupStatistics;
const statusLabels: Record<ReportStatus, string> = {
  done: 'Сдан', remarks: 'Замечания', pending: 'Не сдан',
};
const countKeys: (keyof StatisticsCounts)[] = [
  'groupCount', 'expectedReports', 'submittedReports', 'eReportDone',
  'pReportDone', 'eReportRemarks', 'pReportRemarks',
];

function sumCounts(nodes: StatisticsCounts[]): StatisticsCounts {
  const result: StatisticsCounts = {
    groupCount: 0, expectedReports: 0, submittedReports: 0,
    eReportDone: 0, pReportDone: 0, eReportRemarks: 0, pReportRemarks: 0,
  };
  for (const node of nodes) for (const key of countKeys) result[key] += node[key];
  return result;
}

function Counts({ counts }: { counts: StatisticsCounts }) {
  const progress = counts.expectedReports > 0
    ? Math.round(counts.submittedReports / counts.expectedReports * 100) : 0;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', marginTop: '8px' }}>
      <span>Группы: {counts.groupCount}</span>
      <span>Отчёты (сдано / план): {counts.submittedReports} / {counts.expectedReports}</span>
      <span>Электронные: {counts.eReportDone} / {counts.groupCount}, замечания: {counts.eReportRemarks}, не сдано: {Math.max(0, counts.groupCount - counts.eReportDone - counts.eReportRemarks)}</span>
      <span>Бумажные: {counts.pReportDone} / {counts.groupCount}, замечания: {counts.pReportRemarks}, не сдано: {Math.max(0, counts.groupCount - counts.pReportDone - counts.pReportRemarks)}</span>
      <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        Прогресс: {progress}%
        <progress max={100} value={progress} aria-label="Прогресс сдачи отчётов" />
      </label>
      {counts.groupCount > 0 && counts.submittedReports === counts.expectedReports && <span>Все отчёты сданы</span>}
    </div>
  );
}

function childNodes(node: StatisticsNode): StatisticsNode[] | null {
  if ('departments' in node) return node.departments;
  if ('studyPrograms' in node) return node.studyPrograms;
  if ('groups' in node) return node.groups;
  return null;
}

function nodeKey(node: StatisticsNode): string {
  return `${'departments' in node ? 'faculty' : 'studyPrograms' in node ? 'department' : 'groups' in node ? 'program' : 'group'}-${node.id}`;
}

function StatisticsRow({ node, expanded, toggle }: {
  node: StatisticsNode;
  expanded: Record<string, boolean>;
  toggle: (key: string) => void;
}) {
  const children = childNodes(node);
  const key = nodeKey(node);
  const open = Boolean(expanded[key]);
  const label = 'groupNumber' in node ? `Группа ${node.groupNumber}`
    : 'code' in node && node.code ? `${node.code} — ${node.name}` : node.name;
  return (
    <li style={{ listStyle: 'none', border: '1px solid var(--secondary-border-c)', borderRadius: '8px', padding: '16px', marginTop: '12px' }}>
      {children ? (
        <button type="button" aria-expanded={open} onClick={() => toggle(key)}
          style={{ display: 'flex', gap: '8px', alignItems: 'center', background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit', fontWeight: 600, textAlign: 'left', color: 'inherit' }}>
          {open ? <ChevronDown size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}
          {label}
        </button>
      ) : <strong>{label}</strong>}
      <Counts counts={node} />
      {'eReportStatus' in node && (
        <p style={{ marginBottom: 0 }}>Электронный отчёт: {statusLabels[node.eReportStatus]}. Бумажный отчёт: {statusLabels[node.pReportStatus]}.</p>
      )}
      {children && open && (children.length > 0 ? (
        <ul style={{ paddingLeft: '16px', margin: 0 }}>
          {children.map(child => <StatisticsRow key={nodeKey(child)} node={child} expanded={expanded} toggle={toggle} />)}
        </ul>
      ) : <p role="status">{'departments' in node ? 'Кафедр нет.' : 'studyPrograms' in node ? 'Учебных программ нет.' : 'Групп нет.'}</p>)}
    </li>
  );
}

export default function FacultiesStatistics({ title, summaryLabel, level = 'university' }: FacultiesStatisticsProps) {
  const [userData, setUserData] = useState<UserMeResponse | null>(null);
  const [userLoading, setUserLoading] = useState(level !== 'university');
  const [userError, setUserError] = useState<string | null>(null);
  const scopeId = level === 'faculty' ? userData?.faculty_id : level === 'department' ? userData?.department_id : null;
  const scopeReady = level === 'university' || (typeof scopeId === 'number' && scopeId > 0);
  const [semesters, setSemesters] = useState<StatisticsSemesterOption[]>([]);
  const [selectedSemester, setSelectedSemester] = useState('');
  const [nodes, setNodes] = useState<StatisticsNode[]>([]);
  const [scopeName, setScopeName] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (level === 'university') return;
    let cancelled = false;
    setUserLoading(true);
    setUserError(null);
    setUserData(null);
    (async () => {
      try {
        // Role switching and older cookies may not contain the current scope IDs.
        const currentUser = await getUserData({ forceRefresh: true });
        if (!cancelled) setUserData(currentUser);
      } catch (err) {
        if (!cancelled) setUserError(err instanceof Error ? err.message : 'Не удалось загрузить данные пользователя');
      } finally {
        if (!cancelled) setUserLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [level]);

  useEffect(() => {
    if (!scopeReady) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSemesters([]);
    setSelectedSemester('');
    (async () => {
      try {
        const filters = await getStatisticsFilters();
        if (cancelled) return;
        setSemesters(filters.semesters);
        setSelectedSemester(filters.semesters[0] ? String(filters.semesters[0].id) : '');
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Не удалось загрузить семестры');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [scopeReady, scopeId, level]);

  useEffect(() => {
    if (!scopeReady || !selectedSemester) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNodes([]);
    setScopeName('');
    setExpanded({});
    (async () => {
      try {
        if (level === 'department') {
          const details = await getDepartmentStatisticsDetails({ semesterId: Number(selectedSemester), departmentId: scopeId });
          if (cancelled) return;
          setNodes(details.studyPrograms);
          setScopeName(details.departmentName);
        } else {
          // University requests deliberately have no implicit user faculty/department filter.
          const summary = await getStatisticsSummary({ semesterId: Number(selectedSemester), ...(level === 'faculty' ? { facultyId: scopeId } : {}) });
          if (cancelled) return;
          setNodes(level === 'faculty' ? summary.faculties.flatMap(faculty => faculty.departments) : summary.faculties);
          if (level === 'faculty') setScopeName(summary.faculties.map(faculty => faculty.name).join(', '));
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Не удалось загрузить статистику');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [selectedSemester, scopeReady, scopeId, level]);

  const toggle = (key: string) => setExpanded(previous => ({ ...previous, [key]: !previous[key] }));
  const expandAll = () => {
    const all: Record<string, boolean> = {};
    const visit = (items: StatisticsNode[]) => items.forEach(node => {
      const children = childNodes(node);
      if (children) { all[nodeKey(node)] = true; visit(children); }
    });
    visit(nodes);
    setExpanded(all);
  };

  return (
    <div className="main-container text">
      <h1 className="text-bold" style={{ fontSize: '24px' }}>{title}</h1>
      {!scopeReady ? <p role={userError ? 'alert' : 'status'}>{userLoading ? 'Загрузка данных пользователя…' : userError || `Не задана привязка пользователя ${level === 'faculty' ? 'к факультету' : 'к кафедре'}. Статистика недоступна.`}</p> : <>
        <Dropdown options={semesters.map(semester => ({ value: String(semester.id), label: semester.label }))}
          value={selectedSemester} onChange={setSelectedSemester} placeholder="Выберите семестр" />
        {scopeName && <h2>{scopeName}</h2>}
        {loading ? <p role="status">Загрузка статистики…</p> : error ? <p role="alert">{error}</p> : !selectedSemester ? <p role="status">Нет доступных семестров.</p> : <>
          <section style={{ marginTop: '24px', marginBottom: '24px' }} aria-label={summaryLabel}>
            <h2 style={{ fontSize: '18px' }}>{summaryLabel}</h2>
            <Counts counts={sumCounts(nodes)} />
            <p>На каждую группу предусмотрено два отчёта: электронный и бумажный.</p>
          </section>
          {nodes.length === 0 ? <p role="status">Нет данных за выбранный семестр.</p> : <>
            <div style={{ display: 'flex', gap: '16px' }}>
              <Button color="btn-blue" onClick={expandAll}>Развернуть всё</Button>
              <Button color="btn-blue" onClick={() => setExpanded({})}>Свернуть всё</Button>
            </div>
            <ul style={{ padding: 0 }}>{nodes.map(node => <StatisticsRow key={nodeKey(node)} node={node} expanded={expanded} toggle={toggle} />)}</ul>
          </>}
        </>}
      </>}
    </div>
  );
}
