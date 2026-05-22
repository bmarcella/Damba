/**
 * HTTP body parsing + session configuration. Used at startup to wire
 * `express.json`, `express.urlencoded`, and `express-session` middleware.
 */

export interface SessionCookieConfig {
  httpOnly: boolean;
  sameSite: "lax" | "strict" | "none";
  secure: boolean;
  maxAge: number;
}

export interface SessionConfig {
  name: string;
  secret: string;
  resave: boolean;
  saveUninitialized: boolean;
  cookie: SessionCookieConfig;
}

export interface JsonConfig {
  limit: string;
  type: string; // "application/json"
}

export interface UrlEncodedConfig {
  limit: string;
  extended: boolean;
}
