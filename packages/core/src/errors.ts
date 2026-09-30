export type CoreErrorCode = "not_found" | "forbidden" | "invalid" | "conflict";

/** Expected failures from core. Anything else thrown is a bug. */
export class CoreError extends Error {
  constructor(
    readonly code: CoreErrorCode,
    message: string,
    /** Field-level messages for forms, keyed by input field name. */
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
    this.name = "CoreError";
  }
}

export const notFound = (what: string) => new CoreError("not_found", `${what} not found`);
export const forbidden = () => new CoreError("forbidden", "You can't change this");

export function isCoreError(error: unknown): error is CoreError {
  return error instanceof CoreError;
}
