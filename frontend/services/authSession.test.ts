import { beforeEach, describe, expect, it } from 'vitest';
import { AUTH_STATE_KEY, createLoginState, parseAuthCallback } from './authSession';

const SESSION_ID = '0b8f6f2e-6f8a-4c5e-9d3b-2f1a7c9e4d10';
const base = 'https://example.test/csh/auth-redirect';

describe('authSession', () => {
  beforeEach(() => sessionStorage.clear());

  it('создаёт случайный state и запоминает его', () => {
    const first = createLoginState();
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(sessionStorage.getItem(AUTH_STATE_KEY)).toBe(first);
    expect(createLoginState()).not.toBe(first);
  });

  it('принимает auth_session_id с совпадающим state', () => {
    const state = createLoginState();
    const result = parseAuthCallback(`${base}?auth_session_id=${SESSION_ID}&state=${state}`);
    expect(result).toEqual({ ok: true, body: { auth_session_id: SESSION_ID } });
    expect(sessionStorage.getItem(AUTH_STATE_KEY)).toBeNull();
  });

  it('отклоняет auth_session_id с чужим state', () => {
    createLoginState();
    const result = parseAuthCallback(`${base}?auth_session_id=${SESSION_ID}&state=forged`);
    expect(result.ok).toBe(false);
  });

  it('отклоняет auth_session_id без state, если вход начинали у нас', () => {
    createLoginState();
    expect(parseAuthCallback(`${base}?auth_session_id=${SESSION_ID}`).ok).toBe(false);
  });

  it('принимает auth_session_id, если вход начат не из нашего приложения', () => {
    expect(parseAuthCallback(`${base}?auth_session_id=${SESSION_ID}`)).toEqual({
      ok: true,
      body: { auth_session_id: SESSION_ID },
    });
  });

  it('отклоняет некорректный auth_session_id', () => {
    expect(parseAuthCallback(`${base}?auth_session_id=not-a-uuid`).ok).toBe(false);
  });

  it('поддерживает старый вход с токенами в адресе', () => {
    const result = parseAuthCallback(`${base}?access=a%2Bb&refresh=r1&return_url=%2Fcsh`);
    expect(result).toEqual({ ok: true, body: { access: 'a+b', refresh: 'r1' } });
  });

  it('сообщает об ошибке без сессии и токенов', () => {
    expect(parseAuthCallback(`${base}?return_url=%2Fcsh`).ok).toBe(false);
  });
});
