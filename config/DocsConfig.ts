/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Documentation surfaces: route paths the framework mounts, JSON doc emitters,
 * and the optional Swagger / Extras UI pages.
 *
 * Generic `DS` (DataSource) is needed only because the UI callbacks receive
 * `IAppConfig<DS>` — circular type kept for ergonomics in user-defined UI
 * builders. We pull it in lazily to avoid the import cycle.
 */

export interface PathConfig {
  basic: string;
  docs: {
    extras?: string;
    api?: string;
  };
  cicd: {
    ready?: string;
    health?: string;
  };
}

export interface DocsHandlers {
  extrasDoc?: (extras: any) => any;
  apiDoc?: (api: any) => any;
}

/**
 * Configuration for a documentation UI mount (Swagger UI, custom extras page).
 * `call` builds the Express handler given the active config + the doc payload.
 */
export interface DocsUiMount<TAppConfig = any, TPayload = any> {
  /**
   * Reserved: documentation UIs are NOT protected by this flag today. Serve
   * them behind your own auth middleware, or leave them unmounted in production.
   */
  isSecure: boolean | false;
  path?: string;
  call?: (appConfig: TAppConfig, payload: TPayload) => any;
}

/**
 * Welcome page + UI mounts. Kept generic over `IAppConfig` to avoid the
 * import cycle (`IAppConfig` re-imports this file).
 */
export interface DocsUiConfig<TAppConfig = any> {
  welcome?: (appConfig: TAppConfig) => any;
  apiDocUi?: DocsUiMount<TAppConfig, any>;
  extrasDocUi?: DocsUiMount<TAppConfig, any>;
}
