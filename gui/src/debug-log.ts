/**
 * Leveled debug logging for the prompt optimizer.
 *
 * Design (see openspec change `optimizer-reliability-and-debug`):
 * - Levels follow the syslog convention: off < error < warn < info < debug.
 *   The configured level records that level and everything more severe.
 * - Events carry metadata only (event name, counts, durations, error text).
 *   Full content (drafts, collected context, prompts, model bodies) is
 *   recorded only when `fullContent` is on AND the configured level is
 *   `debug`; even then it passes through `maskSecrets` first.
 * - Output goes to a sink (the console in production) and a bounded
 *   in-memory ring buffer (default 200 entries). Nothing is written to disk.
 */

/** Log levels, ordered from most to least severe. */
export type LogLevel = "off" | "error" | "warn" | "info" | "debug";

const LEVEL_RANK: Record<LogLevel, number> = {
  off: 0,
  error: 1,
  warn: 2,
  info: 3,
  debug: 4,
};

/** One recorded log event. */
export interface LogEntry {
  level: Exclude<LogLevel, "off">;
  time: number;
  event: string;
  /** Metadata only; never user content unless `fullContent` is on. */
  meta?: Record<string, unknown>;
  /** Present only when full-content logging is enabled at debug level. */
  content?: string;
}

/** Logger interface handed to the rest of the plugin. */
export interface OptimizerLogger {
  error(event: string, meta?: Record<string, unknown>, content?: string): void;
  warn(event: string, meta?: Record<string, unknown>, content?: string): void;
  info(event: string, meta?: Record<string, unknown>, content?: string): void;
  debug(event: string, meta?: Record<string, unknown>, content?: string): void;
  /** Snapshot of the ring buffer, oldest first. */
  entries(): readonly LogEntry[];
}

export interface CreateLoggerOptions {
  /** Configured level; events at or above it are recorded. Default "warn". */
  level?: LogLevel;
  /** Record full content (masked) at debug level. Default false. */
  fullContent?: boolean;
  /** Exclusion keywords whose containing words get masked. */
  keywords?: readonly string[];
  /** Ring buffer capacity. Default 200. */
  capacity?: number;
  /** Line sink; defaults to `console` with the `[prompt-optimizer]` prefix. */
  sink?: (line: string) => void;
  /** Clock injection for tests. */
  now?: () => number;
}

const DEFAULT_CAPACITY = 200;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Mask secret-like material in a text before it is logged:
 * - `key: value` / `key=value` pairs whose key looks secret-ish are replaced
 *   with `key: ***` (value hidden, key kept for context).
 * - `Bearer <token>` becomes `Bearer ***`.
 * - Any whitespace-delimited word containing an exclusion keyword becomes
 *   `***`, so file names like `.env.production` or `auth.json` never show up.
 */
export function maskSecrets(text: string, keywords: readonly string[]): string {
  let out = text;
  out = out.replace(
    /(["']?[\w.-]*(?:api[_-]?key|apikey|secret|token|password|passwd|credential|auth)["']?\s*[:=]\s*)("[^"\n]*"|'[^'\n]*'|\S+)/gi,
    "$1***",
  );
  out = out.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer ***");
  for (const keyword of keywords) {
    if (keyword === "") continue;
    out = out.replace(new RegExp(`\\S*${escapeRegExp(keyword)}\\S*`, "gi"), "***");
  }
  return out;
}

/**
 * Create a logger. The returned object is safe to call from any code path;
 * a failing sink never throws back into the caller.
 */
export function createLogger(options: CreateLoggerOptions = {}): OptimizerLogger {
  const level: LogLevel = options.level ?? "warn";
  const fullContent = options.fullContent === true;
  const keywords = options.keywords ?? [];
  const capacity = Math.max(1, options.capacity ?? DEFAULT_CAPACITY);
  const now = options.now ?? (() => Date.now());
  const sink =
    options.sink ??
    ((line: string) => {
      // eslint-disable-next-line no-console
      console.log(`[prompt-optimizer] ${line}`);
    });

  const entries: LogEntry[] = [];

  const emit = (
    entryLevel: Exclude<LogLevel, "off">,
    event: string,
    meta: Record<string, unknown> | undefined,
    content: string | undefined,
  ): void => {
    if (LEVEL_RANK[entryLevel] > LEVEL_RANK[level]) return;
    // Full content is only ever attached at debug level with opt-in.
    const body =
      fullContent && level === "debug" && typeof content === "string"
        ? maskSecrets(content, keywords)
        : undefined;
    const entry: LogEntry = {
      level: entryLevel,
      time: now(),
      event,
      ...(meta !== undefined ? { meta } : {}),
      ...(body !== undefined ? { content: body } : {}),
    };
    entries.push(entry);
    if (entries.length > capacity) entries.splice(0, entries.length - capacity);

    try {
      const metaText =
        meta !== undefined && Object.keys(meta).length > 0
          ? ` ${JSON.stringify(meta)}`
          : "";
      const bodyText = body !== undefined ? ` | ${body}` : "";
      sink(`${entryLevel} ${event}${metaText}${bodyText}`);
    } catch {
      // A broken sink must never break the optimization flow.
    }
  };

  return {
    error: (event, meta, content) => emit("error", event, meta, content),
    warn: (event, meta, content) => emit("warn", event, meta, content),
    info: (event, meta, content) => emit("info", event, meta, content),
    debug: (event, meta, content) => emit("debug", event, meta, content),
    entries: () => [...entries],
  };
}