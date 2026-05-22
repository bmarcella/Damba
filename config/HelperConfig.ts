/* eslint-disable @typescript-eslint/no-explicit-any */

import type { DambaTypeOrm } from "../dao/DambaDb";
import type { AppHelperType } from "./ConfigHelper";

/**
 * Cross-cutting helper plumbing: dependency-injection middleware factory,
 * database configuration, and queue settings.
 */

export interface HelperConfig<DS = any> {
  helper: AppHelperType<DS>;
}

export interface Database<DS> {
  orm: DambaTypeOrm<DS>;
  dataSource: DS;
}

export interface DatabaseConfig<DS> {
  entities?: any[];
  initOrm: () => Database<DS> | Promise<Database<DS>>;
}

export type QueueConfig = any;
