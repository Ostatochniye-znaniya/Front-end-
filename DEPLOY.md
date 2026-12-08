# Деплой frontend

Деплой — сборка образа Next.js и **переключение только контейнера `nextjs`**.
nginx на это время продолжает отдавать сайт и пересоздаётся лишь тогда, когда
изменился `nginx.conf`.

```
GitHub Actions
  └─ deploy.tar.gz ──scp──▶ /tmp/deploy.tar.gz
                              │
                              ▼
                    deploy.sh deploy
                      1. распаковка в .deploy/staging.*   (сайт не тронут)
                      2. docker build ──▶ knowledgeapp-frontend:<sha>
                      3. publish compose + nginx.conf + .env
                      4. compose up --no-build --wait     (пересоздаётся только nextjs)
                      5. nginx.conf изменился? → пересоздать только nginx
                      6. verify: running + healthy
                         ├─ ok      → state.env, prune старых образов
                         └─ ошибка  → откат на предыдущий образ
```

## Что изменилось в алгоритме

| | Было | Стало |
| --- | --- | --- |
| Сборка | `npm ci` и `next build` в одном слое → каждый деплой качал зависимости | отдельный слой `deps`, переиспользуется пока не изменился `package-lock.json` |
| Образ | копировался весь `node_modules` (~500 МБ) | `output: standalone`, запуск `node server.js` — **269 МБ** (измерено) |
| Каталог проекта | `rm -rf $PROJECT_DIR/*` перед распаковкой | ничего не удаляется: образ уже содержит код |
| `nginx` | пересоздавался на каждом деплое (`--force-recreate`) | живёт всё время деплоя, пересоздаётся только при изменении конфига |
| Простой | всё время сборки, сайт отдавал 502 | только замена контейнера `nextjs` (~2–5 с) |
| Проверка готовности | `sleep 20` + `curl` без влияния на статус | `healthcheck` + `up --wait`, healthcheck исправлен (`basePath=/csh`) |
| Откат | не реализован (input `action: rollback` ни на что не влиял) | `./deploy.sh rollback` |
| Ошибка сборки | каталог уже очищен → упавший nginx | сайт не меняется, деплой падает |
| Диск сервера | образы копились | `image prune` + последние `KEEP_IMAGES` версий |

Отдельно исправлены ошибки, из-за которых деплой мог «зависать»:

* healthcheck Next.js проверял `/`, а приложение живёт под `basePath: '/csh'` —
  контейнер никогда не становился `healthy`, а `nginx` ждал его через
  `depends_on: condition: service_healthy`;
* в workflow dev и prod могли одновременно обновлять один и тот же каталог
  (не было `concurrency`), а project dir по умолчанию совпадал для обоих
  окружений.

## Команды

```bash
./deploy.sh              # деплой (deploy)
./deploy.sh rollback     # откат на предыдущий образ + конфиг
./deploy.sh status       # состояние стека, сети и образов
./deploy.sh --help       # справка
```

### Ручной деплой

```bash
cd /home/oz-admin/csh/frontend
./deploy.sh deploy
```

Из распакованного пакета:

```bash
DEPLOY_ROOT=/home/oz-admin/csh/frontend \
DEPLOY_SOURCE_DIR=/tmp/deploy-package \
APP_IMAGE=knowledgeapp-frontend:manual-1 \
  /tmp/deploy-package/deploy.sh deploy
```

### Откат

```bash
cd /home/oz-admin/csh/frontend
./deploy.sh rollback
```

Через Actions: **Actions → Deploy frontend → Run workflow → action: rollback**.
Возвращаются и образ, и `nginx.conf`/`docker-compose.dev.yml`/`.env`.

## Переменные окружения

| Переменная | По умолчанию | Назначение |
| --- | --- | --- |
| `DEPLOY_ROOT` | каталог скрипта | каталог проекта на сервере |
| `DEPLOY_SOURCE_DIR` | — | уже распакованные исходники |
| `DEPLOY_PACKAGE` | — | путь к `deploy.tar.gz` |
| `DEPLOY_COMPOSE_FILE` | `docker-compose.dev.yml` | compose-файл |
| `APP_IMAGE` | `knowledgeapp-frontend:<sha>` | тег образа |
| `GIT_SHA` | `git rev-parse` | ревизия для метки образа |
| `NETWORK_NAME` | `app-network` | внешняя docker-сеть (общая с backend) |
| `HEALTH_TIMEOUT` | `180` | ожидание готовности, секунды |
| `KEEP_IMAGES` | `5` | сколько версий образа хранить |
| `BUILD_CONTEXT` | `frontend` | контекст сборки |
| `BUILD_DOCKERFILE` | `frontend/Dockerfile` | Dockerfile |
| `BUILD_PULL` | `false` | обновлять базовые образы при сборке |
| `REBUILD` | `false` | собирать даже если тег уже есть |

Состояние деплоя — в `.deploy/` (`state.env`, `previous/`, `deploy.lock`,
`staging.*`).

## Требования

* Docker 20.10+ (BuildKit), Docker Compose v2 (2.17+ для `--wait`; иначе
  скрипт ждёт healthcheck вручную).
* Общая с backend внешняя сеть `app-network`: nginx проксирует
  `/csh/api/` на сервис `api`.

## Диагностика

```bash
./deploy.sh status
docker logs -f nextjs-app
docker logs -f nginx-proxy
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1/          # через nginx
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/csh  # напрямую в контейнер
```

Важно: nginx в этом проекте срезает префикс (`location /csh/` →
`proxy_pass http://nextjs:3000/`), а Next.js работает с `basePath: '/csh'`.
Поэтому внешний health check проверяет оба адреса — `/` и `/csh/` —
и достаточно, чтобы приложение ответило на любой из них.

## Что осталось за рамками

* Сборка в CI с публикацией в registry.
* Полностью нулевой простой (blue-green: два `nextjs` за nginx).
* `docker-compose.prod.yml` как отдельный файл: сейчас dev и prod используют
  один compose, отличаются только переменными окружения и каталогами.
