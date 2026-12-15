/** Client-safe reading of the sign-in APIs' responses. A Cloudflare error/challenge page, a proxy
 * redirect to HTML, or an empty body must never reach `response.json()` and surface as
 * "Unexpected token '<'": anything that isn't a JSON object becomes a readable message instead. */
export type AuthApiResult = { message?: string; location?: string; retryAfter?: number };

export async function readAuthResponse(response: Response): Promise<AuthApiResult | null> {
  if (!/\bjson\b/i.test(response.headers.get("content-type") ?? "")) return null;
  const parsed: unknown = await response.json().catch(() => null);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as AuthApiResult : null;
}

/** The message to show for a failed (or unreadable) sign-in response. */
export function authFailureMessage(response: Response, result: AuthApiResult | null, fallback: string) {
  if (typeof result?.message === "string" && result.message) return result.message;
  if (response.status === 429) return "Too many attempts. Try again later.";
  return response.ok ? `${fallback} The server sent an unexpected response.` : `${fallback} (Error ${response.status})`;
}
