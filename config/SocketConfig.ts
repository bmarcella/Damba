/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Socket.io launch + lifecycle configuration. Passed to `DambaIO.init()` at
 * boot. Generic parameters let consumers carry their own Socket/Server types
 * through the handler signatures.
 */

export type LaunchSocket<S, IO> = (server: S) => IO;

export type OnConnect<S = any> = (socket: S) => void;
export type OnMessage<S = any> = (socket: S, payload: any) => void;
export type OnDisconnect<S = any, R = any> = (socket: S, reason: R) => void;
export type OnConnectError<S = any> = (socket: S) => void;
export type OnErrorSocket<S = any> = (socket: S, error: any) => void;

/**
 * Resolves the verified identity of a connecting socket (for example by
 * checking `socket.handshake.auth.token`). Return `undefined` to reject the
 * connection.
 */
export type AuthenticateSocket<S = any> = (
  socket: S
) =>
  | { userId?: string; tenantId?: string }
  | undefined
  | Promise<{ userId?: string; tenantId?: string } | undefined>;

export type SocketConfig<S = any, IO = any> = {
  launch: LaunchSocket<S, IO>;
  /**
   * Verifies the connecting client. When set, `userId` and `tenantId` come
   * only from its result and a rejected socket is disconnected. When absent,
   * the `userId` / `tenantId` sent by the client are ignored (they are
   * unverified), so `emitToUser` has nothing to bind to.
   */
  authenticate?: AuthenticateSocket<S>;
  onConnect: OnConnect<S>;
  onDisconnect?: OnDisconnect<S>;
  onConnectError?: OnConnectError<S>;
  onError?: OnErrorSocket<S>;
  onMessage?: OnMessage<S>;
  events?: Record<string, (socket: S, payload: any) => void>;
};
