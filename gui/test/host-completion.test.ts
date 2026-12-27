/**
 * Unit tests for the stateless host completion channel
 * (POST /api/experimental/generate/text).
 *
 * Covers: request shape, response extraction (documented envelope, bare
 * text, message-shaped fallback), HTTP failure, missing text, missing
 * server service, abort and timeout races.
 */

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  HostCompletionAbortError,
  HostCompletionError,
  HostCompletionTimeoutError,
  completeViaHostServer,
  extractGeneratedText,
  type ServerRequestOptions,
  type ServerResponse,
  type ServerService,
} from "../src/host-completion.ts";

interface Call {
  method: string;
  path: string;
  body: unknown;
  options?: ServerRequestOptions;
}

function serverReturning(response: ServerResponse | (() => Promise<ServerResponse>)): {
  server: ServerService;
  calls: Call[];
} {
  const calls: Call[] = [];
  const server: ServerService = {
    RequestAsync: async (method, path, body, options) => {
      calls.push({ method, path, body, options });
      return typeof response === "function" ? await response() : response;
    },
  };
  return { server, calls };
}

const OK_TEXT: ServerResponse = {
  ok: true,
  status: 200,
  json: { data: { text: "optimized prompt" } },
  text: "",
};

describe("completeViaHostServer", () => {
  test("posts one stateless generate/text request and returns the text", async () => {
    const { server, calls } = serverReturning(OK_TEXT);
    const text = await completeViaHostServer(
      { server, directory: "C:\\work" },
      { providerId: "magpie", modelId: "group/orchestrator", prompt: "draft" },
    );
    assert.equal(text, "optimized prompt");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, "POST");
    assert.equal(calls[0].path, "/api/experimental/generate/text");
    assert.deepEqual(calls[0].body, {
      prompt: "draft",
      model: { id: "group/orchestrator", providerID: "magpie" },
    });
    assert.equal(calls[0].options?.directory, "C:\\work");
  });

  test("omits the model field when provider and model are empty", async () => {
    const { server, calls } = serverReturning(OK_TEXT);
    await completeViaHostServer({ server }, { providerId: "", modelId: "", prompt: "d" });
    assert.deepEqual(calls[0].body, { prompt: "d" });
  });

  test("passes the request timeout as seconds within the 1..300 range", async () => {
    const { server, calls } = serverReturning(OK_TEXT);
    await completeViaHostServer(
      { server, requestTimeoutMs: 45_000 },
      { providerId: "p", modelId: "m", prompt: "d" },
    );
    assert.equal(calls[0].options?.timeout, 45);
  });

  test("sends the default 120 second deadline when no timeout is configured", async () => {
    const { server, calls } = serverReturning(OK_TEXT);
    await completeViaHostServer({ server }, { providerId: "p", modelId: "m", prompt: "d" });
    assert.equal(calls[0].options?.timeout, 120);
  });

  test("accepts a bare { text } response", async () => {
    const { server } = serverReturning({ ok: true, status: 200, json: { text: "bare" }, text: "" });
    const text = await completeViaHostServer(
      { server },
      { providerId: "p", modelId: "m", prompt: "d" },
    );
    assert.equal(text, "bare");
  });

  test("throws HostCompletionError with HTTP detail on failure", async () => {
    const { server } = serverReturning({
      ok: false,
      status: 500,
      text: "boom",
      error: "internal",
    });
    await assert.rejects(
      completeViaHostServer({ server }, { providerId: "p", modelId: "m", prompt: "d" }),
      (err: unknown) => {
        assert.ok(err instanceof HostCompletionError);
        assert.match(err.message, /HTTP 500/);
        assert.match(err.message, /internal/);
        return true;
      },
    );
  });

  test("throws when the response carries no usable text", async () => {
    const { server } = serverReturning({ ok: true, status: 200, json: { data: {} }, text: "" });
    await assert.rejects(
      completeViaHostServer({ server }, { providerId: "p", modelId: "m", prompt: "d" }),
      /did not return generated text/,
    );
  });

  test("throws when no server service is present", async () => {
    await assert.rejects(
      completeViaHostServer({}, { providerId: "p", modelId: "m", prompt: "d" }),
      /Server service is not available/,
    );
  });

  test("rejects immediately when the signal is already aborted", async () => {
    const { server, calls } = serverReturning(OK_TEXT);
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(
      completeViaHostServer(
        { server },
        { providerId: "p", modelId: "m", prompt: "d", signal: controller.signal },
      ),
      (err: unknown) => {
        assert.ok(err instanceof HostCompletionAbortError);
        assert.equal(err.name, "AbortError");
        return true;
      },
    );
    assert.equal(calls.length, 0);
  });

  test("rejects with AbortError when the signal fires mid-request", async () => {
    let resolveRequest: ((value: ServerResponse) => void) | undefined;
    const pending = new Promise<ServerResponse>((resolve) => {
      resolveRequest = resolve;
    });
    const server: ServerService = { RequestAsync: () => pending };
    const controller = new AbortController();
    const done = completeViaHostServer(
      { server },
      { providerId: "p", modelId: "m", prompt: "d", signal: controller.signal },
    );
    controller.abort();
    await assert.rejects(done, (err: unknown) => err instanceof HostCompletionAbortError);
    resolveRequest?.(OK_TEXT);
  });

  test("rejects with HostCompletionTimeoutError past the deadline", async () => {
    const server: ServerService = {
      RequestAsync: () => new Promise<ServerResponse>(() => {}),
    };
    await assert.rejects(
      completeViaHostServer(
        { server, requestTimeoutMs: 30 },
        { providerId: "p", modelId: "m", prompt: "d" },
      ),
      (err: unknown) => {
        assert.ok(err instanceof HostCompletionTimeoutError);
        return true;
      },
    );
  });
});

describe("extractGeneratedText", () => {
  test("reads the documented { data: { text } } envelope", () => {
    assert.equal(extractGeneratedText({ data: { text: "x" } }), "x");
  });

  test("reads a bare { text } payload", () => {
    assert.equal(extractGeneratedText({ text: "y" }), "y");
  });

  test("falls back to message-shaped payloads", () => {
    const payload = { parts: [{ type: "text", text: "z" }], info: { role: "assistant" } };
    assert.equal(extractGeneratedText(payload), "z");
  });

  test("returns null for unusable payloads", () => {
    assert.equal(extractGeneratedText(null), null);
    assert.equal(extractGeneratedText({ data: { text: "  " } }), null);
    assert.equal(extractGeneratedText("string"), null);
  });
});