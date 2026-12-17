/**
 * Where to send the user after login: only paths on this site ("/pay/KNK1…"),
 * never another origin ("//evil.example", "/\evil.example", "https://…").
 */
export function safeInternalPath(next: unknown): string | null {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  if (/[\u0000-\u001f]/.test(next)) return null;
  return next;
}

/**
 * The merchant's success/cancel URL. The backend already validated it; this
 * is a second check before sending a browser there (no javascript: or data: URLs).
 */
export function safeExternalUrl(url: unknown): string | null {
  if (typeof url !== "string") return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}
