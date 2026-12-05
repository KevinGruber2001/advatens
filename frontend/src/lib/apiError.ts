import { isAxiosError } from "axios"

/** What the API said went wrong, or the error's own text when it said nothing. */
export function apiErrorMessage(error: unknown): string {
  if (isAxiosError(error)) {
    const message = (error.response?.data as { message?: unknown } | undefined)?.message
    if (typeof message === "string" && message) return message
  }
  return error instanceof Error ? error.message : "Something went wrong."
}
