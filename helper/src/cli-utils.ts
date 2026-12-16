import spawn from "cross-spawn";

import {
  HELPER_PORT_RANGE,
  HELPER_SERVICE_ID,
} from "./constants.js";
import { basicAuthHeader, type EngineModel } from "./engine.js";

export interface FoundHelper {
  url: string;
  version: string;
}

export interface HelperStatusSnapshot {
  ok: boolean;
  service: string;
  version: string;
  opencode: { url: string; running: boolean; version: string | null };
  workspace: string;
  workspaceName: string;
  python: { available: boolean; version: string | null };
  model: EngineModel | null;
  limits: { maxUploadBytes: number; maxFilesPerMessage: number };
  allowedOrigins: string[];
  startedAt: string;
}

/** Memindai port helper yang lazim tanpa password (hanya /health). */
export async function findRunningHelper(): Promise<FoundHelper | null> {
  const results = await Promise.all(
    HELPER_PORT_RANGE.map(async (port): Promise<FoundHelper | null> => {
      const url = `http://127.0.0.1:${port}`;
      try {
        const response = await fetch(`${url}/health`, {
          signal: AbortSignal.timeout(900),
          cache: "no-store",
        });
        if (!response.ok) return null;
        const data = (await response.json()) as {
          ok?: boolean;
          service?: string;
          version?: string;
        };
        if (data.ok === true && data.service === HELPER_SERVICE_ID) {
          return { url, version: typeof data.version === "string" ? data.version : "unknown" };
        }
        return null;
      } catch {
        return null;
      }
    }),
  );
  return results.find((item): item is FoundHelper => item !== null) ?? null;
}

export async function fetchHelperStatus(
  baseUrl: string,
  password: string,
): Promise<HelperStatusSnapshot | null> {
  try {
    const response = await fetch(`${baseUrl}/status`, {
      headers: { Authorization: basicAuthHeader(password), Accept: "application/json" },
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (!response.ok) return null;
    return (await response.json()) as HelperStatusSnapshot;
  } catch {
    return null;
  }
}

export function openInBrowser(url: string): void {
  try {
    if (process.platform === "win32") {
      const child = spawn("cmd", ["/c", "start", "", url], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
      child.unref();
    } else if (process.platform === "darwin") {
      const child = spawn("open", [url], { detached: true, stdio: "ignore" });
      child.unref();
    } else {
      const child = spawn("xdg-open", [url], { detached: true, stdio: "ignore" });
      child.unref();
    }
  } catch {
    // Membuka browser bersifat opsional.
  }
}
