/**
 * Host completion channel — OpenCode plugin contract 1.22.
 *
 * Sends the optimization request through the host's `Server` service
 * (`Server.RequestAsync`) to the local OpenCode server's STATELESS
 * generation endpoint:
 *
 *   POST /api/experimental/generate/text
 *     body:    { prompt, model: { id, providerID } }
 *     success: { data: { text } }
 *
 * The endpoint runs one model generation without creating a session, so
 * the user's active session is never touched, no session bookkeeping is
 * needed, and no credentials are read or stored. Draft text is never
 * logged.
 *
 * Earlier builds created an isolated session (POST /api/session) and
 * polled it for the reply; that flow was replaced because the host did
 * not reliably return a session id and creating a session per click is
 * heavyweight. The response parser still accepts the message-shaped
 * payloads of that older flow as a fallback.
 *
 * Capability note (contract 1.22): the POST call requires the
 * `server-write` capability in plugin.toml.
 */

/** Options accepted by `Server.RequestAsync` (contract 1.22). */
export interface ServerRequestOptions {
  server?: string;
  directory?: string;
  headers?: Record<string, string>;
  /** Per-request timeout in SECONDS, valid range 1..300. */
  timeout?: number;
}

/** Response shape of `Server.RequestAsync` (contract 1.22). */
export interface ServerResponse {
  ok: boolean;
  status: number;
  json?: unknown;
  text: string;
  error?: string;
}

/** The subset of the host "Server" service this module uses. */
export interface ServerService {
  RequestAsync(
    method: string,
    path: string,
    body?: unknown,
    options?: ServerRequestOptions,
  ): Promise<ServerResponse>;
}

/** Thrown when the model call exceeds the overall deadline. */
export class HostCompletionTimeoutError extends Error {
  readonly timeoutMs: number;

  constructor(message: string, timeoutMs: number) {
    super(message);
    this.name = "HostCompletionTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

/** Thrown when the request was aborted (user cancelled or submitted). */
export class HostCompletionAbortError extends Error {
  constructor(message = "Model request was cancelled") {
    super(message);
    this.name = "AbortError";
  }
}

/** Thrown for any other host-channel failure (HTTP errors, bad payloads). */
export class HostCompletionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HostCompletionError";
  }
}

export interface HostCompletionServerOptions {
  /** Host "Server" service; missing/invalid values produce a clear error. */
  server?: ServerService;
  /** Default working directory for the API call. */
  directory?: string;
  /** Overall deadline for the model call in milliseconds. Default: 120000. */
  requestTimeoutMs?: number;
}

export interface HostCompletionRequest {
  providerId: string;
  modelId: string;
  /** Full optimization request text (system prompt + draft + context). */
  prompt: string;
  /** Overrides the server-options directory for this request. */
  directory?: string;
  /** Aborting the signal rejects with HostCompletionAbortError. */
  signal?: AbortSignal;
}

const GENERATE_TEXT_PATH = "/api/experimental/generate/text";
const DEFAULT_REQUEST_TIMEOUT_MS = 120_000;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Extract assistant text from a message-shaped payload (the older
 * session-polling responses). Accepts a single message object or an array;
 * collects `parts` entries with `type === "text"` and a non-empty string
 * `text`. Messages whose `info.role` (or top-level `role`) is present and
 * not "assistant" are skipped. Returns null when nothing usable is found.
 */
export function extractAssistantText(json: unknown): string | null {
  const candidates = Array.isArray(json) ? json : [json];
  const texts: string[] = [];
  for (const item of candidates) {
    const message = asRecord(item);
    if (message === null) continue;
    const info = asRecord(message.info);
    const role = (info?.role ?? message.role) as string | undefined;
    if (role !== undefined && role !== "assistant") continue;
    const parts = Array.isArray(message.parts) ? message.parts : [];
    for (const part of parts) {
      const record = asRecord(part);
      if (
        record !== null &&
        record.type === "text" &&
        typeof record.text === "string" &&
        record.text.trim() !== ""
      ) {
        texts.push(record.text);
      }
    }
  }
  return texts.length > 0 ? texts.join("\n") : null;
}

/**
 * Extract the generated text from a generate/text response. Accepts the
 * documented `{ data: { text } }` envelope, a bare `{ text }`, and (for
 * tolerance) message-shaped payloads. Returns null when nothing usable
 * is found.
 */
export function extractGeneratedText(json: unknown): string | null {
  const root = asRecord(json);
  if (root === null) return null;
  const data = asRecord(root.data);
  const candidates: unknown[] = [
    data === null ? undefined : data.text,
    root.text,
    root.data,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim() !== "") return candidate;
  }
  return extractAssistantText(json);
}

function describeFailure(action: string, response: ServerResponse): string {
  const detail = response.error ?? (response.text ? response.text.slice(0, 200) : "");
  return `Failed to ${action}: HTTP ${response.status}${detail !== "" ? ` — ${detail}` : ""}`;
}

/** Abort state check in a function so TS does not narrow across awaits. */
function isAborted(signal?: AbortSignal): boolean {
  return signal !== undefined && signal.aborted;
}

/**
 * Race a pending request against the abort signal and the overall deadline
 * so the caller always gets a prompt, typed failure. `Server.RequestAsync`
 * offers no cancellation handle, so once the race is lost the underlying
 * request is simply abandoned.
 */
function withAbortAndTimeout<T>(
  pending: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (isAborted(signal)) {
      reject(new HostCompletionAbortError());
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onAbort = (): void => {
      if (timer !== undefined) clearTimeout(timer);
      reject(new HostCompletionAbortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      reject(
        new HostCompletionTimeoutError(
          `Model request timed out after ${Math.round(timeoutMs / 1000)}s`,
          timeoutMs,
        ),
      );
    }, timeoutMs);
    const cleanup = (): void => {
      if (timer !== undefined) clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };
    pending.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (err: unknown) => {
        cleanup();
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

/**
 * Run one optimization request through the host server channel and
 * resolve with the generated text.
 */
export async function completeViaHostServer(
  options: HostCompletionServerOptions,
  request: HostCompletionRequest,
): Promise<string> {
  const server = options.server;
  if (server === undefined || typeof server.RequestAsync !== "function") {
    throw new HostCompletionError("Server service is not available in this OpenCode build");
  }

  const directory = request.directory ?? options.directory;
  const timeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const callOptions: ServerRequestOptions = {
    ...(directory !== undefined ? { directory } : {}),
    // Server-side per-request deadline, seconds, valid range 1..300.
    timeout: Math.min(300, Math.max(1, Math.ceil(timeoutMs / 1000))),
  };

  if (isAborted(request.signal)) throw new HostCompletionAbortError();

  // The model is always selected by the adapter before this call; omit it
  // defensively when absent so the server falls back to its default model.
  const body: Record<string, unknown> = { prompt: request.prompt };
  if (request.providerId !== "" && request.modelId !== "") {
    body.model = { id: request.modelId, providerID: request.providerId };
  }

  const pending = server.RequestAsync("POST", GENERATE_TEXT_PATH, body, callOptions);
  const response = await withAbortAndTimeout(pending, timeoutMs, request.signal);
  if (!response.ok) {
    throw new HostCompletionError(describeFailure("generate text", response));
  }

  const text = extractGeneratedText(response.json);
  if (text === null) {
    throw new HostCompletionError(
      "Server did not return generated text for the optimization request",
    );
  }
  return text;
}