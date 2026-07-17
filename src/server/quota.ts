import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { Redis } from "@upstash/redis";
import type { NextRequest } from "next/server";

const DAY_SECONDS = 24 * 60 * 60;
const BROWSER_COOKIE = "samepage-browser";

interface WorkflowPayload {
  id: string;
  expiresAt: number;
}

export interface QuotaDecision {
  allowed: boolean;
  workflowToken: string | null;
  setCookie: string | null;
  reason: string | null;
  reservationKey?: string | null;
}

export interface LiveLimitDecision {
  allowed: boolean;
  reason: string | null;
  setCookie: string | null;
}

function secret() {
  const configured = process.env.RATE_LIMIT_HMAC_SECRET;
  if (configured) return configured;
  if (process.env.NODE_ENV !== "production") return "samepage-local-development-only";
  return null;
}

function redisClient() {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return null;
  return new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
  });
}

function requestIp(request: NextRequest) {
  return (
    request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "local"
  );
}

function browserIdentity(request: NextRequest) {
  const existing = request.cookies.get(BROWSER_COOKIE)?.value;
  if (existing && /^[a-zA-Z0-9-]{12,80}$/.test(existing)) {
    return { id: existing, setCookie: null };
  }
  const id = randomUUID();
  return {
    id,
    setCookie: `${BROWSER_COOKIE}=${id}; Path=/; Max-Age=${DAY_SECONDS}; SameSite=Lax; HttpOnly; Secure`,
  };
}

function digestIdentity(value: string, signingSecret: string) {
  return createHmac("sha256", signingSecret).update(value).digest("hex").slice(0, 32);
}

function signWorkflow(payload: WorkflowPayload, signingSecret: string) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", signingSecret).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

export function verifyWorkflowToken(token: string | null) {
  const signingSecret = secret();
  if (!signingSecret || !token) return false;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return false;

  const expected = createHmac("sha256", signingSecret).update(encoded).digest();
  let supplied: Buffer;
  try {
    supplied = Buffer.from(signature, "base64url");
  } catch {
    return false;
  }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return false;

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as WorkflowPayload;
    return typeof payload.id === "string" && payload.expiresAt > Date.now();
  } catch {
    return false;
  }
}

export async function reserveCustomWorkflow(request: NextRequest): Promise<QuotaDecision> {
  if (process.env.CUSTOM_WORKFLOWS_ENABLED === "false") {
    return { allowed: false, workflowToken: null, setCookie: null, reason: "Custom workflows are paused." };
  }

  const signingSecret = secret();
  if (!signingSecret) {
    return {
      allowed: false,
      workflowToken: null,
      setCookie: null,
      reason: "Custom usage protection is not configured.",
    };
  }

  const browser = browserIdentity(request);
  const redis = redisClient();

  if (!redis) {
    if (process.env.NODE_ENV === "production") {
      return {
        allowed: false,
        workflowToken: null,
        setCookie: browser.setCookie,
        reason: "Custom workflows are temporarily unavailable. The sample worksheet still works.",
      };
    }
    return {
      allowed: true,
      workflowToken: signWorkflow({ id: randomUUID(), expiresAt: Date.now() + DAY_SECONDS * 1_000 }, signingSecret),
      setCookie: browser.setCookie,
      reason: null,
    };
  }

  const identity = digestIdentity(`${requestIp(request)}:${browser.id}`, signingSecret);
  const day = new Date().toISOString().slice(0, 10);
  const reservationKey = `samepage:custom:${day}:${identity}`;
  const result = await redis.set(reservationKey, "1", { nx: true, ex: DAY_SECONDS });

  if (result !== "OK") {
    return {
      allowed: false,
      workflowToken: null,
      setCookie: browser.setCookie,
      reason: "This browser has already used today’s custom worksheet. The sample remains available.",
    };
  }

  return {
    allowed: true,
    workflowToken: signWorkflow({ id: randomUUID(), expiresAt: Date.now() + DAY_SECONDS * 1_000 }, signingSecret),
    setCookie: browser.setCookie,
    reason: null,
    reservationKey,
  };
}

/** Releases only an uncommitted custom-workflow reservation after ingest fails. */
export async function rollbackCustomWorkflow(reservationKey: string | null) {
  if (!reservationKey) return;
  const redis = redisClient();
  if (!redis) return;
  try {
    await redis.del(reservationKey);
  } catch {
    // A failed rollback stays fail-closed; never expose Redis details to clients.
  }
}

function positiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/** Distributed burst and global ceilings for requests that can spend provider tokens. */
export async function reserveLiveProviderRequest(
  request: NextRequest,
): Promise<LiveLimitDecision> {
  if (process.env.LIVE_AI_ENABLED === "false") {
    return { allowed: false, reason: "Live AI generation is paused by the deployment owner.", setCookie: null };
  }
  const signingSecret = secret();
  if (!signingSecret) {
    return { allowed: false, reason: "Live usage protection is not configured.", setCookie: null };
  }
  const browser = browserIdentity(request);
  const redis = redisClient();
  if (!redis) {
    if (process.env.NODE_ENV !== "production") {
      return { allowed: true, reason: null, setCookie: browser.setCookie };
    }
    return {
      allowed: false,
      reason: "Live usage protection is temporarily unavailable.",
      setCookie: browser.setCookie,
    };
  }

  const burstSeconds = positiveInteger(process.env.LIVE_BURST_WINDOW_SECONDS, 60);
  const dailyLimit = positiveInteger(process.env.LIVE_GLOBAL_DAILY_LIMIT, 200);
  const identity = digestIdentity(`${requestIp(request)}:${browser.id}`, signingSecret);
  const burstWindow = Math.floor(Date.now() / (burstSeconds * 1_000));
  const day = new Date().toISOString().slice(0, 10);
  try {
    const burst = await redis.set(
      `samepage:live:burst:${burstWindow}:${identity}`,
      "1",
      { nx: true, ex: burstSeconds + 5 },
    );
    if (burst !== "OK") {
      return {
        allowed: false,
        reason: "Please wait a moment before starting another live generation.",
        setCookie: browser.setCookie,
      };
    }

    const globalKey = `samepage:live:global:${day}`;
    const total = await redis.incr(globalKey);
    if (total === 1) await redis.expire(globalKey, DAY_SECONDS);
    if (total > dailyLimit) {
      return {
        allowed: false,
        reason: "Today’s public live-generation ceiling has been reached.",
        setCookie: browser.setCookie,
      };
    }
    return { allowed: true, reason: null, setCookie: browser.setCookie };
  } catch {
    return {
      allowed: false,
      reason: "Live usage protection is temporarily unavailable.",
      setCookie: browser.setCookie,
    };
  }
}
