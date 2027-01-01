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

// ---------------------------------------------------------------------------
// Session switching (Option B): a run keeps going when the user leaves, its
// result is bound to the originating session, and nothing is ever written
// into another session's composer.
// ---------------------------------------------------------------------------

interface SessionHarness extends Harness {
  switchTo(sessionId: string | null, text?: string): void;
  notifications: Array<string | null>;
  changes: number;
}

function sessionHarness(
  initialText = "draft in A",
  opts: {
    failRun?: Error;
    applyMode?: "manual" | "auto";
    sessionId?: string | null;
  } = {},
): SessionHarness {
  let current: string | null = opts.sessionId === undefined ? "A" : opts.sessionId;
  const composer = { text: initialText };
  const runs: RunRecord[] = [];
  const notifications: Array<string | null> = [];
  let changes = 0;
  let controller: GuiController;
  controller = new GuiController({
    getComposerText: () => composer.text,
    setComposerText: (text) => {
      composer.text = text;
      controller.onComposerTextChanged();
    },
    runOptimization: (draft, signal) =>
      opts.failRun !== undefined
        ? Promise.reject(opts.failRun)
        : new Promise<RunOutcome>((resolve) => {
            runs.push({ draft, signal, resolve });
          }),
    getSessionId: () => current,
    getResultApplyMode: () => opts.applyMode ?? "manual",
    onPendingResult: (sessionId) => void notifications.push(sessionId),
    onStateChange: () => void (changes += 1),
  });
  return {
    controller,
    composer,
    runs,
    notifications,
    changes,
    switchTo(sessionId, text) {
      current = sessionId;
      // Each session has its own draft; simulate the host swapping it.
      composer.text = text ?? (sessionId === null ? "draft in draft" : `draft in ${sessionId}`);
      controller.onSessionChanged();
    },
  };
}

describe("GuiController session switching", () => {
  test("leaving the session keeps the request running and does not abort", async () => {
    const h = sessionHarness();
    h.controller.start();
    const signal = h.runs[0].signal;
    h.switchTo("B");

    assert.equal(signal.aborted, false, "the request must keep running");
    assert.equal(h.controller.getStatus(), "idle", "the other session shows idle");
    assert.equal(h.composer.text, "draft in B");
  });

  test("a late result is parked for the originating session, never written elsewhere", async () => {
    const h = sessionHarness();
    h.controller.start();
    h.switchTo("B");
    h.runs[0].resolve({ ok: true, text: "optimized in A" });
    await tick();

    assert.equal(h.composer.text, "draft in B", "session B's draft is untouched");
    assert.equal(h.controller.getStatus(), "idle");
    assert.equal(h.controller.hasPendingResult(), false, "B has no pending result");
    assert.equal(h.controller.canUndo(), false);
    assert.deepEqual(h.notifications, ["A"]);
  });

  test("returning to the originating session exposes the parked result (manual)", async () => {
    const h = sessionHarness();
    h.controller.start();
    h.switchTo("B");
    h.runs[0].resolve({ ok: true, text: "optimized in A" });
    await tick();
    h.switchTo("A");

    assert.equal(h.controller.hasPendingResult(), true);
    assert.equal(h.composer.text, "draft in A", "manual mode waits for the user");

    assert.equal(h.controller.applyPendingResult(), true);
    assert.equal(h.composer.text, "optimized in A");
    assert.equal(h.controller.getStatus(), "succeeded");
    assert.equal(h.controller.hasPendingResult(), false);
    assert.equal(h.controller.applyPendingResult(), false, "nothing left to apply");
    assert.equal(h.controller.canUndo(), true);
    assert.equal(h.controller.undo(), "draft in A");
  });

  test("auto mode applies when the draft is unchanged", async () => {
    const h = sessionHarness("draft in A", { applyMode: "auto" });
    h.controller.start();
    h.switchTo("B");
    h.runs[0].resolve({ ok: true, text: "optimized in A" });
    await tick();
    h.switchTo("A");

    assert.equal(h.composer.text, "optimized in A");
    assert.equal(h.controller.getStatus(), "succeeded");
    assert.equal(h.controller.hasPendingResult(), false);
    assert.equal(h.controller.canUndo(), true);
  });

  test("auto mode asks first when the draft changed while away", async () => {
    // The run starts from one draft; by the time the user is back, session A
    // holds a different text (switchTo swaps in each session's own draft).
    const h = sessionHarness("the draft the run started from", { applyMode: "auto" });
    h.controller.start();
    h.switchTo("B");
    h.runs[0].resolve({ ok: true, text: "optimized in A" });
    await tick();
    h.switchTo("A");

    assert.equal(h.composer.text, "draft in A", "changed draft is kept");
    assert.equal(h.controller.hasPendingResult(), true, "the result stays parked");
    // Notified once when parked (the pill refreshes) and once on return (the
    // host decides whether to toast: only the second one is in-session).
    assert.deepEqual(h.notifications, ["A", "A"]);
    assert.equal(h.controller.applyPendingResult(), true);
    assert.equal(h.composer.text, "optimized in A");
  });

  test("auto mode re-applies when the host restores the draft right after the switch", async () => {
    const h = sessionHarness("draft in A", { applyMode: "auto" });
    h.controller.start();
    h.switchTo("B");
    h.runs[0].resolve({ ok: true, text: "optimized in A" });
    await tick();
    h.switchTo("A");
    assert.equal(h.composer.text, "optimized in A");

    // The host re-renders the route and puts the stored draft back.
    h.composer.text = "draft in A";
    h.controller.onComposerTextChanged();

    assert.equal(h.composer.text, "optimized in A", "auto mode writes the result again");
    assert.equal(h.controller.getStatus(), "succeeded");
    assert.equal(h.controller.canUndo(), true);

    // Undo restores the original draft and does not trigger another write.
    assert.equal(h.controller.undo(), "draft in A");
    assert.equal(h.composer.text, "draft in A");
  });

  test("auto mode waits for the host to restore the draft after the route signal", async () => {
    const h = sessionHarness("draft in A", { applyMode: "auto" });
    h.controller.start();
    h.switchTo("B");
    h.runs[0].resolve({ ok: true, text: "optimized in A" });
    await tick();

    // The route change signal arrives before the host swaps the draft in:
    // the composer still shows session B's (empty) draft.
    h.switchTo("A", "");
    assert.equal(h.composer.text, "", "nothing written before the draft is back");
    assert.equal(h.controller.hasPendingResult(), true, "the result stays parked");

    // The host puts session A's draft back afterwards.
    h.composer.text = "draft in A";
    h.controller.onComposerTextChanged();

    assert.equal(h.composer.text, "optimized in A", "auto mode applies once the draft is back");
    assert.equal(h.controller.getStatus(), "succeeded");
    assert.equal(h.controller.hasPendingResult(), false);
    assert.equal(h.controller.canUndo(), true);
    assert.equal(h.controller.undo(), "draft in A");
  });

  test("auto mode stops re-applying once the user edits the result", async () => {
    const h = sessionHarness("draft in A", { applyMode: "auto" });
    h.controller.start();
    h.switchTo("B");
    h.runs[0].resolve({ ok: true, text: "optimized in A" });
    await tick();
    h.switchTo("A");

    h.composer.text = "my own text";
    h.controller.onComposerTextChanged();
    assert.equal(h.composer.text, "my own text");

    // A later draft restore must not overwrite the user's own text.
    h.composer.text = "draft in A";
    h.controller.onComposerTextChanged();
    assert.equal(h.composer.text, "draft in A");
  });

  test("a failed background run parks nothing and leaves no error in the other session", async () => {
    const h = sessionHarness("draft in A");
    h.controller.start();
    h.switchTo("B");
    h.runs[0].resolve({ ok: false, error: "Model call failed: boom" });
    await tick();

    assert.equal(h.controller.getStatus(), "idle");
    assert.equal(h.controller.getLastError(), null);
    assert.equal(h.controller.hasPendingResult(), false);
    h.switchTo("A");
    assert.equal(h.controller.hasPendingResult(), false);
    assert.deepEqual(h.notifications, []);
  });

  test("returning while still in flight restores the running pill", async () => {
    const h = sessionHarness();
    h.controller.start();
    h.switchTo("B");
    assert.equal(h.controller.getStatus(), "idle");
    h.switchTo("A");
    assert.equal(h.controller.getStatus(), "running");
    assert.equal(h.runs.length, 1, "no second request was issued");
    assert.equal(h.controller.start(), false, "still running: no duplicate start");
  });

  test("undo stacks are kept per session", async () => {
    const h = sessionHarness();
    h.controller.start();
    h.runs[0].resolve({ ok: true, text: "optimized in A" });
    await tick();
    assert.equal(h.controller.canUndo(), true);

    h.switchTo("B");
    assert.equal(h.controller.canUndo(), false, "B cannot undo A's write");
    h.switchTo("A");
    assert.equal(h.controller.canUndo(), true, "A's undo snapshot is restored");
    assert.equal(h.controller.undo(), "draft in A");
  });

  test("undo after applying a cross-session result restores the original draft", async () => {
    const h = sessionHarness("the original draft");
    h.controller.start();
    h.switchTo("B");
    h.runs[0].resolve({ ok: true, text: "optimized for A" });
    await tick();
    h.switchTo("A");

    assert.equal(h.controller.applyPendingResult(), true);
    assert.equal(h.composer.text, "optimized for A");
    assert.equal(h.controller.undo(), "the original draft");
    assert.equal(h.composer.text, "the original draft");
  });

  test("a second run in another session does not steal the first run's home", async () => {
    const h = sessionHarness();
    h.controller.start(); // A, in flight
    h.switchTo("B");
    h.controller.start(); // B, in flight
    assert.equal(h.runs.length, 2);

    // The A result arrives while the user is in B: parked for A.
    h.runs[0].resolve({ ok: true, text: "optimized in A" });
    await tick();
    assert.equal(h.composer.text, "draft in B");
    assert.equal(h.controller.getStatus(), "running", "B's own run is still shown");

    // The B result writes into B as usual.
    h.runs[1].resolve({ ok: true, text: "optimized in B" });
    await tick();
    assert.equal(h.composer.text, "optimized in B");

    h.switchTo("A");
    assert.equal(h.controller.hasPendingResult(), true);
    assert.equal(h.controller.applyPendingResult(), true);
    assert.equal(h.composer.text, "optimized in A");
  });

  test("explicit cancel still works after returning to the originating session", async () => {
    const h = sessionHarness();
    h.controller.start();
    h.switchTo("B");
    h.switchTo("A");
    assert.equal(h.controller.getStatus(), "running");
    h.controller.cancel();
    assert.equal(h.runs[0].signal.aborted, true);
    assert.equal(h.controller.getStatus(), "cancelled");
  });

  test("parked results are capped at five sessions (oldest evicted)", async () => {
    const h = sessionHarness();
    for (const id of ["A", "B", "C", "D", "E", "F"]) {
      h.switchTo(id);
      h.controller.start();
      const run = h.runs[h.runs.length - 1];
      h.switchTo("Z");
      run.resolve({ ok: true, text: `optimized in ${id}` });
      await tick();
    }
    h.switchTo("A");
    assert.equal(h.controller.hasPendingResult(), false, "A was evicted first");
    for (const id of ["B", "C", "D", "E", "F"]) {
      h.switchTo(id);
      assert.equal(h.controller.hasPendingResult(), true, `${id} must still be parked`);
    }
  });

  test("a run started in a draft (no session id) parks its result and restores it on return", async () => {
    const h = sessionHarness("draft in draft", { sessionId: null });
    h.controller.start();
    h.switchTo("B");
    h.runs[0].resolve({ ok: true, text: "optimized in draft" });
    await tick();

    assert.equal(h.composer.text, "draft in B", "the other session is untouched");
    assert.equal(h.controller.hasPendingResult(), false);

    h.switchTo(null);
    assert.equal(h.controller.hasPendingResult(), true, "the draft has its parked result");
    assert.equal(h.composer.text, "draft in draft", "manual mode waits for the user");
    assert.equal(h.controller.applyPendingResult(), true);
    assert.equal(h.composer.text, "optimized in draft");
    assert.equal(h.controller.undo(), "draft in draft");
  });

  test("without any session information the run still writes back", async () => {
    // getSessionId is not provided at all: origin and current are both null,
    // so the result belongs to the composer it started from.
    const composer = { text: "draft" };
    let resolve: ((outcome: RunOutcome) => void) | undefined;
    const controller = new GuiController({
      getComposerText: () => composer.text,
      setComposerText: (text) => void (composer.text = text),
      runOptimization: () => new Promise<RunOutcome>((r) => void (resolve = r)),
    });
    controller.start();
    resolve?.({ ok: true, text: "optimized" });
    await tick();
    assert.equal(composer.text, "optimized");
    assert.equal(controller.hasPendingResult(), false);
  });
});

describe("GuiController background run and submit", () => {
  test("submitting in another session does not cancel the background run", () => {
    const h = sessionHarness();
    h.controller.start();
    h.switchTo("B");
    h.controller.onSubmitted();

    assert.equal(h.runs[0].signal.aborted, false);
    assert.equal(h.controller.getStatus(), "idle");
  });
});
