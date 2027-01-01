import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import type { OptimizerLogger } from "../src/debug-log.ts";
import {
  collectSessionContext,
  formatSessionContext,
  normalizeSessionMessages,
  selectRecentMessages,
  sessionBlockFromSdk,
  type SessionMessage,
  type SessionServerService,
} from "../src/session-context.ts";
import { DEFAULT_SETTINGS } from "../src/settings-schema.ts";

function settingsWith(overrides: Partial<typeof DEFAULT_SETTINGS>) {
  return { ...DEFAULT_SETTINGS, ...overrides };
}

describe("session-context", () => {
  describe("normalizeSessionMessages", () => {
    it("normalizes the AI SDK message shape", () => {
      const result = normalizeSessionMessages([
        { role: "user", content: "The test fails" },
        {
          role: "assistant",
          content: [
            { type: "text", text: "Let me check" },
            { type: "tool-call", toolName: "read", input: {} },
            { type: "text", text: "Found it" },
          ],
        },
      ]);
      assert.deepEqual(result, [
        { role: "user", text: "The test fails" },
        { role: "assistant", text: "Let me check\nFound it" },
      ]);
    });

    it("normalizes the stored session message shape", () => {
      const result = normalizeSessionMessages([
        { info: { role: "user" }, parts: [{ type: "text", text: "earlier question" }] },
        {
          info: { role: "assistant" },
          parts: [
            { type: "tool", text: "ignored" },
            { type: "text", text: "earlier answer" },
          ],
        },
      ]);
      assert.deepEqual(result, [
        { role: "user", text: "earlier question" },
        { role: "assistant", text: "earlier answer" },
      ]);
    });

    it("drops messages whose role is neither user nor assistant", () => {
      const result = normalizeSessionMessages([
        { role: "system", content: "system prompt" },
        { role: "tool", content: "tool result" },
        { info: { role: "system" }, parts: [{ type: "text", text: "stored system" }] },
        { role: "user", content: "kept" },
      ]);
      assert.deepEqual(result, [{ role: "user", text: "kept" }]);
    });

    it("drops empty text and non-text parts", () => {
      const result = normalizeSessionMessages([
        { role: "user", content: "" },
        { role: "user", content: [{ type: "image", data: "x" }] },
        { role: "assistant", content: [{ type: "text", text: "   " }] },
        { role: "assistant", parts: [{ type: "text", text: "" }] },
      ]);
      assert.deepEqual(result, []);
    });

    it("tolerates unknown input", () => {
      assert.deepEqual(normalizeSessionMessages(null), []);
      assert.deepEqual(normalizeSessionMessages(undefined), []);
      assert.deepEqual(normalizeSessionMessages("text"), []);
      assert.deepEqual(normalizeSessionMessages([null, 1, "x"]), []);
    });
  });

  describe("selectRecentMessages", () => {
    const message = (index: number): SessionMessage => ({
      role: index % 2 === 0 ? "user" : "assistant",
      text: `message-${index}`,
    });

    it("keeps only the last N messages", () => {
      const all = Array.from({ length: 30 }, (_, index) => message(index));
      const recent = selectRecentMessages(all, 6, 100_000);
      assert.equal(recent.length, 6);
      assert.equal(recent[0].text, "message-24");
      assert.equal(recent[5].text, "message-29");
    });

    it("truncates the oldest messages when the character budget is exceeded", () => {
      const all: SessionMessage[] = [
        { role: "user", text: "a".repeat(10) },
        { role: "assistant", text: "b".repeat(10) },
        { role: "user", text: "c".repeat(10) },
      ];
      // Each message costs length + 1 for its separator: two fit in 25, three do not.
      const recent = selectRecentMessages(all, 10, 25);
      assert.deepEqual(recent, [
        { role: "assistant", text: "b".repeat(10) },
        { role: "user", text: "c".repeat(10) },
      ]);
    });

    it("drops everything when even the newest message exceeds the budget", () => {
      const all: SessionMessage[] = [
        { role: "user", text: "old" },
        { role: "assistant", text: "x".repeat(50) },
      ];
      assert.deepEqual(selectRecentMessages(all, 10, 20), []);
    });

    it("returns an empty list when session context is disabled", () => {
      const all = [message(0), message(1)];
      assert.deepEqual(selectRecentMessages(all, 0, 6000), []);
      assert.deepEqual(selectRecentMessages([], 6, 6000), []);
    });
  });

  describe("formatSessionContext", () => {
    it("renders a Recent Conversation section with role-prefixed lines", () => {
      const block = formatSessionContext([
        { role: "user", text: "Why does it fail?" },
        { role: "assistant", text: "Because the test is stale." },
      ]);
      assert.equal(
        block,
        "## Recent Conversation\n\n[user] Why does it fail?\n\n[assistant] Because the test is stale.",
      );
    });

    it("returns an empty string when there is nothing to show", () => {
      assert.equal(formatSessionContext([]), "");
      assert.equal(formatSessionContext([{ role: "user", text: "   " }]), "");
    });
  });

  describe("collectSessionContext", () => {
    function recordingServer(json: unknown): {
      server: SessionServerService;
      calls: Array<{ method: string; path: string; body?: unknown; options?: unknown }>;
    } {
      const calls: Array<{ method: string; path: string; body?: unknown; options?: unknown }> = [];
      const server: SessionServerService = {
        EncodeUri: (text) => encodeURIComponent(text),
        RequestAsync: async (method, path, body, options) => {
          calls.push({ method, path, body, options });
          return { ok: true, status: 200, json, text: "" };
        },
      };
      return { server, calls };
    }

    const STORED_MESSAGES = [
      { info: { role: "user" }, parts: [{ type: "text", text: "The test fails" }] },
      { info: { role: "assistant" }, parts: [{ type: "text", text: "Let me look" }] },
    ];

    it("reads GET /api/session/<encoded id>/message and renders the conversation", async () => {
      const { server, calls } = recordingServer(STORED_MESSAGES);
      const block = await collectSessionContext(server, "ses 1/a", DEFAULT_SETTINGS);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].method, "GET");
      assert.equal(calls[0].path, "/api/session/ses%201%2Fa/message");
      assert.equal(
        block,
        "## Recent Conversation\n\n[user] The test fails\n\n[assistant] Let me look",
      );
    });

    it("accepts bare-array, { messages } and { data: { messages } } envelopes", async () => {
      const bare = await collectSessionContext(recordingServer(STORED_MESSAGES).server, "s1", DEFAULT_SETTINGS);
      const wrapped = await collectSessionContext(
        recordingServer({ messages: STORED_MESSAGES }).server,
        "s1",
        DEFAULT_SETTINGS,
      );
      const nested = await collectSessionContext(
        recordingServer({ data: { messages: STORED_MESSAGES } }).server,
        "s1",
        DEFAULT_SETTINGS,
      );
      assert.equal(bare, wrapped);
      assert.equal(bare, nested);
      assert.ok(bare.includes("[user] The test fails"));
    });

    it("uses the configured message count", async () => {
      const many = Array.from({ length: 8 }, (_, index) => ({
        info: { role: index % 2 === 0 ? "user" : "assistant" },
        parts: [{ type: "text", text: `turn-${index}` }],
      }));
      const { server } = recordingServer(many);
      const block = await collectSessionContext(
        server,
        "s1",
        settingsWith({ sessionContextMessages: 6 }),
      );
      assert.ok(block.includes("turn-2"));
      assert.ok(!block.includes("turn-0"));
      assert.ok(block.includes("turn-7"));
    });

    it("does not call the server when session context is disabled", async () => {
      const { server, calls } = recordingServer(STORED_MESSAGES);
      const block = await collectSessionContext(
        server,
        "s1",
        settingsWith({ sessionContextMessages: 0 }),
      );
      assert.equal(block, "");
      assert.equal(calls.length, 0);
    });

    it("returns an empty string when the server or session id is missing", async () => {
      const { server, calls } = recordingServer(STORED_MESSAGES);
      assert.equal(await collectSessionContext(undefined, "s1", DEFAULT_SETTINGS), "");
      assert.equal(await collectSessionContext(server, null, DEFAULT_SETTINGS), "");
      assert.equal(await collectSessionContext(server, undefined, DEFAULT_SETTINGS), "");
      assert.equal(await collectSessionContext(server, "", DEFAULT_SETTINGS), "");
      assert.equal(calls.length, 0);
    });

    it("returns an empty string when the request fails", async () => {
      const failing: SessionServerService = {
        RequestAsync: async () => ({ ok: false, status: 500, text: "boom", error: "internal" }),
      };
      const throwing: SessionServerService = {
        RequestAsync: async () => {
          throw new Error("network down");
        },
      };
      const nonOkStatus: SessionServerService = {
        RequestAsync: async () => ({ ok: true, status: 404, json: STORED_MESSAGES, text: "" }),
      };
      assert.equal(await collectSessionContext(failing, "s1", DEFAULT_SETTINGS), "");
      assert.equal(await collectSessionContext(throwing, "s1", DEFAULT_SETTINGS), "");
      assert.equal(await collectSessionContext(nonOkStatus, "s1", DEFAULT_SETTINGS), "");
    });

    it("records request failures as warnings with status and error", async () => {
      const events: Array<{ level: string; event: string; meta?: Record<string, unknown> }> = [];
      const log: OptimizerLogger = {
        error: (event, meta) => void events.push({ level: "error", event, meta }),
        warn: (event, meta) => void events.push({ level: "warn", event, meta }),
        info: () => {},
        debug: () => {},
        entries: () => [],
      };
      const failing: SessionServerService = {
        RequestAsync: async () => ({ ok: false, status: 500, text: "boom", error: "internal" }),
      };
      const throwing: SessionServerService = {
        RequestAsync: async () => {
          throw new Error("network down");
        },
      };
      assert.equal(await collectSessionContext(failing, "s1", DEFAULT_SETTINGS, log), "");
      assert.equal(await collectSessionContext(throwing, "s1", DEFAULT_SETTINGS, log), "");

      const warnings = events.filter((e) => e.event === "session.messagesFailed");
      assert.equal(warnings.length, 2);
      assert.ok(warnings.every((e) => e.level === "warn"));
      assert.equal(warnings[0].meta?.status, 500);
      assert.equal(warnings[0].meta?.ok, false);
      assert.equal(warnings[0].meta?.error, "internal");
      assert.match(String(warnings[1].meta?.error), /network down/);
    });

    it("records a debug event with the collected message counts", async () => {
      const events: Array<{ level: string; event: string; meta?: Record<string, unknown> }> = [];
      const log: OptimizerLogger = {
        error: () => {},
        warn: () => {},
        info: () => {},
        debug: (event, meta) => void events.push({ level: "debug", event, meta }),
        entries: () => [],
      };
      await collectSessionContext(recordingServer(STORED_MESSAGES).server, "s1", DEFAULT_SETTINGS, log);
      const collected = events.find((e) => e.event === "session.collected");
      assert.ok(collected !== undefined);
      assert.equal(collected.meta?.sessionId, "s1");
      assert.equal(collected.meta?.messages, 2);
      assert.equal(collected.meta?.used, 2);
    });
  });

  describe("sessionBlockFromSdk", () => {
    it("renders the AI SDK context within the configured limits", () => {
      const block = sessionBlockFromSdk(
        {
          messages: [
            { role: "user", content: "first" },
            { role: "assistant", content: "second" },
            { role: "user", content: "third" },
          ],
        },
        DEFAULT_SETTINGS,
      );
      assert.equal(
        block,
        "## Recent Conversation\n\n[user] first\n\n[assistant] second\n\n[user] third",
      );

      const limited = sessionBlockFromSdk(
        {
          messages: [
            { role: "user", content: "first" },
            { role: "assistant", content: "second" },
          ],
        },
        settingsWith({ sessionContextMessages: 1 }),
      );
      assert.equal(limited, "## Recent Conversation\n\n[assistant] second");
    });

    it("returns an empty string when disabled or when the context is missing", () => {
      assert.equal(
        sessionBlockFromSdk(
          { messages: [{ role: "user", content: "hi" }] },
          settingsWith({ sessionContextMessages: 0 }),
        ),
        "",
      );
      assert.equal(sessionBlockFromSdk(null, DEFAULT_SETTINGS), "");
      assert.equal(sessionBlockFromSdk({}, DEFAULT_SETTINGS), "");
    });
  });

  describe("Timeline read path", () => {
    function recordingServer(json: unknown): {
      server: SessionServerService;
      calls: Array<{ method: string; path: string }>;
    } {
      const calls: Array<{ method: string; path: string }> = [];
      const server: SessionServerService = {
        EncodeUri: (text) => encodeURIComponent(text),
        RequestAsync: async (method, path) => {
          calls.push({ method, path });
          return { ok: true, status: 200, json, text: "" };
        },
      };
      return { server, calls };
    }
    const STORED_MESSAGES = [
      { info: { role: "user" }, parts: [{ type: "text", text: "stored question" }] },
      { info: { role: "assistant" }, parts: [{ type: "text", text: "stored answer" }] },
    ];

    it("uses Timeline.Turns as the primary Desktop source without calling Server", async () => {
      const { server, calls } = recordingServer([]);
      const timeline = {
        Turns: (sessionId?: string) => {
          assert.equal(sessionId, "s1");
          return [
            { role: "user", text: "earlier question" },
            { role: "assistant", text: "earlier answer" },
            { role: "system", text: "ignored" },
            { role: "user", text: "current draft" },
          ];
        },
      };
      const block = await collectSessionContext(server, "s1", DEFAULT_SETTINGS, undefined, timeline);
      assert.equal(
        block,
        "## Recent Conversation\n\n[user] earlier question\n\n[assistant] earlier answer\n\n[user] current draft",
      );
      assert.equal(calls.length, 0, "no HTTP fallback when Timeline returns turns");
    });

    it("uses the active session when no routed id is available", async () => {
      const timeline = {
        Turns: (sessionId?: string) => {
          assert.equal(sessionId, undefined);
          return [{ role: "user", text: "active session message" }];
        },
      };
      const block = await collectSessionContext(
        undefined,
        null,
        DEFAULT_SETTINGS,
        undefined,
        timeline,
      );
      assert.equal(block, "## Recent Conversation\n\n[user] active session message");
    });

    it("falls back to Server when Timeline is empty or throws", async () => {
      const { server } = recordingServer(STORED_MESSAGES);
      const emptyTimeline = { Turns: () => [] };
      const throwingTimeline = {
        Turns: () => {
          throw new Error("timeline unavailable");
        },
      };
      const expected = "## Recent Conversation\n\n[user] stored question\n\n[assistant] stored answer";
      assert.equal(
        await collectSessionContext(server, "s1", DEFAULT_SETTINGS, undefined, emptyTimeline),
        expected,
      );
      assert.equal(
        await collectSessionContext(server, "s1", DEFAULT_SETTINGS, undefined, throwingTimeline),
        expected,
      );
    });

    it("respects the message count limit on Timeline turns", async () => {
      const timeline = {
        Turns: () => [
          { role: "user", text: "one" },
          { role: "assistant", text: "two" },
          { role: "user", text: "three" },
        ],
      };
      const block = await collectSessionContext(
        undefined,
        null,
        settingsWith({ sessionContextMessages: 2 }),
        undefined,
        timeline,
      );
      assert.equal(block, "## Recent Conversation\n\n[assistant] two\n\n[user] three");
    });
  });
});
