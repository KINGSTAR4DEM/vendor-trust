import "server-only";

import { createHash } from "node:crypto";

const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

export type VerifiedUser = { id: string; email: string };

export function backendEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const identifierHashSecret = process.env.IDENTIFIER_HASH_SECRET;
  if (!url || !anonKey || !serviceKey) {
    throw new Error("Supabase is not fully configured. Set the URL, anon key, and service role key.");
  }
  return { url: url.replace(/\/$/, ""), anonKey, serviceKey, identifierHashSecret };
}

export async function verifyUser(request: Request): Promise<VerifiedUser> {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) throw new Error("Sign in to continue.");
  const { url, anonKey } = backendEnv();
  const response = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Your session has expired. Sign in again.");
  const user = (await response.json()) as { id?: string; email?: string };
  if (!user.id || !user.email) throw new Error("Your session could not be verified. Sign in again.");
  return { id: user.id, email: user.email };
}

export async function adminRest(path: string, init: RequestInit = {}) {
  const { url, serviceKey } = backendEnv();
  const headers = new Headers(init.headers);
  headers.set("apikey", serviceKey);
  headers.set("Authorization", `Bearer ${serviceKey}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${url}/rest/v1/${path}`, { ...init, headers, cache: "no-store" });
  const body = await response.text();
  if (!response.ok) {
    let detail = body;
    try {
      const parsed = JSON.parse(body) as { message?: string; details?: string };
      detail = parsed.message ?? parsed.details ?? body;
    } catch {
      // Preserve the raw database response for actionable server-side errors.
    }
    throw new Error(`Supabase request failed (${response.status}): ${detail.slice(0, 240)}`);
  }
  return body ? JSON.parse(body) as unknown : null;
}

export async function enforceRateLimit(request: Request, scope: string, limit: number, windowSeconds: number, identity?: string) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").map((value) => value.trim()).filter(Boolean).at(-1);
  const remoteAddress = request.headers.get("x-real-ip") || forwarded || "unknown";
  const digest = createHash("sha256").update(`${scope}:${identity ?? remoteAddress}`).digest("hex");

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const allowed = await adminRest("rpc/consume_rate_limit", {
      method: "POST",
      body: JSON.stringify({ bucket_key: digest, max_requests: limit, window_seconds: windowSeconds }),
    });
    return allowed === true;
  }

  const now = Date.now();
  for (const [key, bucket] of memoryBuckets) {
    if (bucket.resetAt <= now) memoryBuckets.delete(key);
  }
  const bucket = memoryBuckets.get(digest);
  if (!bucket || bucket.resetAt <= now) {
    memoryBuckets.set(digest, { count: 1, resetAt: now + windowSeconds * 1000 });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

export function jsonError(error: unknown, status = 400) {
  const message = error instanceof Error ? error.message : "We couldn't complete that request. Please try again.";
  return Response.json({ error: message }, { status });
}
