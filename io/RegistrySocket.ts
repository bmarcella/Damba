// core/SocketRegistry.ts
/* eslint-disable @typescript-eslint/no-explicit-any */

export type SocketLike =
  | {
      emit: (event: string, payload: any, _callback?: any, io?: any) => void;
    }
  | any;

type Store = {
  io?: any;
  // requestId -> sockets
  byRequest: Map<string, Set<SocketLike>>;
  // userId -> sockets
  byUser: Map<string, Set<SocketLike>>;
  // all sockets (optional)
  sockets: Set<SocketLike>;
};

function getOrCreateSet(map: Map<string, Set<SocketLike>>, key: string) {
  let set = map.get(key);
  if (!set) {
    set = new Set<SocketLike>();
    map.set(key, set);
  }
  return set;
}

/**
 * Tracks live sockets by request id and user id, plus the io server reference.
 *
 * Use `SocketRegistry.default()` for the process-wide registry (the common case
 * used by `DambaApp` and the module-level `emitAll`/`emitToRequest`/`emitToUser`
 * helpers). For tests or multi-app isolation, instantiate `new SocketRegistry()`
 * and pass it explicitly.
 */
export class SocketRegistry {
  private store: Store = {
    byRequest: new Map(),
    byUser: new Map(),
    sockets: new Set(),
  };

  private static _default?: SocketRegistry;

  /** Returns the process-default registry (creates it on first call). */
  static default(): SocketRegistry {
    if (!this._default) this._default = new SocketRegistry();
    return this._default;
  }

  /** Reset the process-default registry — intended for test teardown. */
  static reset(): void {
    this._default = undefined;
  }

  // ---- Instance methods ----

  init(patch: { io?: any }) {
    if (patch.io) this.store.io = patch.io;
  }

  get io() {
    return this.store.io;
  }

  /** Debug helpers */
  stats() {
    return {
      sockets: this.store.sockets.size,
      requestKeys: this.store.byRequest.size,
      userKeys: this.store.byUser.size,
    };
  }

  addSocket(socket: SocketLike) {
    this.store.sockets.add(socket);
  }

  removeSocket(socket: SocketLike) {
    this.store.sockets.delete(socket);
    this.removeFromAllMaps(socket);
  }

  bindRequest(socket: SocketLike, requestId: string) {
    if (!requestId) return;
    getOrCreateSet(this.store.byRequest, requestId).add(socket);
  }

  unbindRequest(socket: SocketLike, requestId: string) {
    const set = this.store.byRequest.get(requestId);
    if (!set) return;
    set.delete(socket);
    if (set.size === 0) this.store.byRequest.delete(requestId);
  }

  bindUser(socket: SocketLike, userId: string) {
    if (!userId) return;
    getOrCreateSet(this.store.byUser, userId).add(socket);
  }

  unbindUser(socket: SocketLike, userId: string) {
    const set = this.store.byUser.get(userId);
    if (!set) return;
    set.delete(socket);
    if (set.size === 0) this.store.byUser.delete(userId);
  }

  socketsForRequest(requestId: string) {
    return this.store.byRequest.get(requestId);
  }

  socketsForUser(userId: string) {
    return this.store.byUser.get(userId);
  }

  private removeFromAllMaps(socket: SocketLike) {
    for (const [key, set] of this.store.byRequest.entries()) {
      if (set.delete(socket) && set.size === 0) this.store.byRequest.delete(key);
    }
    for (const [key, set] of this.store.byUser.entries()) {
      if (set.delete(socket) && set.size === 0) this.store.byUser.delete(key);
    }
  }

  // ---- Static delegates (back-compat) ----
  // Keep the original call sites (`SocketRegistry.init`, `SocketRegistry.addSocket`,
  // `SocketRegistry.io`, etc.) working by forwarding to the default instance.

  static init(patch: { io?: any }) {
    return this.default().init(patch);
  }
  static get io() {
    return this.default().io;
  }
  static stats() {
    return this.default().stats();
  }
  static addSocket(socket: SocketLike) {
    return this.default().addSocket(socket);
  }
  static removeSocket(socket: SocketLike) {
    return this.default().removeSocket(socket);
  }
  static bindRequest(socket: SocketLike, requestId: string) {
    return this.default().bindRequest(socket, requestId);
  }
  static unbindRequest(socket: SocketLike, requestId: string) {
    return this.default().unbindRequest(socket, requestId);
  }
  static bindUser(socket: SocketLike, userId: string) {
    return this.default().bindUser(socket, userId);
  }
  static unbindUser(socket: SocketLike, userId: string) {
    return this.default().unbindUser(socket, userId);
  }
  static socketsForRequest(requestId: string) {
    return this.default().socketsForRequest(requestId);
  }
  static socketsForUser(userId: string) {
    return this.default().socketsForUser(userId);
  }
}

export function emitAll(event: string, payload: any) {
  const io = SocketRegistry.io;
  if (io) io.emit(event, payload);
}

export function emitToRequest<T = any>(
  requestId: string,
  event: string,
  payload: T,
) {
  const set = SocketRegistry.socketsForRequest(requestId);
  if (!set || set.size === 0) return;

  for (const socket of set) {
    try {
      socket.emit(event, payload);
    } catch {
      // ignore per socket
    }
  }
}

export function emitToUser<T = any>(userId: string, event: string, payload: T) {
  const set = SocketRegistry.socketsForUser(userId);
  if (!set || set.size === 0) return;
  for (const socket of set) {
    try {
      socket.emit(event, payload);
    } catch {
      // ignore per socket
    }
  }
}
