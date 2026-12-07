import FacultiesStatistics from '@/components/statistics/FacultiesStatistics';

export default function RodStatisticsPage() {
  return (
    <FacultiesStatistics
      title="Статистика кафедры"
      summaryLabel="Сводка по кафедре:"
      level="department"
    />
  );
}