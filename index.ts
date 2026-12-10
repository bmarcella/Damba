/* eslint-disable @typescript-eslint/no-explicit-any */

import expressFactory, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import corsMw from "cors";
import bodyParserMw from "body-parser";
import sessionMw from "express-session";
import type { Database, IAppConfig } from "./config/IAppConfig";
import { DambaIO, DambaIOApp } from "./io/DambaIO";
import { SocketRegistry } from "./io/RegistrySocket";
import { DambaRoute } from "./route/DambaRoute";
import DambaApiDocNested from "./route/DambaRouteDoc";
import { IModule, SocketEventHandlerChain } from "./service/IServiceDamba";
import { runWithQueueContext } from "./service/QueuesBull";
import { ServiceRegistry } from "./service/ServiceRegistry";
import { DambaRepository } from "./dao";
import {
  createErrorHandler,
  NotFoundError,
  DambaErrorHandlerOptions,
} from "./errors";
import createWelcomeHandler, { createApiDocUi, createExtrasDocUi } from "./ui";

export type { DRequest, DResponse, DNext } from "./service/http";
export type { DEvent, DEventOf } from "./service/DEvent";
export type {
  DExtras,
  ExtrasMap,
  IModule,
  IServiceProvider,
} from "./service/IServiceDamba";
export type {
  BehaviorOf,
  BehaviorsChainOf,
  DEventHandlerOf,
  DExtrasHandlerOf,
} from "./service/DambaService";
export type { DambaEnv } from "./config/env";
export { dambaEnv } from "./config/env";

export interface IDambaParams<DS = any> {
  modules: IModule<Request, Response, NextFunction>[];
  AppConfig: IAppConfig<DS>;
  port?: number;
  queue?: {
    tenant: string;
    correlation: string;
  };
  db?: { orm: any; dataSource: DS };
  googleAuth?: any;
  errorHandler?: DambaErrorHandlerOptions | false;
}

export class DambaApp<
  REQ = Request,
  RES = Response,
  NEXT = NextFunction,
  DS = any,
  IO = any,
> {
  public readonly app: any;
  public readonly server?: any;
  public readonly registry: ServiceRegistry<REQ, RES, NEXT>;
  public readonly sockets: SocketRegistry;
  public readonly repository?: DambaRepository<DS>;
  public readonly database?: Database<DS>;
  public readonly appConfig: IAppConfig<DS>;
  public dambaIo: DambaIOApp | undefined = undefined;
  private _shutdownPromise?: Promise<void>;

  constructor(params: IDambaParams<DS>, database?: Database<DS>) {
    this.assertValid(params);
    this.appConfig = params.AppConfig;
    this.database = database;
    this.registry = ServiceRegistry._init<REQ, RES, NEXT>();
    this.sockets = SocketRegistry.default();
    if (database?.dataSource) {
      this.repository = DambaRepository.init<DS>(database.dataSource);
    }
    const { route, extras, doc, events } = this.DambaServices(
      params.modules,
      params.AppConfig,
      params
    );
    this.app = expressFactory();
    this.registerMiddleware(params, extras, database);
    this.registerDocs(params.AppConfig, extras, doc);
    this.registerRoutes(params.AppConfig, route);
    this.registerErrorHandler(params);
    this.server = this.launch(params, events);
    this.registerProcessHandlers(params, database);
  }

  /**
   * Graceful shutdown: stop accepting new HTTP connections, disconnect sockets,
   * invoke the optional user shutdown hook, and close the DataSource.
   *
   * Idempotent — concurrent callers receive the same in-flight promise.
   * Times out after `opts.timeoutMs` (default 10s).
   */
  public shutdown(opts?: {
    signal?: string;
    timeoutMs?: number;
  }): Promise<void> {
    if (this._shutdownPromise) return this._shutdownPromise;

    const timeoutMs = opts?.timeoutMs ?? 10_000;
    const work = (async () => {
      const steps: Array<Promise<unknown>> = [];

      if (this.server && typeof this.server.close === "function") {
        steps.push(
          new Promise<void>((resolve) => {
            try {
              this.server.close(() => resolve());
            } catch {
              resolve();
            }
          })
        );
      }

      if (this.dambaIo) {
        steps.push(this.dambaIo.shutdown());
      }

      if (this.appConfig?.call?.shutdown) {
        steps.push(
          Promise.resolve(
            this.appConfig.call.shutdown({
              name: this.appConfig.appName,
              server: this.server,
              orm: this.database?.orm,
            })
          )
        );
      }

      if (this.database?.orm?.shutdown) {
        steps.push(Promise.resolve(this.database.orm.shutdown(opts?.signal)));
      }

      await Promise.all(steps.map((p) => p.catch(() => undefined)));
    })();

    const timer = new Promise<void>((_, reject) =>
      setTimeout(
        () =>
          reject(new Error(`DambaApp.shutdown timed out after ${timeoutMs}ms`)),
        timeoutMs
      )
    );

    this._shutdownPromise = Promise.race([work, timer]);
    return this._shutdownPromise;
  }

  DambaServices = (
    modules: IModule<any, any, any>[],
    AppConfig: IAppConfig<DS>,
    _params: IDambaParams<DS>
  ) => {
    ServiceRegistry._init();

    const root = expressFactory.Router();
    const express = expressFactory as any;

    const { route, extras, events } = DambaRoute<REQ, RES, NEXT, any>(
      { root, express },
      modules,
      AppConfig
    );
    const { doc } = DambaApiDocNested<REQ, RES, NEXT>(modules, AppConfig);
    return { route, extras, doc, events };
  };

  private assertValid(params: IDambaParams<DS>) {
    if (!params?.AppConfig) {
      throw new Error("Damba: AppConfig is required");
    }
  }

  private registerMiddleware(
    params: IDambaParams<DS>,
    extras: any,
    database?: Database<DS>
  ) {
    const { AppConfig, queue } = params;

    this.app.disable("x-powered-by");

    if (AppConfig.cors?.corsOptions) {
      // `CorsConfig` exposes the allowlist as `checkOrigin`; the `cors` package
      // reads it as `origin`.
      const { checkOrigin, ...rest } = AppConfig.cors.corsOptions as any;
      this.app.use(
        corsMw({ ...rest, ...(checkOrigin ? { origin: checkOrigin } : {}) })
      );
    }

    if (AppConfig.json) {
      this.app.use(bodyParserMw.json(AppConfig.json));
    }

    if (AppConfig.urlencoded) {
      this.app.use(bodyParserMw.urlencoded(AppConfig.urlencoded));
    }

    if (AppConfig.session) {
      this.app.use(sessionMw(AppConfig.session));
    }

    if (AppConfig.call?.helper) {
      if (database?.dataSource) {
        this.app.use(AppConfig.call.helper(extras, database.dataSource));
      } else {
        this.app.use(AppConfig.call.helper(extras));
      }
    }

    if (queue) {
      this.app.use((req: any, _res: any, next: any) => {
        const tenant = req.header(queue.tenant) ?? "default";
        const correlationId = req.header(queue.correlation) ?? undefined;
        try {
          return runWithQueueContext({ keyPrefix: tenant, correlationId }, () =>
            next()
          );
        } catch (err) {
          return next(err);
        }
      });
    }
  }

  private registerDocs(AppConfig: IAppConfig<DS>, extras: any, doc: any) {
    if (AppConfig.path?.docs?.extras && AppConfig.call?.extrasDoc && extras) {
      this.app.use(
        AppConfig.path.docs.extras,
        AppConfig.call.extrasDoc(extras)
      );
    }

    if (
      AppConfig.call?.extrasDocUi &&
      AppConfig.call.extrasDocUi?.call &&
      extras
    ) {
      this.app.use(
        AppConfig.call?.extrasDocUi.path ?? "/extras/docs",
        AppConfig.call.extrasDocUi?.call(AppConfig, extras)
      );
    }

    if (AppConfig.call?.apiDocUi && AppConfig.call.apiDocUi?.call && doc) {
      this.app.use(
        AppConfig.call?.apiDocUi.path ?? "/api/docs",
        AppConfig.call.apiDocUi?.call(AppConfig, doc)
      );
    }

    if (AppConfig.path?.docs?.api && AppConfig.call?.apiDoc && doc) {
      this.app.use(AppConfig.path.docs.api, AppConfig.call.apiDoc(doc));
    }
  }

  private registerRoutes(AppConfig: IAppConfig<DS>, route: any) {
    if (AppConfig.call?.welcome) {
      this.app.get("/", AppConfig.call.welcome(AppConfig));
    }

    if (AppConfig.path?.basic && route) {
      this.app.use(AppConfig.path.basic, route);
    }
  }

  private registerErrorHandler(params: IDambaParams<DS>) {
    // Skip if explicitly disabled
    if (params.errorHandler === false) return;

    // 404 catch-all for unmatched routes
    this.app.use((req: any, _res: any, next: any) => {
      next(
        new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`)
      );
    });

    const options: DambaErrorHandlerOptions = params.errorHandler ?? {};
    this.app.use(createErrorHandler(options));
  }

  private launch(
    params: IDambaParams<DS>,
    events: SocketEventHandlerChain
  ): any | undefined {
    const { AppConfig } = params;
    const port = params.port ?? (AppConfig as any).port;

    if (!AppConfig.call?.launch || !port) {
      return undefined;
    }

    const server = this.app.listen(port, () => {
      try {
        AppConfig.call.launch?.();
      } catch (e) {
        console.error(`${AppConfig.appName}: launch callback threw:`, e);
      }
    });

    if (this.app && AppConfig.socket?.launch) {
      const io = AppConfig.socket.launch(server);
      this.app.locals.io = io;
      this.dambaIo = DambaIO.init<IO>(io, AppConfig.socket, params.googleAuth);
      SocketRegistry.init({ io });
      this.dambaIo?.init(events);
    }

    return server;
  }

  private registerProcessHandlers(
    params: IDambaParams<DS>,
    database?: Database<DS>
  ) {
    if (!this.server) return;

    const processes = params.AppConfig?.processes
      ? params.AppConfig.processes(database?.orm)
      : [];

    if (!processes?.length) return;

    for (const p of processes) {
      const handler = (payload: unknown) => {
        try {
          if (p.error && p.withError) {
            p.withError(payload, this.server);
          } else if (p.withoutError) {
            p.withoutError(this.server);
          }
        } catch (e) {
          console.error(`DambaApp: process handler "${p.name}" threw:`, e);
        }
      };

      process.once(p.name as any, handler);
    }
  }
}

export default class Damba {
  private static instance?: DambaApp<any, any, any, any, any>;

  private constructor() {}

  public static async start<
    REQ = Request,
    RES = Response,
    NEXT = NextFunction,
    T = any,
    I = any,
  >(params: IDambaParams<T>): Promise<DambaApp<REQ, RES, NEXT, T, I>> {
    if (!this.instance) {
      let database: Database<T> | undefined;

      if (!params.AppConfig.call?.welcome) {
        params.AppConfig.call.welcome = createWelcomeHandler;
      }

      // The documentation UIs list every route, so they are mounted by default
      // only outside production. Configure `call.apiDocUi` / `call.extrasDocUi`
      // explicitly to serve them in production.
      const isProduction = process.env["NODE_ENV"] === "production";

      if (!params.AppConfig.call?.apiDocUi) {
        if (!isProduction) {
          params.AppConfig.call.apiDocUi = {
            isSecure: false,
            call: createApiDocUi,
            path: "/api/docs",
          };
        }
      } else {
        params.AppConfig.call.apiDocUi = {
          isSecure: params.AppConfig.call.apiDocUi.isSecure,
          call: params.AppConfig.call.apiDocUi?.call || createApiDocUi,
          path: params.AppConfig.call.apiDocUi.path ?? "/api/docs",
        };
      }
      
      if (!params.AppConfig.call?.extrasDocUi) {
        if (!isProduction) {
          params.AppConfig.call.extrasDocUi = {
            isSecure: false,
            call: createExtrasDocUi,
            path: "/extras/docs",
          };
        }
      } else {
        params.AppConfig.call.extrasDocUi = {
          isSecure: params.AppConfig.call.extrasDocUi.isSecure,
          call: params.AppConfig.call.extrasDocUi?.call || createExtrasDocUi,
          path: params.AppConfig.call.extrasDocUi.path ?? "/extras/docs",
        };
      }

      if (params.AppConfig.databaseConfig) {
        database = await params.AppConfig.databaseConfig.initOrm();
      } else if (params.db) {
        database = params.db;
      }

      this.instance = new DambaApp<REQ, RES, NEXT, T, I>(params, database);
    }

    return this.instance;
  }

  public static getInstance<REQ, RES, NEXT, T = any, I = any>(): DambaApp<
    REQ,
    RES,
    NEXT,
    T,
    I
  > {
    if (!this.instance) {
      throw new Error("Damba: instance not started. Call Damba.start() first.");
    }

    return this.instance as DambaApp<REQ, RES, NEXT, T, I>;
  }

  /**
   * Gracefully shut down the singleton instance (if any) and clear it so a
   * subsequent `Damba.start()` boots fresh. Returns immediately when no
   * instance exists.
   */
  public static async shutdown(opts?: {
    signal?: string;
    timeoutMs?: number;
  }): Promise<void> {
    if (!this.instance) return;
    const app = this.instance;
    this.instance = undefined;
    await app.shutdown(opts);
  }
}
