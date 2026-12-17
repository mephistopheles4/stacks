/**
 * The Worker's bindings, declared by hand so the package takes no dependency on
 * `@cloudflare/workers-types` (ADR-0127). Only the methods the Worker calls are
 * named.
 */
export interface AiBinding {
  run(model: string, input: unknown, options?: unknown): Promise<unknown>;
}

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface DurableObjectStubLike {
  fetch(input: string, init?: RequestInit): Promise<Response>;
}

export interface DurableObjectNamespaceLike {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStubLike;
}

/** A service binding to another Worker: only `fetch` is called. */
export interface WorkerBindingLike {
  fetch(input: string, init?: RequestInit): Promise<Response>;
}

export interface Env {
  readonly AI: AiBinding;
  /**
   * The site Worker, reached by a service binding. The library is read through it
   * because a global `fetch()` to a host on the Worker's own zone skips Worker routes
   * and goes to the DNS origin, which is a `100::` placeholder with nothing behind it.
   */
  readonly SITE: WorkerBindingLike;
  readonly RATE: RateLimiter;
  /** The per-visitor daily counter, one object per HMAC key. */
  readonly VISITORS: DurableObjectNamespaceLike;
  /** The daily test's pass or fail, one object. */
  readonly HEALTH: DurableObjectNamespaceLike;
  readonly SITE_ORIGIN: string;
  readonly ASK_GATEWAY_ID: string;
  /** AI runs only when this is exactly `"true"`. */
  readonly ASK_AI_ENABLED?: string;
  /** Worker secrets. A missing one refuses every question. */
  readonly TURNSTILE_SECRET?: string;
  readonly VISITOR_KEY?: string;
}
