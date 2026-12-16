const CONNECTION_KEY = "nalar.connection.v1";
const SESSION_PASSWORD_KEY = "nalar.password.session.v1";
const UI_KEY = "nalar.ui.v1";
const DRAFTS_KEY = "nalar.drafts.v1";

export interface StoredConnection {
  helperUrl: string;
  opencodeUrl: string;
  remember: boolean;
  password?: string;
}

export interface StoredUi {
  mode: string;
  sidebarCollapsed?: boolean;
  lastSessionId?: string;
}

function readJson<T>(storage: Storage | null, key: string): T | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(storage: Storage | null, key: string, value: unknown) {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage penuh atau diblokir; aplikasi tetap jalan tanpa persistensi.
  }
}

export function local(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function session(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function loadConnection(): StoredConnection | null {
  const stored = readJson<StoredConnection>(local(), CONNECTION_KEY);
  if (!stored) return null;
  const password =
    stored.remember && stored.password
      ? stored.password
      : readJson<{ password?: string }>(session(), SESSION_PASSWORD_KEY)?.password;
  return { ...stored, password };
}

export function saveConnection(connection: StoredConnection) {
  const { password, ...rest } = connection;
  writeJson(local(), CONNECTION_KEY, rest);
  if (connection.remember && password) {
    writeJson(local(), CONNECTION_KEY, { ...rest, password });
    session()?.removeItem(SESSION_PASSWORD_KEY);
  } else if (password) {
    writeJson(session(), SESSION_PASSWORD_KEY, { password });
  } else {
    session()?.removeItem(SESSION_PASSWORD_KEY);
  }
}

export function clearConnection() {
  local()?.removeItem(CONNECTION_KEY);
  session()?.removeItem(SESSION_PASSWORD_KEY);
}

export function loadUi(): StoredUi {
  return readJson<StoredUi>(local(), UI_KEY) ?? { mode: "chat-umum" };
}

export function saveUi(ui: Partial<StoredUi>) {
  const current = loadUi();
  writeJson(local(), UI_KEY, { ...current, ...ui });
}

export function loadDrafts(): Record<string, string> {
  return readJson<Record<string, string>>(local(), DRAFTS_KEY) ?? {};
}

export function saveDraft(sessionID: string, text: string) {
  const drafts = loadDrafts();
  if (text.trim()) drafts[sessionID] = text;
  else delete drafts[sessionID];
  writeJson(local(), DRAFTS_KEY, drafts);
}

export function clearDrafts() {
  local()?.removeItem(DRAFTS_KEY);
}
