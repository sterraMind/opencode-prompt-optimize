/**
 * Unit tests for the GUI controller decision logic: cancellation, stale
 * write-back protection and undo — all without a real OpenCode host.
 */

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { GuiController, type RunOutcome } from "../src/gui-controller.ts";

interface RunRecord {
  draft: string;
  signal: AbortSignal;
  resolve: (outcome: RunOutcome) => void;
}

interface Harness {
  controller: GuiController;
  composer: { text: string };
  runs: RunRecord[];
}

function harness(
  initialText = "draft prompt",
  opts: { failRun?: Error } = {},
): Harness {
  const composer = { text: initialText };
  const runs: RunRecord[] = [];
  let controller: GuiController;
  controller = new GuiController({
    getComposerText: () => composer.text,
    setComposerText: (text) => {
      composer.text = text;
      // Simulate the host firing TextChanged for our own write: the
      // controller must not treat it as a user edit.
      controller.onComposerTextChanged();
    },
    runOptimization: (draft, signal) =>
      opts.failRun !== undefined
        ? Promise.reject(opts.failRun)
        : new Promise<RunOutcome>((resolve) => {
            runs.push({ draft, signal, resolve });
          }),
  });
  return { controller, composer, runs };
}

/** Let pending microtasks (the awaited run + settle) flush. */
const tick = () => new Promise((resolve) => setImmediate(resolve));

describe("GuiController success path", () => {
  test("writes the optimized text, sets status and enables undo", async () => {
    const h = harness();
    assert.equal(h.controller.start(), true);
    assert.equal(h.controller.getStatus(), "running");
    assert.equal(h.controller.statusKey(), "pill.running");
    assert.equal(h.runs.length, 1);
    assert.equal(h.runs[0].draft, "draft prompt");

    h.runs[0].resolve({ ok: true, text: "optimized text" });
    await tick();

    assert.equal(h.composer.text, "optimized text");
    assert.equal(h.controller.getStatus(), "succeeded");
    assert.equal(h.controller.canUndo(), true);
    assert.equal(h.controller.statusKey(), "pill.succeeded");
  });

  test("undo restores the original draft exactly", async () => {
    const h = harness("original draft");
    h.controller.start();
    h.runs[0].resolve({ ok: true, text: "optimized" });
    await tick();

    assert.equal(h.controller.undo(), "original draft");
    assert.equal(h.composer.text, "original draft");
    assert.equal(h.controller.canUndo(), false);
    assert.equal(h.controller.getStatus(), "idle");
    assert.equal(h.controller.undo(), null);
  });

  test("our own write-back does not mark the operation stale", async () => {
    const h = harness();
    h.controller.start();
    h.runs[0].resolve({ ok: true, text: "optimized" });
    await tick();
    // setComposerText already fired the simulated TextChanged above;
    // the write must still have landed.
    assert.equal(h.composer.text, "optimized");
    assert.equal(h.controller.getStatus(), "succeeded");
  });
});

describe("GuiController cancellation", () => {
  test("cancel aborts the run and blocks the late write-back", async () => {
    const h = harness();
    h.controller.start();
    h.controller.cancel();

    assert.equal(h.controller.getStatus(), "cancelled");
    assert.equal(h.controller.statusKey(), "pill.cancelled");
    assert.equal(h.runs[0].signal.aborted, true);

    h.runs[0].resolve({ ok: true, text: "late result" });
    await tick();

    assert.equal(h.composer.text, "draft prompt");
    assert.equal(h.controller.canUndo(), false);
  });

  test("submitting while running cancels the operation", async () => {
    const h = harness();
    h.controller.start();
    h.controller.onSubmitted();
    assert.equal(h.controller.getStatus(), "cancelled");

    h.runs[0].resolve({ ok: true, text: "late result" });
    await tick();
    assert.equal(h.composer.text, "draft prompt");
    assert.equal(h.controller.canUndo(), false);
  });

  test("cancel outside running is a no-op", () => {
    const h = harness();
    h.controller.cancel();
    assert.equal(h.controller.getStatus(), "idle");
  });
});

describe("GuiController stale-write protection", () => {
  test("composer edits during the run discard the late result", async () => {
    const h = harness();
    h.controller.start();
    h.composer.text = "user edited while running";
    h.controller.onComposerTextChanged();

    h.runs[0].resolve({ ok: true, text: "optimized" });
    await tick();

    assert.equal(h.composer.text, "user edited while running");
    assert.equal(h.controller.canUndo(), false);
  });

  test("a superseded operation's result is dropped", async () => {
    const h = harness();
    h.controller.start(); // run 0
    h.controller.cancel();
    assert.equal(h.controller.start(), true); // run 1 replaces run 0

    h.runs[0].resolve({ ok: true, text: "stale result" });
    await tick();
    assert.equal(h.composer.text, "draft prompt");

    h.runs[1].resolve({ ok: true, text: "fresh result" });
    await tick();
    assert.equal(h.composer.text, "fresh result");
    assert.equal(h.controller.canUndo(), true);
  });

  test("start is refused while running or on an empty draft", () => {
    const h = harness();
    assert.equal(h.controller.start(), true);
    assert.equal(h.controller.start(), false);

    const empty = harness("   ");
    assert.equal(empty.controller.start(), false);
    assert.equal(empty.runs.length, 0);
  });
});

describe("GuiController failure handling", () => {
  test("failed outcome sets status and error without writing", async () => {
    const h = harness();
    h.controller.start();
    h.runs[0].resolve({ ok: false, error: "Model call failed: boom" });
    await tick();

    assert.equal(h.controller.getStatus(), "failed");
    assert.equal(h.controller.getLastError(), "Model call failed: boom");
    assert.equal(h.composer.text, "draft prompt");
    assert.equal(h.controller.canUndo(), false);
  });

  test("a rejecting runOptimization is reported as a failure", async () => {
    const h = harness("draft", { failRun: new Error("channel exploded") });
    h.controller.start();
    await tick();

    assert.equal(h.controller.getStatus(), "failed");
    assert.equal(h.controller.getLastError(), "channel exploded");
    assert.equal(h.composer.text, "draft");
  });
});