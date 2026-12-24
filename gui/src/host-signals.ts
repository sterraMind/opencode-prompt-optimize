/**
 * Attaching listeners to host signals (OpenCode plugin contract 1.22).
 *
 * Contract 1.22 signals expose `.Connect(callback)` (see the ambient
 * `Signal` declaration in host-types.d.ts). Older builds may only offer
 * `.subscribe` or `.on`, so those are kept as harmless fallbacks.
 *
 * This module has no imports, which makes the wiring unit-testable
 * without the host-supplied `@opencode/plugin` package
 * (see test/init-wiring.test.ts).
 */

export type SignalListener = (...args: any[]) => void;

/** What `.Connect` / `.subscribe` / `.on` may hand back. */
export interface SignalConnection {
  Disconnect?(): void;
}

/** Structural shape accepted by `attachSignal`. */
export interface HostSignal {
  Connect?(callback: SignalListener): SignalConnection | void;
  subscribe?(callback: SignalListener): SignalConnection | void;
  on?(callback: SignalListener): SignalConnection | void;
}

/**
 * Attach `listener` to a host signal. Prefers the contract 1.22
 * `.Connect` and falls back to `.subscribe` / `.on`. Returns a detach
 * function; if the signal exposes none of the three methods the detach
 * function is a no-op.
 */
export function attachSignal(
  signal: HostSignal | null | undefined,
  listener: SignalListener,
): () => void {
  if (signal === null || signal === undefined) return () => {};

  let connection: SignalConnection | void;
  if (typeof signal.Connect === "function") {
    connection = signal.Connect(listener);
  } else if (typeof signal.subscribe === "function") {
    connection = signal.subscribe(listener);
  } else if (typeof signal.on === "function") {
    connection = signal.on(listener);
  } else {
    return () => {};
  }

  if (
    connection !== null &&
    typeof connection === "object" &&
    typeof connection.Disconnect === "function"
  ) {
    const conn = connection;
    return () => {
      conn.Disconnect?.();
    };
  }
  return () => {};
}