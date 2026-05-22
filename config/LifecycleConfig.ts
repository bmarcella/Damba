/* eslint-disable @typescript-eslint/no-explicit-any */

import type {
  AppReadyType,
  AppShutdownParams,
} from "./ConfigHelper";

/**
 * Lifecycle hooks invoked by the framework during boot, ready checks, and
 * shutdown. Also covers process-level signal handlers and authorization.
 */

export interface LifecycleConfig {
  launch?: () => void;
  ready?: AppReadyType;
  health?: AppReadyType;
  shutdown: (params: AppShutdownParams) => void;
}

export interface IProcessHandler {
  name: string;
  error: boolean;
  withoutError?: (server?: any) => void;
  withError?: (e: unknown, server?: any) => void;
}

export type ProcessesConfig = (...args: any[]) => IProcessHandler[];

export interface AuthorizationConfig {
  strategy: string;
  check: (roles: string[]) => any;
  socketCheck: (roles?: string[]) => any;
}
