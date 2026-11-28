import type { Ai, SendEmail } from "@cloudflare/workers-types";

export function readSecret(value: string | undefined | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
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
  JWT_SECRET: string;
  RESEND_API_KEY?: string;
  TURNSTILE_SECRET?: string;
  TURNSTILE_MODE?: string;
  TURNSTILE_SITE_KEY?: string;
};
