// fetch with a per-attempt timeout and retries (network errors, timeouts, 429, 5xx).
export async function fetchRetry(
  url: string,
  init: Omit<RequestInit, 'body'> & { body?: string | (() => string) },
  opts: { timeoutMs?: number; retries?: number } = {},
): Promise<Response> {
  const { timeoutMs = 30000, retries = 2 } = opts;
  let lastErr: any;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const body = typeof init.body === 'function' ? init.body() : init.body;
      const r = await fetch(url, { ...init, body, signal: ac.signal });
      if ((r.status === 429 || r.status >= 500) && attempt < retries) {
        lastErr = new Error(`HTTP ${r.status}`);
      } else {
        return r;
      }
    } catch (e: any) {
      lastErr = e?.name === 'AbortError' ? new Error(`Timed out after ${Math.round(timeoutMs / 1000)}s`) : e;
    } finally {
      clearTimeout(timer);
    }
    if (attempt < retries) await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
  throw new Error(`Connection problem: ${lastErr?.message || lastErr}. Check your connection and try again.`);
}
