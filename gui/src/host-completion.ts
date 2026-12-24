/**
 * Host completion channel — OpenCode plugin contract 1.22.
 *
 * Sends the optimization request through the host's `Server` service
 * (`Server.RequestAsync`) to the local OpenCode server:
 *
 *   1. POST /api/session              → create an ISOLATED session
 *   2. POST /api/session/{id}/prompt  → send the optimization request
 *      with the user-selected model (`{ directory, timeout: 60 }`)
 *   3. GET  /api/session/{id}/message → poll until an assistant message
 *      with text parts arrives
 *
 * The user's active session is never touched: every call targets the
 * isolated session created in step 1. No credentials are read or stored
 * and draft text is never logged.
 *
 * Capability note (contract 1.22): the two POST calls require the
 * `server-write` capability in plugin.toml; the GET poll needs none.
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

/** Thrown when the model call exceeds the overall polling deadline. */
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
  /** Default working directory for the API calls (session directory). */
  directory?: string;
  /** Title of the isolated session. Default: "Prompt Optimizer". */
  sessionTitle?: string;
  /** Poll interval in milliseconds. Default: 500. */
  pollIntervalMs?: number;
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
  /** Aborting the signal stops polling and throws HostCompletionAbortError. */
  signal?: AbortSignal;
}

const SESSION_TITLE = "Prompt Optimizer";
const DEFAULT_POLL_INTERVAL_MS = 500;
const DEFAULT_REQUEST_TIMEOUT_MS = 120_000;
/** Timeout (seconds) sent with the prompt POST, per the contract guidance. */
const PROMPT_CALL_TIMEOUT_SECONDS = 60;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Extract assistant text from a server message response.
 * Accepts a single message object or an array of messages; collects
 * `parts` entries with `type === "text"` and a non-empty string `text`.
 * Messages whose `info.role` (or top-level `role`) is present and not
 * "assistant" are skipped. Returns null when nothing usable is found.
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

/** Pull the new session id out of the POST /api/session response. */
function extractSessionId(json: unknown): string | null {
  const record = asRecord(json) ?? asRecord(asRecord(json)?.data);
  if (record === null) return null;
  for (const key of ["id", "sessionID", "sessionId"]) {
    const value = record[key];
    if (typeof value === "string" && value !== "") return value;
  }
  return null;
}

function describeFailure(action: string, response: ServerResponse): string {
  const detail = response.error ?? (response.text ? response.text.slice(0, 200) : "");
  return `Failed to ${action}: HTTP ${response.status}${detail !== "" ? ` — ${detail}` : ""}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Abort state check in a function so TS does not narrow across awaits. */
function isAborted(signal?: AbortSignal): boolean {
  return signal !== undefined && signal.aborted;
}

/**
 * Run one optimization request through the host server channel and
 * resolve with the assistant's text reply.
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
  const callOptions: ServerRequestOptions =
    directory !== undefined ? { directory } : {};
  const timeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;
  const signal = request.signal;

  // 1. Create an isolated session — never reuse the user's active session.
  const created = await server.RequestAsync(
    "POST",
    "/api/session",
    { title: options.sessionTitle ?? SESSION_TITLE },
    { ...callOptions },
  );
  if (!created.ok) {
    throw new HostCompletionError(describeFailure("create optimization session", created));
  }
  const sessionId = extractSessionId(created.json);
  if (sessionId === null) {
    throw new HostCompletionError(
      "Server did not return a session id when creating the optimization session",
    );
  }

  // 2. Send the optimization prompt to the isolated session.
  const promptResponse = await server.RequestAsync(
    "POST",
    `/api/session/${encodeURIComponent(sessionId)}/prompt`,
    {
      model: { providerID: request.providerId, modelID: request.modelId },
      parts: [{ type: "text", text: request.prompt }],
    },
    { ...callOptions, timeout: PROMPT_CALL_TIMEOUT_SECONDS },
  );
  if (!promptResponse.ok) {
    throw new HostCompletionError(describeFailure("send prompt", promptResponse));
  }
  // Some servers answer the prompt call with the finished message directly.
  const immediate = extractAssistantText(promptResponse.json);
  if (immediate !== null) return immediate;

  // 3. Poll the session messages until the assistant reply arrives.
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  for (;;) {
    if (isAborted(signal)) throw new HostCompletionAbortError();
    if (Date.now() > deadline) {
      throw new HostCompletionTimeoutError(
        `Model request timed out after ${Math.round(timeoutMs / 1000)}s`,
        timeoutMs,
      );
    }
    await sleep(pollIntervalMs);
    if (isAborted(signal)) throw new HostCompletionAbortError();
    const poll = await server.RequestAsync(
      "GET",
      `/api/session/${encodeURIComponent(sessionId)}/message`,
      undefined,
      { ...callOptions },
    );
    if (!poll.ok) {
      throw new HostCompletionError(describeFailure("poll session messages", poll));
    }
    const text = extractAssistantText(poll.json);
    if (text !== null) return text;
  }
}