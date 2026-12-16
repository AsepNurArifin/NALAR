export interface SseEvent {
  id?: string;
  event?: string;
  data: string;
  retry?: number;
}

/**
 * Parser SSE incremental. Menangani chunk yang terpotong di tengah baris,
 * CRLF, komentar, dan multi-line data.
 */
export function createSseParser(onEvent: (event: SseEvent) => void) {
  let buffer = "";
  let dataLines: string[] = [];
  let eventName: string | undefined;
  let retry: number | undefined;
  let lastId: string | undefined;
  let sawField = false;

  function resetEvent() {
    dataLines = [];
    eventName = undefined;
    retry = undefined;
    sawField = false;
  }

  function dispatch() {
    if (!sawField) {
      resetEvent();
      return;
    }
    if (dataLines.length > 0) {
      onEvent({
        id: lastId,
        event: eventName,
        data: dataLines.join("\n"),
        retry,
      });
    }
    resetEvent();
  }

  function processLine(rawLine: string) {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    if (line === "") {
      dispatch();
      return;
    }
    if (line.startsWith(":")) return;

    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);

    switch (field) {
      case "data":
        dataLines.push(value);
        sawField = true;
        break;
      case "event":
        eventName = value;
        sawField = true;
        break;
      case "id":
        lastId = value;
        sawField = true;
        break;
      case "retry": {
        const parsed = Number(value);
        if (Number.isFinite(parsed) && parsed >= 0) retry = parsed;
        sawField = true;
        break;
      }
      default:
        break;
    }
  }

  function push(chunk: string) {
    buffer += chunk;
    let newline = buffer.indexOf("\n");
    while (newline !== -1) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      processLine(line);
      newline = buffer.indexOf("\n");
    }
  }

  function flush() {
    if (buffer.length > 0) {
      const line = buffer;
      buffer = "";
      processLine(line);
    }
    dispatch();
  }

  return { push, flush };
}
