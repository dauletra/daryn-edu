# EduCore — инструкции для Claude

## Стек

- **React 19** + **TypeScript** + **Vite 7**
- **Firebase** (Firestore + Authentication + Cloud Functions)
- **Tailwind CSS 4**
- **React Router v7**
- **KaTeX** — рендеринг математических формул

## Команды

```bash
npm run dev               # локальный сервер
npm run build             # TypeScript + Vite build
npm run lint              # ESLint
npm test                  # unit-тесты (vitest) + тесты правил Firestore в эмуляторе
npm run test:unit         # только unit-тесты: tests/unit/*.test.ts (логика src и functions/src)
npm run test:rules        # только правила: tests/firestore.rules.test.mjs (нужна Java). Не запускать против `npm run emulators` с функциями: очистка базы в тестах запускает `onUserDeleted`, и он удаляет засеянные аккаунты
npm run deploy            # build + firebase deploy (хостинг + functions + правила)
npm run deploy:hosting    # только хостинг
npm run deploy:functions  # только Cloud Functions
npm run deploy:rules      # только правила Firestore + индексы
```

CI (`.github/workflows/ci.yml`) на каждый push в main и PR: lint, сборка functions, unit-тесты, `npm run build` (включает `tsc -b` вместе с тестами) и тесты правил. Ничего не деплоит. Новая чистая логика (оценивание, отчёты, проверки ввода) — с unit-тестом; изменение правил — с тестом в `tests/firestore.rules.test.mjs`.

## Архитектура

### Роли пользователей
- **admin** — управление модераторами, классами, банками тестов, аналитика
- **moderator** — создание и редактирование тестов, управление вопросами, просмотр результатов
- **student** — прохождение назначенных тестов

### Структура маршрутов
- `/` → LoginPage
- `/admin/*` → AdminLayout (только role=admin)
- `/moderator/*` → ModeratorLayout (только role=moderator)
- `/student/*` → StudentLayout (только role=student)
- `/open-test/:id` → OpenTestPage (публичный, без авторизации)

### Ключевые сервисы
- `src/services/firebase.ts` — инициализация Firebase
- `src/services/db.ts` — все операции с Firestore
- `src/services/auth.ts` — аутентификация
- `src/services/claude.ts` — генерация вопросов через Anthropic API (Claude)

### Контексты
- `AuthContext` — текущий пользователь, роль
- `BankContext` — выбранный тест-банк (для модератора)
- `ToastContext` — уведомления (showSuccess / showError)
- `TestingContext` — блокировка навигации во время прохождения теста

### Shared-компоненты
- `src/pages/shared/` — страницы, используемые несколькими ролями:
  - `ClassesListPage` — принимает `basePath`
  - `ClassDetailPage` — принимает `backTo`, `backLabel`
  - `StudentsPage`
  - `TestViewPage` — принимает `backTo`, `backLabel`

### UI-компоненты (`src/components/`)
- `ui/` — примитивы: `Button`, `Input`, `Modal`, `Badge`, `LoadingSpinner`, `MathText`
- `layout/` — `AdminLayout`, `ModeratorLayout`, `StudentLayout`, `ProtectedRoute`, `BankHeader`
- `testing/` — инструменты ученика во время теста: `ToolDock` (панель с вкладками справа от вопроса, в портрете — снизу; ширина тянется), `Calculator` (логика — `src/utils/calculator.ts`), `PeriodicTable`, `SolubilityTable`, `ActivitySeries`, `TestTimer`. Во время теста `AppShell` в `focusMode` — без меню; структура дерева при этом не меняется, иначе страница теста перемонтируется
- `feedback/` — `ErrorBoundary` (для ошибок в провайдерах), `RouteErrorBoundary` (для `errorElement` React Router; ловит ChunkLoadError после деплоя и автоматически делает один `window.location.reload()`)

### Hosting (firebase.json)
Ассеты с хешами в имени (js/css/woff/png/...) кешируются на год (`Cache-Control: immutable`). `index.html` отдаётся с `no-cache` — гарантирует, что новые деплои подхватываются клиентами сразу.

## Язык интерфейса

Весь UI **только на казахском языке**. Технические комментарии в коде можно оставлять на русском.

Ключевые термины:
| Термин | Казахский |
|--------|-----------|
| Тест | Тест |
| Банк тестов | Тест банкі |
| Вопрос | Сұрақ |
| Ответ | Жауап |
| Класс | Сынып |
| Ученик | Оқушы |
| Предмет | Пән |
| Четверть | Тоқсан |
| Результат | Нәтиже |
| Опубликован | Жарияланған |
| Черновик | Жоба |
| Сохранить | Сақтау |
| Отмена | Болдырмау |
| Удалить | Жою |
| Добавить | Қосу |
| Редактировать | Өңдеу |
| Создать | Жасау |
| Выйти | Шығу |

## Типы данных (src/types/index.ts)

- `ClassLevel` — `7 | 8 | 9 | 10 | 11`
- `LANGUAGES` — массив `{ value, label }` для выбора языка теста
- `Test`, `Question`, `TestResult`, `TestBank`, `Class`, `UserProfile`

## Паттерны

### Загрузка данных
Используется хук `useFirestoreQuery(() => dbFn(), [deps])` — возвращает `{ data, loading, error, refetch }`.

### Toast-уведомления
```ts
const { showSuccess, showError } = useToast()
showSuccess('Сақталды')
showError(err instanceof Error ? err.message : 'Қате')
```

### Валидация форм
`src/utils/validation.ts` — `validateField(value, [required, minLength(6)])`.

### Форматирование названий тестов
`src/utils/testTitle.ts` — `generateTestTitle({ subject, classLevel, variantNumber })` и `formatTestTitle(test)`.

### Математические формулы
Компонент `<MathText text={...} />` — автоматически рендерит LaTeX через KaTeX.

## Прохождение теста: надёжность и политика опозданий

- **Попытка** = `results/${uid}_${testId}`. Создаётся только `startTest` через `create()` (два параллельных старта не перезатирают друг друга), завершается только через `finalizeAttempt` в `functions/src/tests/grading.ts` — в транзакции, поэтому двойной submit / submit + истечение / ночная финализация оценивают попытку один раз. Повторный `submitTest` по завершённой попытке возвращает сохранённый балл (идемпотентно).
- **Дедлайн** фиксируется при старте в `deadlineAt` (изменение `timeLimit` теста не сдвигает идущие попытки). Льгота — 30 с (`GRACE_PERIOD_MS` в `timing.ts` = `duration.value(30, 's')` в `firestore.rules`; менять только вместе).
- **Политика опозданий/офлайна:**
  - ответы, присланные с `submitTest` до `deadlineAt + 30 с`, засчитываются;
  - после — оцениваются только автосохранённые на сервере ответы; правила запрещают писать `answers` после `deadlineAt + 30 с`;
  - выборы, сделанные офлайн и не дошедшие до сервера до этого момента, **теряются**. Ученика предупреждает индикатор «Желі жоқ» и баннер в шапке теста; локальная копия (localStorage, ключ `test-answers:${resultId}:${startedAtMs}`, map questionId → индекс) отправляется при восстановлении сети;
  - брошенные попытки (`in_progress` после дедлайна) закрывает ночная функция `finalizeAbandoned` (03:00 Алматы) по автосохранённым ответам.
- **Ключ ответов после начала тестирования:** `startTest` ставит тесту `inUse: true` (только сервер). После этого правила разрешают менять у вопросов только `text`; варианты и `correctIndex` — только через `amendQuestion` (пересчитывает результаты), удалять отдельные вопросы нельзя — только «есептен шығару» (voided). Вопрос, которого нет при оценке, считается voided (не входит в total). Тестам, пройденным до появления `inUse`, флаг проставляет одноразовый `backfillTestsInUseOnce` при первом ночном запуске `finalizeAbandoned` (отметка о выполнении — `system/migrations`, клиентам недоступна).

## Безопасность: аккаунты, пароли, доступ

- **Аккаунты** создаются, удаляются и получают новый пароль только через Cloud Functions (`functions/src/users/accounts.ts`: `createStudents`, `createModerator`, `resetStudentPassword`, `deleteStudents`). Клиент не пишет `users` create/delete (правила запрещают). Auth-аккаунт без `users/{uid}` (самостоятельная регистрация по публичному apiKey) ничего не читает — `hasProfile()` в правилах.
- **Сессия ученика** живёт до закрытия вкладки/браузера (общие компьютеры): `applySessionPolicy` в `services/auth.ts` — ученик в `browserSessionPersistence`, персонал в `browserLocalPersistence`. Вход идёт в session и переводится в local, когда роль известна; ученик, вошедший раньше в localStorage, переносится при загрузке (`AuthContext`). Новая вкладка ученика требует входа — не открывать ему ссылки в новой вкладке.
- **Пароли учеников** — в `credentials/{uid}`, читает только админ. Модератор видит пароль один раз: при создании или через «Құпиясөзді жаңарту». Старое поле `users.plainPassword` переносит разовая миграция в ночном `finalizeAbandoned` (`system/migrations.plainPasswordsMoved`).
- **Результаты** ученик не читает вообще (выполненная попытка = ключ ответов): статус и балл — `getMyResults`, вопросы — `startTest`. Сбросить попытку может только автор теста или админ.
- **Открытая ссылка**: `/open-test/:token`, токен в `openTests/{token}` (видят только сотрудники), вопросы отдаёт `getOpenTest`. Поле `tests.shareToken` — устаревшее, правилами не используется.
- **Закрытый банк** (`testBanks.locked`): модератор не меняет его тесты и вопросы, админ — может.
- **Входные данные callable**: `functions/src/validation.ts` (`requestData`, `requireRole`, `docId`, `str`…). ID проверяются регуляркой — `t1/questions/q1` не должен превратиться в путь к чужому документу. `maxInstances: 10` для всех функций (`globalOptions.ts`, импортируется первым).
- **Лимит темы AI-генератора** вопросов: `appConfig/ai.topicMaxLength` (по умолчанию 500, границы 100–10 000 — `functions/src/ai/topicLimit.ts`). Меняет админ в «AI баптаулары» (`saveAiLimits`), форма модератора получает через `getAiLimits` и показывает счётчик, `generateQuestions` проверяет сам (кеш настроек — до 60 с).
- **AI-отчёт**: имена учеников заменяются на `[S1]`, `[S2]`… до отправки в Anthropic и возвращаются в готовый текст.
- **CSP** в `firebase.json`: без inline-скриптов и `eval`. Новый внешний домен (шрифты, аналитика) — добавить в политику, иначе браузер его заблокирует. Эмулятор хостинга `headers` не применяет — проверять в браузере со своим сервером или после деплоя.

## Оценки (src/utils/scoreUtils.ts)

Пороги оценок вынесены в `scoreUtils.ts`. Не дублировать их в компонентах — всегда использовать `getScoreVariant(score)`.

## Firebase Blaze: бесплатный лимит

Проект **должен укладываться в бесплатные квоты Blaze**. Стоимость считается за каждую операцию, дешёвых ресурсов не бывает.

**Дневные лимиты Firestore (бесплатно):**
- 50 000 reads, 20 000 writes, 20 000 deletes
- 1 GiB storage, 10 GiB egress в месяц

**Месячные лимиты Cloud Functions (бесплатно):**
- 2M invocations, 400 000 GB-секунд, 200 000 CPU-секунд

**Что считается за read:**
- каждый документ в `getDocs` / `getDoc`
- каждое срабатывание `onSnapshot` listener
- **каждый `get(...)` в Security Rules** — критично

### Правила при изменении кода

1. **Не добавлять `onSnapshot` для редко меняющихся данных** (классы, предметы, банки тестов). Использовать `getDocs` + `useFirestoreQuery`.
2. **Не загружать всю коллекцию для аналитики на клиенте.** Если нужна агрегация — делать в Cloud Function через `getCountFromServer` или хранить готовые агрегаты.
3. **При запросах с фильтрами добавлять `limit()`** где уместно (таблицы с пагинацией).
4. **Не предлагать триггеры (`onWrite`/`onDocumentWritten`) на часто-меняющиеся коллекции** без явной выгоды — каждый триггер = invocation.
5. **Не трогать Firestore Security Rules без эмулятора.** Синтаксис `request.auth.token.foo != null` для отсутствующих полей ведёт себя непредсказуемо. Предложения по оптимизации правил (например, через custom claims) требуют проверки в `firebase emulators:start` перед деплоем — иначе можно случайно запретить доступ ко всем данным в проде.
6. **Денормализация — норма** для Firestore. `TestResult` намеренно хранит `classLevel`, `subject`, `testBankId` — чтобы избежать JOIN'ов и лишних reads.
7. **Читать только нужное.** Ученики класса или теста — `getUsersByIds(ids, 'student')`, тесты по списку — `getTestsByIds`, тесты банка — `getTestsByBank` (оба через `services/db/byIds.ts`, по 30 id за запрос). `getUsers('student')` и `getTests()` — только там, где нужен весь список (страница учеников, все тесты у админа). Числа — агрегатными запросами (`services/db/stats.ts`: `getDashboardCounts`, `getBankTestCounts`), а не загрузкой коллекции. Тяжёлые библиотеки экспорта (`docx`, `exceljs`, `pdfmake`) — только через `await import()` в момент экспорта.

Перед предложением «оптимизаций», экономящих <1000 reads/день, оценить риск против выгоды — обычно не стоит.
