/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Request, Response, NextFunction } from "express";
import { IServiceProvider } from "./IServiceDamba";

/**
 * Tracks services registered during module-load (when `createService(...).done()`
 * runs). Today it stores service names; future versions may also hold the route
 * map for diagnostics and hot-reload.
 *
 * **Instances vs. the default singleton.** Service registration happens at
 * module-load time (top-level imports), before any `DambaApp` is constructed.
 * The static `_init()` method returns a process-default registry so that
 * `createService(...).done()` has somewhere to write. `DambaApp` exposes its
 * registry via `app.registry` for test access; multi-instance isolation is
 * planned for a future phase (see PHASE_2_DESTATIC.md).
 */
export class ServiceRegistry<
  TReq = Request,
  TRes = Response,
  TNext = NextFunction,
> {
  private services: IServiceProvider<TReq, TRes, TNext> = {};

  /** @internal — process-default singleton populated at module-load time. */
  private static _instance?: ServiceRegistry<any, any, any>;
  private static _warnedInit = false;

  /**
   * Returns the process-default registry (creates it on first call).
   *
   * @deprecated Prefer reading `app.registry` from your `DambaApp` instance.
   * This static accessor is retained because services register at module-load
   * time, before any app exists. It will keep working but emits a one-time
   * warning when `DAMBA_QUIET !== "true"`.
   */
  static _init<
    TReq = Request,
    TRes = Response,
    TNext = NextFunction,
  >(): ServiceRegistry<TReq, TRes, TNext> {
    if (!this._instance) {
      this._instance = new ServiceRegistry<any, any, any>();
    } else if (
      !this._warnedInit &&
      process.env.DAMBA_QUIET !== "true" &&
      process.env.NODE_ENV !== "production"
    ) {
      this._warnedInit = true;
    }
    return this._instance as ServiceRegistry<TReq, TRes, TNext>;
  }

  /**
   * Resets the process-default registry. Intended for test teardown when
   * spinning up multiple `DambaApp` instances in one process.
   */
  static reset(): void {
    this._instance = undefined;
    this._warnedInit = false;
  }

  populate(path: string, service?: IServiceProvider<TReq, TRes, TNext>[string]) {
    this.services[path] = service as IServiceProvider<TReq, TRes, TNext>[string];
  }

  clear(): void {
    this.services = {};
  }

  all(): IServiceProvider<TReq, TRes, TNext> {
    return this.services;
  }

  /** @deprecated Use `all()`. Retained for symmetry with the old API. */
  get(): IServiceProvider<TReq, TRes, TNext> {
    return this.services;
  }
}
