/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Top-level configuration interface for a Damba app. Composed from focused
 * per-concern interfaces:
 *
 * - {@link CorsConfig} — origin / credential rules
 * - {@link SessionConfig}, {@link JsonConfig}, {@link UrlEncodedConfig} — HTTP body + session
 * - {@link SocketConfig} — Socket.io launch + handlers
 * - {@link PathConfig}, {@link DocsHandlers}, {@link DocsUiConfig} — route mounts + docs
 * - {@link LifecycleConfig}, {@link IProcessHandler}, {@link AuthorizationConfig} — lifecycle hooks
 * - {@link HelperConfig}, {@link Database}, {@link DatabaseConfig} — cross-cutting plumbing
 *
 * Each concern lives in its own file under `config/`. This module recomposes
 * them and re-exports the constituent types so existing imports
 * (`import { ..., SocketConfig, Database } from "@Damba/v2/config/IAppConfig"`)
 * keep working.
 */

import type { CorsConfig } from "./CorsConfig";
import type {
  JsonConfig,
  SessionConfig,
  SessionCookieConfig,
  UrlEncodedConfig,
} from "./SessionConfig";

import type { SocketConfig } from "./SocketConfig";
import type {
  DocsHandlers,
  DocsUiConfig,
  DocsUiMount,
  PathConfig,
} from "./DocsConfig";
import type {
  AuthorizationConfig,
  IProcessHandler,
  LifecycleConfig,
  ProcessesConfig,
} from "./LifecycleConfig";
import type {
  Database,
  DatabaseConfig,
  HelperConfig,
  QueueConfig,
} from "./HelperConfig";

// Back-compat re-exports so existing consumers don't have to update import paths.
export type {
  CorsConfig,
  JsonConfig,
  SessionConfig,
  SessionCookieConfig,
  UrlEncodedConfig,
  SocketConfig,
  DocsHandlers,
  DocsUiConfig,
  DocsUiMount,
  PathConfig,
  AuthorizationConfig,
  IProcessHandler,
  LifecycleConfig,
  ProcessesConfig,
  Database,
  DatabaseConfig,
  HelperConfig,
  QueueConfig,
};

// Re-export the legacy socket handler aliases too.
export type {
  LaunchSocket,
  OnConnect,
  OnConnectError,
  OnDisconnect,
  OnErrorSocket,
  OnMessage,
} from "./SocketConfig";

export interface IAppConfig<DS = any, S = any, IO = any> {
  appName: string;
  description?: string;
  cors?: CorsConfig;
  path: PathConfig;
  port: string;
  logRoute: boolean;
  version: number;
  json: JsonConfig;
  urlencoded: UrlEncodedConfig;
  session: SessionConfig;
  call: HelperConfig<DS> &
    LifecycleConfig &
    DocsHandlers &
    DocsUiConfig<IAppConfig<DS>>;
  authorization?: AuthorizationConfig;
  processes?: ProcessesConfig;
  databaseConfig?: DatabaseConfig<DS>;
  socket?: SocketConfig<S, IO>;
  queue?: QueueConfig;
}
