import type { Ai, SecretsStoreSecret, SendEmail } from "@cloudflare/workers-types";

export type SecretBinding = SecretsStoreSecret | string;

/**
 * Reads a secret from a Cloudflare Secrets Store binding (`SecretsStoreSecret`)
 * or a plain string (used in unit tests). Missing Secrets Store entries throw
 * from `.get()`, so callers treat errors as an unset secret (`null`).
 */
export async function readSecret(binding: SecretBinding | undefined | null): Promise<string | null> {
  if (!binding) return null;
  if (typeof binding === "string") {
    const trimmed = binding.trim();
    return trimmed || null;
  }
  if (typeof binding.get === "function") {
    try {
      const value = await binding.get();
      const trimmed = typeof value === "string" ? value.trim() : "";
      return trimmed || null;
    } catch {
      return null;
    }
  }
  return null;
}

export type ParseQueueMessage = {
  messageId: string;
};

export type Env = {
  AI: Ai;
  ASSETS: Fetcher;
  DB: D1Database;
  MAIL_BUCKET: R2Bucket;
  PARSE_QUEUE: Queue<ParseQueueMessage>;
  MAIL_EVENTS: DurableObjectNamespace;
  AUTH_RATE: DurableObjectNamespace;
  /** Outbound mail binding (`[[send_email]]` in wrangler.toml). Absent in bare local dev. */
  EMAIL?: SendEmail;
  JWT_SECRET: SecretBinding;
  RESEND_API_KEY?: SecretBinding;
  TURNSTILE_SECRET?: SecretBinding;
  TURNSTILE_MODE?: string;
  TURNSTILE_SITE_KEY?: string;
};
