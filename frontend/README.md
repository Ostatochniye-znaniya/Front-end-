This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Статистика отчётов

- `/lpr/statistics`: ЛПР видит факультеты всего университета; пользовательские `faculty_id` и `department_id` не становятся автоматическими фильтрами.
- `/dof/statistics`: декан начинает с кафедр своего `faculty_id`, без лишнего уровня факультетов.
- `/hod/statistics` и `/rod/statistics`: заведующий и ответственный за подразделение начинают с учебных программ своего `department_id`, затем раскрывают группы.

Полные названия ролей из БД и их коды проходят через общий `normalizeRoleSlug`. Код роли декана — `rod`, но его страницы находятся в `/dof`; `/rod/statistics` предназначен ответственному за подразделение (`department_responsible`). Обычный вход, MOCK-вход и возврат из внешней авторизации используют это распределение.

Привязки поступают из актуального `/auth/me` (или `/users/me`): перед загрузкой факультетной/кафедральной статистики профиль обновляется принудительно, чтобы старые cookies не теряли `department_id` и не сохраняли область предыдущей роли. Без необходимой привязки статистика не запрашивается; окончательное ограничение доступа выполняет API, а не UI.

Статистика отображается в прежней таблице со сводкой, двухуровневой шапкой, цветными статусами и кнопками раскрытия/сворачивания. Детализация добавляет строки в ту же таблицу: факультет → кафедра → учебная программа → группа. Используются `/csh/api/Statistics/GetFilters`, `/GetSummary?semesterId&facultyId&departmentId` и `/GetDepartmentDetails?semesterId&departmentId`. На кафедрах находятся `studyPrograms`, на программах — `groups`; дисциплины не являются единицей статистики.

Столбцы: подразделение/программа/группа, число групп, план и факт отчётов, электронные и бумажные отчёты, недосданные отчёты. Используются серверные `groupCount`, `expectedReports`, `submittedReports`, `eReportDone`, `pReportDone`, `eReportRemarks`, `pReportRemarks`; замечания подписаны отдельно, статусы группы — `done`, `remarks`, `pending`. Недосданные отчёты отображаются отрицательным числом `-(expectedReports - submittedReports)`; ноль при отсутствии групп нейтрален, а не означает успешную сдачу. Каждая группа имеет два плановых отчёта, независимо от числа тестирований и `requiresPaperReports`. Старые показатели дисциплин, курсов, профилей и преподавателей отсутствуют в текущем API и не подменяются выдуманными значениями. Смена семестра сбрасывает раскрытие; загрузка, ошибка и отсутствие данных отображаются отдельно.

Для интеграционной проверки: `npm run build`, затем `npm run dev` и проверка указанных маршрутов под соответствующими ролями, включая отсутствие привязки, пустой семестр, несколько тестирований на группу и группы без тестирований. Требуется доступный backend через настроенный `/csh/api` proxy.
