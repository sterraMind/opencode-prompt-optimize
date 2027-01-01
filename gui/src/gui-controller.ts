/**
 * GUI controller: the pure decision logic behind the composer pill.
 *
 * All host interaction arrives through `GuiControllerDeps` callbacks, so
 * cancellation, stale-write protection and undo are unit-testable without
 * a real OpenCode Desktop host (see test/gui-controller.test.ts).
 *
 * Rules enforced here:
 * - Only the latest operation may write back to the composer.
 * - An operation the user cancelled (or that was superseded by a submit)
 *   never writes back, even if its result arrives late.
 * - If the composer text changed while the operation was running
 *   (user edit or submit), the late result is discarded.
 * - Every successful write-back pushes an undo entry; `undo()` restores
 *   the original draft text exactly.
 * - Switching sessions no longer cancels a running optimization: it keeps
 *   running in the background and its result is bound to the session that
 *   started it (`originSessionId`). A result that arrives while the user
 *   is in another session is parked in a bounded pending table (max 5,
 *   oldest evicted first) and never written into the current composer.
 *   Returning to the originating session applies it per
 *   `getResultApplyMode()`: "auto" fills the composer when the draft is
 *   unchanged, "manual" only notifies and waits for `applyPendingResult()`.
 * - Undo snapshots are stored per session.
 */

import {
  createOperation,
  transition,
  shouldWriteBack,
  UndoStack,
} from "./state-machine.ts";
import type { Operation, OptimizerState } from "./types.ts";

/** Result of one optimization run, as returned by the host wiring. */
export interface RunOutcome {
  ok: boolean;
  text?: string;
  error?: string;
}

/** A finished result waiting for the session that started it. */
interface PendingResult {
  op: Operation;
  text: string;
}

export interface GuiControllerDeps {
  /** Current composer draft text. */
  getComposerText(): string;
  /** Write text into the composer (triggers the host's TextChanged). */
  setComposerText(text: string): void;
  /** Run one optimization round; must respect `signal` for cancellation. */
  runOptimization(draft: string, signal: AbortSignal): Promise<RunOutcome>;
  /** Called whenever the visible state may have changed (pill refresh). */
  onStateChange?(): void;
  /** Id of the currently routed session; null/undefined when unknown. */
  getSessionId?(): string | null;
  /** How a background result is applied on return: "manual" (default) or "auto". */
  getResultApplyMode?(): "manual" | "auto";
  /** Fires when a result is ready for (or parked against) a session. */
  onPendingResult?(sessionId: string | null): void;
}

/** Maximum number of parked background results kept at once. */
const PENDING_LIMIT = 5;

export class GuiController {
  private readonly deps: GuiControllerDeps;
  private readonly cancelledOpIds = new Set<string>();
  /** Undo stacks keyed by session id (null = no session context). */
  private readonly undoBySession = new Map<string | null, UndoStack>();
  /** Parked results keyed by the session that started them (null = draft). */
  private readonly pending = new Map<string | null, PendingResult>();
  /** Originating session per operation id, so a late result finds its home. */
  private readonly opOrigins = new Map<string, string | null>();

  private status: OptimizerState = "idle";
  private latestOpId: string | null = null;
  private activeOp: Operation | null = null;
  private abort: AbortController | null = null;
  private lastError: string | null = null;
  /** Set when the user edits the composer while an operation is running. */
  private editedWhileRunning = false;
  /** Guard so our own SetText does not count as a user edit. */
  private selfWriting = false;
  /** Session the current/last operation was started from. */
  private originSessionId: string | null = null;
  /** True while a running operation belongs to a session the user left. */
  private backgrounded = false;
  /**
   * A parked result that "auto" mode wrote into the composer. Kept armed so
   * a host re-render that restores the draft text right after the switch can
   * be overwritten again; cleared as soon as the user edits the composer,
   * starts a new run, undoes, or moves to another session.
   */
  private autoApplied: { sessionId: string | null; pending: PendingResult } | null = null;

  constructor(deps: GuiControllerDeps) {
    this.deps = deps;
  }

  getStatus(): OptimizerState {
    return this.status;
  }

  /**
   * The i18n message key for the current status, resolved to the interface
   * language by the host I18n service (see src/i18n.ts).
   */
  statusKey(): string {
    switch (this.status) {
      case "running":
        return "pill.running";
      case "succeeded":
        return "pill.succeeded";
      case "failed":
        return "pill.failed";
      case "cancelled":
        return "pill.cancelled";
      default:
        return "pill.idle";
    }
  }

  getLastError(): string | null {
    return this.lastError;
  }

  canUndo(): boolean {
    return this.undoFor(this.currentSessionId()).size() > 0;
  }

  /** True when a parked result is waiting for the session the user is in. */
  hasPendingResult(): boolean {
    return this.pending.has(this.currentSessionId());
  }

  /**
   * Apply the parked result of the current session, if any. Returns false
   * when there is nothing to apply.
   */
  applyPendingResult(): boolean {
    const current = this.currentSessionId();
    const pending = this.pending.get(current);
    if (pending === undefined) return false;
    this.pending.delete(current);
    this.markSelfWrite(pending.text);
    this.undoFor(current).push(pending.op);
    this.status = "succeeded";
    this.notify();
    return true;
  }

  private currentSessionId(): string | null {
    try {
      return this.deps.getSessionId?.() ?? null;
    } catch {
      return null;
    }
  }

  private undoFor(sessionId: string | null): UndoStack {
    let stack = this.undoBySession.get(sessionId);
    if (stack === undefined) {
      stack = new UndoStack();
      this.undoBySession.set(sessionId, stack);
    }
    return stack;
  }

  private notify(): void {
    try {
      this.deps.onStateChange?.();
    } catch {
      // A refresh failure must never break the optimization flow.
    }
  }

  /**
   * Start an optimization for the current composer draft.
   * Returns false when one is already running or the draft is empty.
   */
  start(): boolean {
    if (this.status === "running") return false;
    const draft = this.deps.getComposerText();
    if (draft.trim() === "") return false;

    const op = createOperation(draft);
    this.latestOpId = op.id;
    this.activeOp = op;
    this.autoApplied = null;
    this.originSessionId = this.currentSessionId();
    this.opOrigins.set(op.id, this.originSessionId);
    this.backgrounded = false;
    this.lastError = null;
    this.editedWhileRunning = false;
    this.status = "running";
    this.notify();

    const controller = new AbortController();
    this.abort = controller;
    void this.run(op, controller.signal);
    return true;
  }

  /** Mark the running operation cancelled and stop its polling. */
  cancel(): void {
    if (this.status !== "running" || this.activeOp === null) return;
    this.autoApplied = null;
    this.cancelledOpIds.add(this.activeOp.id);
    const cancelled = transition(this.activeOp, "cancelled");
    if (cancelled !== null) this.activeOp = cancelled;
    this.status = "cancelled";
    this.backgrounded = false;
    this.abort?.abort();
    this.notify();
  }

  /**
   * Composer text changed. While an operation runs this marks it stale so
   * a late result can never overwrite the user's new text. Outside a run,
   * any edit returns the pill to its idle state.
   */
  onComposerTextChanged(): void {
    if (this.selfWriting) return;
    const armed = this.autoApplied;
    if (armed !== null) {
      if (armed.sessionId !== this.currentSessionId()) {
        this.autoApplied = null;
      } else {
        const text = this.deps.getComposerText();
        if (text === armed.pending.op.originalText) {
          // The host put the draft back right after the switch (route
          // re-render / draft restore). The draft is still unchanged, so in
          // auto mode the result is written again without a second undo entry.
          if (this.pending.has(armed.sessionId)) {
            // Armed before the host restored the draft: apply it now.
            this.applyPendingResult();
            return;
          }
          this.markSelfWrite(armed.pending.text);
          this.status = "succeeded";
          this.notify();
          return;
        }
        // Still armed while the text is our written result; an empty composer
        // is the host mid-swap. Any other text is a user edit and disarms it.
        if (text !== armed.pending.text && text !== "") this.autoApplied = null;
      }
    }
    if (this.status === "running") {
      this.editedWhileRunning = true;
      return;
    }
    if (this.status !== "idle") {
      this.status = "idle";
      this.lastError = null;
      this.notify();
    }
  }

  /**
   * The prompt was submitted while running. In the originating session the
   * submission acts as a cancellation; a backgrounded operation of another
   * session keeps running because its result belongs to that session.
   */
  onSubmitted(): void {
    this.autoApplied = null;
    if (this.status !== "running") return;
    if (this.backgrounded) return;
    this.cancel();
  }

  /**
   * The routed session changed. An in-flight optimization is NOT cancelled:
   * it keeps running and its result is bound to the session that started
   * it. The visible pill state resets for the new session; a parked result
   * waiting for the new session is applied automatically in "auto" mode
   * (when the draft is unchanged) or surfaced for manual apply.
   */
  onSessionChanged(): void {
    const current = this.currentSessionId();
    if (this.autoApplied !== null && this.autoApplied.sessionId !== current) {
      this.autoApplied = null;
    }

    if (this.status === "running" && this.activeOp !== null) {
      // Keep the request alive; if the user is not back in the originating
      // session when it settles, the result is parked for that session.
      this.backgrounded = true;
      this.editedWhileRunning = false;
      this.status = "idle";
      this.lastError = null;
      this.notify();
      return;
    }

    if (this.backgrounded && this.activeOp !== null) {
      // Still in flight. Back in the originating session the running pill
      // returns so the user can see it and cancel; elsewhere it stays idle.
      if (current === this.opOrigins.get(this.activeOp.id)) {
        this.backgrounded = false;
        this.status = "running";
        this.notify();
        return;
      }
      this.status = "idle";
      this.notify();
      return;
    }

    // Not running: offer a parked result for the session we arrived in.
    if (this.pending.has(current)) {
      const pending = this.pending.get(current);
      if (this.getApplyMode() === "auto" && pending !== undefined) {
        // Auto mode: apply the result once the composer holds the original
        // draft. The host may swap the draft in a later stage of the route
        // change, so arm first and let the TextChanged handler apply when
        // the draft settles.
        this.autoApplied = { sessionId: current, pending };
        const text = this.deps.getComposerText();
        if (text === pending.op.originalText) {
          this.applyPendingResult();
          return;
        }
        this.status = "idle";
        this.lastError = null;
        this.notify();
        // An empty composer is the window between the route change signal and
        // the host swapping the session's draft in: wait for the restore.
        if (text === "") return;
        // A different draft: ask the user before overwriting it.
        try {
          this.deps.onPendingResult?.(current);
        } catch {
          // A notification failure must never break the session flow.
        }
        return;
      }
      this.status = "idle";
      this.notify();
      try {
        this.deps.onPendingResult?.(current);
      } catch {
        // A notification failure must never break the session flow.
      }
      return;
    }

    this.status = "idle";
    this.lastError = null;
    this.notify();
  }

  private getApplyMode(): "manual" | "auto" {
    try {
      return this.deps.getResultApplyMode?.() === "auto" ? "auto" : "manual";
    } catch {
      return "manual";
    }
  }

  /** Restore the original draft text of the last successful optimization. */
  undo(): string | null {
    const original = this.undoFor(this.currentSessionId()).pop();
    if (original === null) return null;
    this.autoApplied = null;
    this.markSelfWrite(original);
    if (this.status !== "running") this.status = "idle";
    this.lastError = null;
    this.notify();
    return original;
  }

  private markSelfWrite(text: string): void {
    this.selfWriting = true;
    try {
      this.deps.setComposerText(text);
    } finally {
      this.selfWriting = false;
    }
  }

  private async run(op: Operation, signal: AbortSignal): Promise<void> {
    let outcome: RunOutcome;
    try {
      outcome = await this.deps.runOptimization(op.originalText, signal);
    } catch (err) {
      outcome = {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
    this.settle(op, outcome);
  }

  private settle(op: Operation, outcome: RunOutcome): void {
    // A cancelled operation never writes back, even if the result is late.
    if (this.cancelledOpIds.has(op.id)) {
      this.opOrigins.delete(op.id);
      return;
    }

    // The origin is bound to the operation, not to the controller: a second
    // run started in another session must not move the first one's home.
    const origin = this.opOrigins.get(op.id) ?? this.originSessionId;
    this.opOrigins.delete(op.id);
    const current = this.currentSessionId();
    const belongsToOrigin = origin === current;

    if (!belongsToOrigin) {
      // The user moved to another session: park the result for the
      // originating session instead of touching this composer.
      if (outcome.ok && typeof outcome.text === "string") {
        this.parkPending(origin, {
          op,
          text: outcome.text,
        });
        try {
          this.deps.onPendingResult?.(origin);
        } catch {
          // Notification failures never break the flow.
        }
      }
      if (this.activeOp?.id === op.id) this.activeOp = null;
      return;
    }

    // Only the latest operation may write back; a superseded one is dropped.
    if (this.latestOpId !== null && op.id !== this.latestOpId) return;

    if (!outcome.ok) {
      const failed = transition(op, "failed", outcome.error);
      if (failed === null) return;
      this.activeOp = failed;
      this.lastError = outcome.error ?? null;
      this.status = "failed";
      this.notify();
      return;
    }

    const succeeded = transition(op, "succeeded");
    if (succeeded === null) return;
    this.activeOp = succeeded;

    const decision = shouldWriteBack(
      succeeded,
      this.deps.getComposerText(),
      this.latestOpId,
    );
    if (!decision.write || this.editedWhileRunning) {
      // Stale result: the composer changed while we ran — keep the user's
      // text, write nothing, and push no undo entry.
      this.notify();
      return;
    }

    this.undoFor(origin).push(succeeded);
    this.markSelfWrite(outcome.text ?? "");
    this.status = "succeeded";
    this.notify();
  }

  private parkPending(sessionId: string | null, pending: PendingResult): void {
    // Refresh recency, then enforce the cap by evicting the oldest entry.
    this.pending.delete(sessionId);
    this.pending.set(sessionId, pending);
    while (this.pending.size > PENDING_LIMIT) {
      const oldest = this.pending.keys().next();
      if (oldest.done === true) break;
      this.pending.delete(oldest.value);
    }
  }
}