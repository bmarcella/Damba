/**
 * Damba's env-var accessor. Loaded at framework import time so consumers do
 * not need their own `dotenv` boilerplate — any code path that touches an
 * env helper (this file, or `ConfigHelper`'s `mustEnv` / `parseBoolean`)
 * will have `.env` already merged into `process.env`.
 *
 * `dotenv.config()` is idempotent and non-destructive: env vars already set
 * (Docker, CI, shell exports) win over `.env` file values.
 *
 * Exposed on every service via `api.env` (see `DambaApi.env`).
 */
import "dotenv/config";

export interface DambaEnv {
  /** Read an env var; returns `undefined` if missing. */
  get(key: string): string | undefined;
  /** Read an env var with a string fallback. */
  getOr(key: string, fallback: string): string;
  /**
   * Read a required env var; trims whitespace; throws if missing or empty.
   * `fallback` is only used when the var is unset — it is NOT used to mask
   * the error.
   */
  must(key: string, fallback?: string): string;
  /**
   * Parse an env var as a boolean. Truthy values (case-insensitive):
   * `"true"`, `"1"`, `"yes"`. Anything else is `false`. Missing falls back
   * to `fallback` (default `false`).
   */
  bool(key: string, fallback?: boolean): boolean;
  /**
   * Parse an env var as a base-10 integer. Missing or NaN falls back to
   * `fallback`; if no fallback, returns `NaN`.
   */
  int(key: string, fallback?: number): number;
  /** Snapshot of `process.env` (read-only copy). */
  all(): Readonly<Record<string, string | undefined>>;
}

const get = (key: string): string | undefined => process.env[key];

const getOr = (key: string, fallback: string): string =>
  process.env[key] ?? fallback;

const must = (key: string, fallback?: string): string => {
  const v = (process.env[key] ?? fallback ?? "").trim();
  if (!v) throw new Error(`Missing required env var: ${key}`);
  return v;
};

const bool = (key: string, fallback = false): boolean => {
  const v = process.env[key];
  if (v == null) return fallback;
  const s = v.trim().toLowerCase();
  return s === "true" || s === "1" || s === "yes";
};

const int = (key: string, fallback?: number): number => {
  const v = process.env[key];
  if (v == null) return fallback ?? NaN;
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? (fallback ?? NaN) : n;
};

const all = (): Readonly<Record<string, string | undefined>> => ({
  ...process.env,
});

export const dambaEnv: DambaEnv = { get, getOr, must, bool, int, all };
