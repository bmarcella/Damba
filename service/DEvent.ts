import type { DRequest, DResponse, DNext } from "./http";

/**
 * Single object passed to every Damba behavior, replacing (req, res, next).
 *
 * Defaults match Express types. Consumers that augment `Express.Request`
 * (via `declare global { namespace Express { interface Request { ... } } }`)
 * automatically get those fields on `e.in`.
 */
export interface DEvent<
  TReq = DRequest,
  TRes = DResponse,
  TNext = DNext,
> {
  in: TReq;
  out: TRes;
  go: TNext;
}

/**
 * Strictly-typed event alias. Identical to `DEvent` today (which already defaults
 * to Express types), but exists as the recommended import for new code: it signals
 * intent to use typed handlers and gives us a single name to tighten in future
 * phases without breaking back-compat on `DEvent`.
 *
 * @example
 * ```ts
 * import { DEventOf } from "@Damba/v2/service/DEvent";
 *
 * type ChatEvent = DEventOf;
 * type TypedChatEvent = DEventOf<MyAugmentedReq>;
 * ```
 */
export type DEventOf<
  TReq = DRequest,
  TRes = DResponse,
  TNext = DNext,
> = DEvent<TReq, TRes, TNext>;