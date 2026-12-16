import fs from "node:fs";
import pino from "pino";

import { helperLogPath, type NalarPaths } from "./paths.js";

export interface Logger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
  debug(message: string): void;
}

export interface LoggerOptions {
  console?: boolean;
  file?: boolean;
}

function stamp(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

/** Logger manusiawi untuk terminal, plus salinan JSON terstruktur di folder log. */
export function createLogger(paths: NalarPaths, options: LoggerOptions = {}): Logger {
  const toConsole = options.console !== false;
  const toFile = options.file !== false;

  let fileLogger: pino.Logger | null = null;
  if (toFile) {
    try {
      fs.mkdirSync(paths.logsDir, { recursive: true });
      const destination = pino.destination({ dest: helperLogPath(paths), sync: true, mkdir: true });
      fileLogger = pino({ level: "info", base: { service: "nalar-helper" } }, destination);
    } catch {
      fileLogger = null;
    }
  }

  const writeFile = (level: "info" | "warn" | "error" | "debug", message: string) => {
    if (!fileLogger) return;
    try {
      fileLogger[level]({ message });
    } catch {
      // jangan pernah gagalkan perintah hanya karena log
    }
  };

  return {
    info(message: string) {
      writeFile("info", message);
      if (toConsole) console.log(`${stamp()}  ${message}`);
    },
    warn(message: string) {
      writeFile("warn", message);
      if (toConsole) console.warn(`${stamp()}  ⚠ ${message}`);
    },
    error(message: string) {
      writeFile("error", message);
      if (toConsole) console.error(`${stamp()}  ✖ ${message}`);
    },
    debug(message: string) {
      writeFile("debug", message);
    },
  };
}

export const silentLogger: Logger = {
  info() {},
  warn() {},
  error() {},
  debug() {},
};
