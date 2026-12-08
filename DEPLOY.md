# Деплой frontend

Деплой — сборка образа Next.js и **подмена только образа контейнера `nextjs`**.
Конфигурация на сервере (`docker-compose.yml`, `nginx.conf.template`, `.env`)
считается серверной и деплоем **не перезаписывается**: `deploy.sh` генерирует
override-файл с тегом нового образа и делает `compose up --no-build --wait`.

```
GitHub Actions
  └─ deploy.tar.gz (deploy.sh + frontend/) ──scp──▶ /tmp/deploy.tar.gz
                              │
                              ▼
                    deploy.sh deploy
                      1. распаковка в .deploy/staging.*        (сайт не тронут)
                      2. docker build ──▶ knowledgeapp-frontend:<sha>
                      3. .deploy/image-override.yml (только image:)
                      4. compose -f docker-compose.yml -f override up --no-build --wait
                         ├─ пересоздаётся только nextjs
                         └─ nginx и его конфиг не трогаются
                      5. verify: running + healthy
                         ├─ ok      → state.env, prune старых образов
                         └─ ошибка  → откат на предыдущий образ
```

## Как устроен сервер

На dev-сервере (`oz.ddolgoff.ru`, каталог `/opt/Front-end-`) проект называется
`front-<INSTANCE>` и описан серверным `docker-compose.yml`:

* `nextjs` — сборка из `./frontend`, healthcheck `wget http://127.0.0.1:3000/csh`;
* `nginx` — образ `nginx:alpine`, конфиг из `nginx.conf.template` (envsubst:
  `${BACKEND_HOST}`, `${BACKEND_PORT}`, `${FRONTEND_HOST}`), порт `${HTTP_PORT}`;
* сети: `internal` (проект) и внешняя `backend` (`${BACKEND_NETWORK}`, общая с backend);
* `.env`: `INSTANCE`, `HTTP_PORT`, `BACKEND_HOST`, `BACKEND_PORT`, `BACKEND_NETWORK`.

Поэтому в пакет из CI едут только `deploy.sh` и `frontend/` — ничего из этого
не затирается. Репозиторные `docker-compose.dev.yml` и `nginx.conf` остаются для
локальной разработки (`make dev-up`).

## Что изменилось в алгоритме

| | Было | Стало |
| --- | --- | --- |
| Сборка | `npm ci` и `next build` в одном слое | отдельный слой `deps`, переиспользуется пока не изменился `package-lock.json` |
| Образ | копировался весь `node_modules` (~1.2 ГБ) | `output: standalone`, **269 МБ** (измерено) |
| Конфиги на сервере | пакет с compose/nginx перезаписывал каталог (`rm -rf` + распаковка) | серверные `compose`/`nginx`/`.env` не трогаются, подменяется только образ |
| `nginx` | пересоздавался на каждом деплое (`--force-recreate`) | живёт всё время деплоя, его конфиг не меняется |
| Простой | всё время сборки (сайт отдавал 502) | только замена контейнера `nextjs` (секунды) |
| Проверка готовности | `sleep 20` + `curl` без влияния на статус | `healthcheck` + `up --wait`, healthcheck исправлен (`basePath=/csh`) |
| Откат | не реализован (input `action: rollback` ни на что не влиял) | `./deploy.sh rollback` |
| Ошибка сборки | каталог уже очищен → сайт сломан | сайт не меняется, деплой падает |
| Диск сервера | образы копились | `image prune` + последние `KEEP_IMAGES` версий |

Попутно исправлено: healthcheck Next.js проверял `/`, хотя приложение живёт под
`basePath: /csh`; workflow не имел `concurrency` и мог одновременно обновлять
один каталог из dev и prod.

## Команды

```bash
./deploy.sh              # деплой (deploy)
./deploy.sh rollback     # откат на предыдущий образ
./deploy.sh status       # состояние стека, сети и образов
./deploy.sh --help       # справка
```

### Ручной деплой

```bash
cd /opt/Front-end-
./deploy.sh deploy
```

Из распакованного пакета:

```bash
DEPLOY_ROOT=/opt/Front-end- \
DEPLOY_SOURCE_DIR=/tmp/deploy-package \
APP_IMAGE=knowledgeapp-frontend:manual-1 \
  /tmp/deploy-package/deploy.sh deploy
```

### Откат

```bash
cd /opt/Front-end-
./deploy.sh rollback
```

Через Actions: **Actions → Deploy frontend → Run workflow → action: rollback**.

## Переменные окружения

| Переменная | По умолчанию | Назначение |
| --- | --- | --- |
| `DEPLOY_ROOT` | каталог скрипта | каталог проекта на сервере |
| `DEPLOY_SOURCE_DIR` | — | уже распакованные исходники |
| `DEPLOY_PACKAGE` | — | путь к `deploy.tar.gz` |
| `USE_SERVER_CONFIG` | `true` | не перезаписывать серверные compose/nginx/.env |
| `SERVER_COMPOSE_FILE` | `docker-compose.yml` | серверный compose-файл |
| `APP_IMAGE` | `knowledgeapp-frontend:<sha>` | тег образа |
| `APP_SERVICE` | `nextjs` | сервис, чей образ подменяется |
| `GIT_SHA` | `git rev-parse` | ревизия для метки образа |
| `HEALTH_TIMEOUT` | `180` | ожидание готовности, секунды |
| `KEEP_IMAGES` | `5` | сколько версий образа хранить |
| `BUILD_CONTEXT` | `frontend` | контекст сборки |
| `BUILD_DOCKERFILE` | `frontend/Dockerfile` | Dockerfile |
| `BUILD_PULL` | `false` | обновлять базовые образы при сборке |
| `REBUILD` | `false` | собирать даже если тег уже есть |

Состояние деплоя — в `.deploy/`:

```
.deploy/
├── state.env            # APP_IMAGE, GIT_SHA, DEPLOYED_AT, COMPOSE_FILE, PROJECT_NAME
├── image-override.yml   # services.nextjs.image = <APP_IMAGE>
├── previous/            # образ и конфиги предыдущего деплоя (для rollback)
├── deploy.lock          # защита от параллельных деплоев (flock)
└── staging.*/           # временные исходники
```

## Требования

* Docker 20.10+ (BuildKit), Docker Compose v2 (2.17+ для `--wait`; иначе скрипт
  ждёт healthcheck вручную).
* Серверный `docker-compose.yml` с сервисом `nextjs`, внешняя сеть backend.

## Диагностика

```bash
./deploy.sh status
docker logs -f front-dev-nextjs-1
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1/csh/         # через nginx
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/csh     # напрямую
```

Важно: nginx в серверном шаблоне проксирует `location /csh` без срезания
префикса (`proxy_pass http://${FRONTEND_HOST}:3000;`), поэтому с `basePath: /csh`
всё сходится. Если конфиг переключат на вариант со слэшем (`.../`), префикс
начнёт срезаться и страницы отдадут 404 — внешний health check в workflow
проверяет и `/`, и `/csh/`, чтобы не валить деплой из-за этого.

## Что осталось за рамками

* Сборка в CI с публикацией в registry (сейчас сборка идёт на сервере с кэшем).
* Полностью нулевой простой (blue-green: два `nextjs` за nginx).
* Prod-хост `oz.mospolytech.ru` сейчас недоступен с GitHub-раннеров
  (SSH: connection timed out), поэтому прод-деплой из Actions не проходит.
