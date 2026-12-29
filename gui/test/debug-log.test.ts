/**
 * Unit tests for the leveled debug logger (gui/src/debug-log.ts).
 *
 * Covers: level filtering, metadata-only default, full-content opt-in with
 * masking, and the bounded ring buffer.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createLogger, maskSecrets } from "../src/debug-log.ts";

interface Captured {
  level: string;
  line: string;
}

function capture() {
  const lines: Captured[] = [];
  const sink = (line: string) => {
    const [level, ...rest] = line.split(" ");
    lines.push({ level, line: rest.join(" ") });
  };
  return { lines, sink };
}

describe("debug-log level filtering", () => {
  it("drops everything at level off", () => {
    const { lines, sink } = capture();
    const log = createLogger({ level: "off", sink });
    log.error("e");
    log.warn("w");
    log.info("i");
    log.debug("d");
    assert.equal(lines.length, 0);
    assert.equal(log.entries().length, 0);
  });

  it("records only error at level error", () => {
    const { lines, sink } = capture();
    const log = createLogger({ level: "error", sink });
    log.error("boom");
    log.warn("nope");
    log.info("nope");
    log.debug("nope");
    assert.equal(lines.length, 1);
    assert.equal(lines[0].level, "error");
  });

  it("records warn and error at the default level warn", () => {
    const { lines, sink } = capture();
    const log = createLogger({ level: "warn", sink });
    log.error("boom");
    log.warn("careful");
    log.info("nope");
    log.debug("nope");
    assert.deepEqual(
      lines.map((l) => l.level),
      ["error", "warn"],
    );
  });

  it("records everything at level debug", () => {
    const { sink } = capture();
    const log = createLogger({ level: "debug", sink });
    log.error("e");
    log.warn("w");
    log.info("i");
    log.debug("d");
    assert.equal(log.entries().length, 4);
  });

  it("defaults to warn when no level is given", () => {
    const log = createLogger({ sink: () => {} });
    log.info("nope");
    log.warn("yes");
    assert.equal(log.entries().length, 1);
    assert.equal(log.entries()[0].level, "warn");
  });
});

describe("debug-log content handling", () => {
  it("never records content by default, even at debug level", () => {
    const { sink } = capture();
    const log = createLogger({ level: "debug", sink });
    log.debug("event", { files: 2 }, "secret draft body");
    const entries = log.entries();
    assert.equal(entries.length, 1);
    assert.equal(entries[0].content, undefined);
    assert.deepEqual(entries[0].meta, { files: 2 });
  });

  it("records masked content only when fullContent is on at debug level", () => {
    const { lines, sink } = capture();
    const log = createLogger({
      level: "debug",
      fullContent: true,
      keywords: ["token"],
      sink,
    });
    log.debug("event", undefined, "my token is abc123 and more text");
    assert.equal(log.entries().length, 1);
    assert.equal(log.entries()[0].content, "my *** is abc123 and more text");
    assert.match(lines[0].line, /my \*\*\* is abc123/);
  });

  it("does not record content below debug even with fullContent on", () => {
    const { sink } = capture();
    const log = createLogger({ level: "warn", fullContent: true, sink });
    log.warn("event", undefined, "draft body");
    assert.equal(log.entries()[0].content, undefined);
  });

  it("keeps meta at every level without fullContent", () => {
    const { sink } = capture();
    const log = createLogger({ level: "warn", sink });
    log.warn("event", { status: 500 }, "body text");
    assert.deepEqual(log.entries()[0].meta, { status: 500 });
    assert.equal(log.entries()[0].content, undefined);
  });
});

describe("maskSecrets", () => {
  it("masks key=value pairs whose key looks secret-ish", () => {
    const masked = maskSecrets("api_key=sk-1234567890abcdef", []);
    assert.equal(masked, "api_key=***");
  });

  it("masks quoted values", () => {
    const masked = maskSecrets('password: "hunter2"', []);
    assert.equal(masked, "password: ***");
  });

  it("masks Bearer tokens", () => {
    const masked = maskSecrets("Authorization: Bearer abcdefghijklmnop", []);
    assert.equal(masked, "Authorization: Bearer ***");
  });

  it("masks words containing exclusion keywords", () => {
    const masked = maskSecrets("read /home/user/.env.local now", ["token", ".env"]);
    assert.equal(masked, "read *** now");
  });

  it("leaves plain text untouched without keywords", () => {
    assert.equal(maskSecrets("hello world", []), "hello world");
  });
});

describe("debug-log ring buffer", () => {
  it("keeps at most capacity entries, dropping the oldest", () => {
    const { sink } = capture();
    const log = createLogger({ level: "debug", capacity: 3, sink });
    for (let i = 0; i < 10; i++) log.debug(`e${i}`);
    const entries = log.entries();
    assert.equal(entries.length, 3);
    assert.deepEqual(
      entries.map((e) => e.event),
      ["e7", "e8", "e9"],
    );
  });

  it("entries() returns a copy that cannot mutate the buffer", () => {
    const { sink } = capture();
    const log = createLogger({ level: "warn", sink });
    log.warn("one");
    const entries = log.entries() as Array<{ event: string }>;
    entries.push({ event: "fake" });
    assert.equal(log.entries().length, 1);
  });

  it("a throwing sink never breaks logging", () => {
    const log = createLogger({
      level: "debug",
      sink: () => {
        throw new Error("sink down");
      },
    });
    assert.doesNotThrow(() => log.warn("event"));
    assert.equal(log.entries().length, 1);
  });
});