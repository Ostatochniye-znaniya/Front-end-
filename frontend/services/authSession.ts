/**
 * Вход через провайдер авторизации (Admin API, dev-ветка).
 *
 * Новый поток: мы отправляем пользователя на {ADMIN}/auth?service_name=...&return_url=...&state=...,
 * после входа Admin API возвращает его на /csh/auth-redirect?auth_session_id=...&state=...,
 * а бэкенд меняет auth_session_id на токены (POST /auth/callback).
 * Старый поток с access/refresh в адресе пока поддерживается.
 */

export const AUTH_STATE_KEY = 'auth_login_state';

export type AuthCallbackBody =
  | { auth_session_id: string }
  | { access: string; refresh: string };

export type AuthCallbackParse =
  | { ok: true; body: AuthCallbackBody }
  | { ok: false; error: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const randomState = (): string => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};

/** Создаёт state для защиты от подмены входа и запоминает его до возврата из Admin API. */
export const createLoginState = (storage: Storage = sessionStorage): string => {
  const state = randomState();
  storage.setItem(AUTH_STATE_KEY, state);
  return state;
};

/**
 * Разбирает адрес возврата из Admin API и готовит тело запроса на /auth/callback.
 * Сохранённый state одноразовый: удаляется при любом исходе.
 */
export const parseAuthCallback = (url: string, storage: Storage = sessionStorage): AuthCallbackParse => {
  const params = new URL(url).searchParams;
  const expectedState = storage.getItem(AUTH_STATE_KEY);
  storage.removeItem(AUTH_STATE_KEY);

  const authSessionId = params.get('auth_session_id');
  if (authSessionId) {
    if (!UUID_RE.test(authSessionId)) {
      return { ok: false, error: 'Сервер авторизации вернул некорректную сессию входа.' };
    }
    if (expectedState && params.get('state') !== expectedState) {
      return { ok: false, error: 'Сессия входа не совпадает. Начните вход заново.' };
    }
    return { ok: true, body: { auth_session_id: authSessionId } };
  }

  const access = params.get('access');
  const refresh = params.get('refresh');
  if (access && refresh) {
    return { ok: true, body: { access, refresh } };
  }

  return { ok: false, error: 'Токены авторизации не получены. Перенаправление на страницу входа...' };
};
