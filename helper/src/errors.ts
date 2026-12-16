/** Kesalahan yang pesannya aman ditampilkan langsung ke pengguna. */
export class NalarError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NalarError";
  }
}

/** Kesalahan HTTP yang dikirim sebagai JSON oleh server helper. */
export class HttpError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.statusCode = statusCode;
  }
}

export function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
