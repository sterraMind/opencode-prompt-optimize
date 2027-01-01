/**
 * Session context: recent conversation for the optimization request.
 *
 * Two read paths feed the same normalized shape:
 * - Desktop: `Timeline.Turns()` (host-native turn summaries) with
 *   `GET /api/session/<id>/message` through the host Server service as fallback.
 * - Server plugin: `ctx.session.context({ sessionID })` (AI SDK message shape).
 *
 * Only user and assistant text is kept; tool calls and other roles are
 * dropped. Failures never break the optimization: they yield an empty block.
 */

import type { PluginSettings } from "./settings-schema.ts";
import type { OptimizerLogger } from "./debug-log.ts";

/** One normalized conversation turn. */
export interface SessionMessage {
  role: "user" | "assistant";
  text: string;
}

/** Minimal shape of the host Timeline service (contract 1.15+). */
export interface SessionTimelineService {
  Turns(sessionId?: string): Array<{ role?: unknown; text?: unknown }> | null | undefined;
}

/** Minimal shape of the host Server service used here. */
export interface SessionServerService {
  RequestAsync(
    method: string,
    path: string,
    body?: unknown,
    options?: unknown,
  ): Promise<{ ok: boolean; status: number; json?: unknown; text: string; error?: string }>;
  EncodeUri?(text: string): string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Normalize both server-side message shapes into `{ role, text }` records.
 *
 * Accepted shapes (mixed input is fine):
 * - AI SDK (ctx.session.context): `{ role, content: string | { type: "text", text }[] }`
 * - Stored session messages (`GET /api/session/{id}/message`):
 *   `{ info: { role }, parts: [{ type: "text", text }] }`
 *
 * Messages whose role is neither "user" nor "assistant" are dropped; parts
 * that are not text are skipped; empty texts are skipped.
 */
export function normalizeSessionMessages(messages: unknown): SessionMessage[] {
  const list = Array.isArray(messages) ? messages : [];
  const result: SessionMessage[] = [];
  for (const item of list) {
    const record = asRecord(item);
    if (record === null) continue;

    const info = asRecord(record.info);
    const roleSource = record.role ?? info?.role;
    const role = roleSource === "user" || roleSource === "assistant" ? roleSource : null;
    if (role === null) continue;

    const texts: string[] = [];

    // AI SDK shape: content is a string or an array of content parts.
    const content = record.content;
    if (typeof content === "string") {
      if (content.trim() !== "") texts.push(content);
    } else if (Array.isArray(content)) {
      for (const part of content) {
        const partRecord = asRecord(part);
        if (
          partRecord !== null &&
          partRecord.type === "text" &&
          typeof partRecord.text === "string" &&
          partRecord.text.trim() !== ""
        ) {
          texts.push(partRecord.text);
        }
      }
    }

    // Stored shape: parts: [{ type: "text", text }].
    const parts = record.parts;
    if (Array.isArray(parts)) {
      for (const part of parts) {
        const partRecord = asRecord(part);
        if (
          partRecord !== null &&
          partRecord.type === "text" &&
          typeof partRecord.text === "string" &&
          partRecord.text.trim() !== ""
        ) {
          texts.push(partRecord.text);
        }
      }
    }

    const text = texts.join("\n").trim();
    if (text !== "") result.push({ role, text });
  }
  return result;
}

/**
 * Keep the last `maxMessages` messages. When the total length exceeds
 * `maxChars`, the oldest messages are cut (the oldest one first) so the
 * result always fits the character budget.
 */
export function selectRecentMessages(
  messages: SessionMessage[],
  maxMessages: number,
  maxChars: number,
): SessionMessage[] {
  if (maxMessages <= 0 || messages.length === 0) return [];
  const recent = messages.slice(Math.max(0, messages.length - maxMessages));
  let budget = Math.max(0, maxChars);
  const kept: SessionMessage[] = [];
  // Walk backwards; drop the oldest message that still fits the budget.
  for (let i = recent.length - 1; i >= 0; i--) {
    const message = recent[i];
    const cost = message.text.length + 1; // + separator
    if (cost > budget) break;
    budget -= cost;
    kept.unshift(message);
  }
  return kept;
}

/**
 * Render the conversation block. Returns an empty string when there is
 * nothing to show (the whole section is then omitted).
 */
export function formatSessionContext(messages: SessionMessage[]): string {
  const lines = messages
    .filter((message) => message.text.trim() !== "")
    .map((message) => `[${message.role}] ${message.text}`);
  if (lines.length === 0) return "";
  return `## Recent Conversation\n\n${lines.join("\n\n")}`;
}

/**
 * Desktop read path: fetch the stored messages of a session and render them
 * inside the settings' limits. Any failure yields an empty string; the
 * failure is recorded in `log` when provided so it is never silent.
 */
export async function collectSessionContext(
  server: SessionServerService | undefined,
  sessionId: string | null | undefined,
  settings: Pick<PluginSettings, "sessionContextMessages" | "sessionContextMaxChars">,
  log?: OptimizerLogger,
  timeline?: SessionTimelineService,
): Promise<string> {
  if (settings.sessionContextMessages <= 0) return "";

  // Preferred Desktop read path: host turn summaries need no HTTP auth or
  // session id lookup, and `Turns()` with no argument uses the active session.
  if (timeline !== undefined) {
    try {
      const turns = timeline.Turns(sessionId ?? undefined);
      const messages = normalizeTimelineTurns(turns);
      if (messages.length > 0) {
        const recent = selectRecentMessages(
          messages,
          settings.sessionContextMessages,
          settings.sessionContextMaxChars,
        );
        log?.debug("session.collectedFromTimeline", {
          sessionId: sessionId ?? null,
          turns: messages.length,
          used: recent.length,
        });
        return formatSessionContext(recent);
      }
      log?.debug("session.timelineEmpty", { sessionId: sessionId ?? null });
    } catch (err) {
      log?.warn("session.timelineFailed", {
        sessionId: sessionId ?? null,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (server === undefined || sessionId === null || sessionId === undefined || sessionId === "") {
    log?.debug("session.noServer", { hasSessionId: sessionId !== null && sessionId !== undefined });
    return "";
  }
  try {
    const id =
      typeof server.EncodeUri === "function"
        ? server.EncodeUri(sessionId)
        : encodeURIComponent(sessionId);
    const response = await server.RequestAsync(
      "GET",
      `/api/session/${id}/message`,
      undefined,
      undefined,
    );
    if (!response.ok || response.status < 200 || response.status >= 300) {
      log?.warn("session.messagesFailed", {
        sessionId,
        status: response.status,
        ok: response.ok,
        error: response.error,
      });
      return "";
    }
    const messages = normalizeSessionMessages(extractMessageList(response.json));
    const recent = selectRecentMessages(
      messages,
      settings.sessionContextMessages,
      settings.sessionContextMaxChars,
    );
    log?.debug("session.collected", { sessionId, messages: messages.length, used: recent.length });
    return formatSessionContext(recent);
  } catch (err) {
    log?.warn("session.messagesFailed", {
      sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
    return "";
  }
}

/** Map `Timeline.Turns()` summaries to the shared `{ role, text }` shape. */
function normalizeTimelineTurns(turns: unknown): SessionMessage[] {
  if (!Array.isArray(turns)) return [];
  const result: SessionMessage[] = [];
  for (const turn of turns) {
    const record = asRecord(turn);
    if (record === null) continue;
    const role = record.role;
    const text = record.text;
    if ((role === "user" || role === "assistant") && typeof text === "string" && text.trim() !== "") {
      result.push({ role, text });
    }
  }
  return result;
}

/** Accept both a bare array and `{ messages: [...] }` envelopes. */
function extractMessageList(json: unknown): unknown {
  if (Array.isArray(json)) return json;
  const record = asRecord(json);
  if (record !== null) {
    if (Array.isArray(record.messages)) return record.messages;
    if (Array.isArray(record.data)) return record.data;
    const data = asRecord(record.data);
    if (data !== null && Array.isArray(data.messages)) return data.messages;
  }
  return [];
}

/**
 * Server read path (already in hand): render `ctx.session.context()` output.
 */
export function sessionBlockFromSdk(
  result: { messages?: unknown } | null | undefined,
  settings: Pick<PluginSettings, "sessionContextMessages" | "sessionContextMaxChars">,
): string {
  if (settings.sessionContextMessages <= 0) return "";
  const messages = normalizeSessionMessages(result?.messages ?? []);
  const recent = selectRecentMessages(
    messages,
    settings.sessionContextMessages,
    settings.sessionContextMaxChars,
  );
  return formatSessionContext(recent);
}
