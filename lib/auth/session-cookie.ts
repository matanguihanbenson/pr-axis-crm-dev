/**
 * A Supabase auth cookie is the only sign that a request may carry a session.
 * A request without one must not spend an auth call or a database call, because
 * a signed-out call is refused and the refusal lands in the database log.
 */
export function hasSessionCookie(cookies: readonly { name: string }[]): boolean {
  return cookies.some(({ name }) => name.startsWith("sb-") && name.includes("-auth-token"));
}
