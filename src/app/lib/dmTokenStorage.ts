const TOKEN_PREFIX = "dm-token:";
const META_PREFIX = "dm-token-meta:";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

function hasStorage() {
  return typeof window !== "undefined" && !!window.sessionStorage;
}

function tokenKey(roomCode: string) {
  return `${TOKEN_PREFIX}${roomCode}`;
}

function metaKey(roomCode: string) {
  return `${META_PREFIX}${roomCode}`;
}

export function setDmToken(roomCode: string, token: string) {
  if (!hasStorage()) return;

  sessionStorage.setItem(tokenKey(roomCode), token);
  sessionStorage.setItem(
    metaKey(roomCode),
    JSON.stringify({ createdAt: Date.now() })
  );
}

export function getDmToken(roomCode: string) {
  if (!hasStorage()) return null;
  return sessionStorage.getItem(tokenKey(roomCode));
}

export function removeDmToken(roomCode: string) {
  if (!hasStorage()) return;
  sessionStorage.removeItem(tokenKey(roomCode));
  sessionStorage.removeItem(metaKey(roomCode));
}

export function cleanupStaleDmTokens() {
  if (!hasStorage()) return;

  const now = Date.now();
  const keysToDelete: string[] = [];

  for (let i = 0; i < sessionStorage.length; i++) {
    const key = sessionStorage.key(i);
    if (!key || !key.startsWith(TOKEN_PREFIX)) continue;

    const roomCode = key.slice(TOKEN_PREFIX.length);
    const token = sessionStorage.getItem(tokenKey(roomCode));
    const rawMeta = sessionStorage.getItem(metaKey(roomCode));

    if (!token) {
      keysToDelete.push(roomCode);
      continue;
    }

    if (!rawMeta) {
      keysToDelete.push(roomCode);
      continue;
    }

    try {
      const parsed = JSON.parse(rawMeta) as { createdAt?: number };
      if (!parsed.createdAt || now - parsed.createdAt > MAX_AGE_MS) {
        keysToDelete.push(roomCode);
      }
    } catch {
      keysToDelete.push(roomCode);
    }
  }

  for (const roomCode of keysToDelete) {
    removeDmToken(roomCode);
  }
}
