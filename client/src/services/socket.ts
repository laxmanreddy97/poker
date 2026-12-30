import { io, type Socket } from 'socket.io-client';

const STORAGE_KEY_NICKNAME = 'pokerlab_nickname';
const STORAGE_KEY_SESSIONS = 'pokerlab_sessions';

/**
 * Resolves the backend server URL:
 * - Uses VITE_SERVER_URL in production (e.g. https://poker-lab-server.onrender.com)
 * - Falls back to http://<current-host>:3001 strictly during local Vite dev
 */
export function resolveServerUrl(): string {
  const envUrl = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  if (import.meta.env.DEV) {
    const host = window.location.hostname || 'localhost';
    return `http://${host}:3001`;
  }
  return window.location.origin;
}

export const SERVER_URL = resolveServerUrl();

export function createPokerSocket(): Socket {
  return io(SERVER_URL, {
    autoConnect: true,
    transports: ['websocket', 'polling'],
    secure: SERVER_URL.startsWith('https://'),
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 6000,
    timeout: 15000,
    withCredentials: true,
  });
}

export function saveNickname(nickname: string): void {
  try {
    localStorage.setItem(STORAGE_KEY_NICKNAME, nickname);
  } catch {
    // Ignore storage errors
  }
}

export function loadNickname(): string {
  try {
    return localStorage.getItem(STORAGE_KEY_NICKNAME) ?? '';
  } catch {
    return '';
  }
}

export function saveSessionToken(roomCode: string, token: string): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SESSIONS);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[roomCode.toUpperCase()] = token;
    localStorage.setItem(STORAGE_KEY_SESSIONS, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export function loadSessionToken(roomCode: string): string | undefined {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SESSIONS);
    if (!raw) return undefined;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[roomCode.toUpperCase()];
  } catch {
    return undefined;
  }
}

export function clearSessionToken(roomCode: string): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SESSIONS);
    if (!raw) return;
    const map = JSON.parse(raw) as Record<string, string>;
    delete map[roomCode.toUpperCase()];
    localStorage.setItem(STORAGE_KEY_SESSIONS, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export function buildInviteLink(roomCode: string): string {
  const base = window.location.href.split('#')[0];
  return `${base}#/lobby?room=${encodeURIComponent(roomCode.toUpperCase())}`;
}
