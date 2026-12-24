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

export interface GuiControllerDeps {
  /** Current composer draft text. */
  getComposerText(): string;
  /** Write text into the composer (triggers the host's TextChanged). */
  setComposerText(text: string): void;
  /** Run one optimization round; must respect `signal` for cancellation. */
  runOptimization(draft: string, signal: AbortSignal): Promise<RunOutcome>;
}

export class GuiController {
  private readonly deps: GuiControllerDeps;
  private readonly undoStack = new UndoStack();
  private readonly cancelledOpIds = new Set<string>();

  private status: OptimizerState = "idle";
  private latestOpId: string | null = null;
  private activeOp: Operation | null = null;
  private abort: AbortController | null = null;
  private lastError: string | null = null;
  /** Set when the user edits the composer while an operation is running. */
  private editedWhileRunning = false;
  /** Guard so our own SetText does not count as a user edit. */
  private selfWriting = false;

  constructor(deps: GuiControllerDeps) {
    this.deps = deps;
  }

  getStatus(): OptimizerState {
    return this.status;
  }

  getStatusLabel(): string {
    switch (this.status) {
      case "running":
        return "Optimizing...";
      case "succeeded":
        return "Optimized";
      case "failed":
        return "Optimization failed";
      case "cancelled":
        return "Cancelled";
      default:
        return "Optimize Prompt";
    }
  }

  getLastError(): string | null {
    return this.lastError;
  }

  canUndo(): boolean {
    return !this.undoStack.isEmpty();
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
    this.lastError = null;
    this.editedWhileRunning = false;
    this.status = "running";

    const controller = new AbortController();
    this.abort = controller;
    void this.run(op, controller.signal);
    return true;
  }

  /** Mark the running operation cancelled and stop its polling. */
  cancel(): void {
    if (this.status !== "running" || this.activeOp === null) return;
    const opId = this.activeOp.id;
    this.cancelledOpIds.add(opId);
    const cancelled = transition(this.activeOp, "cancelled");
    if (cancelled !== null) this.activeOp = cancelled;
    this.status = "cancelled";
    this.abort?.abort();
  }

  /**
   * Composer text changed. While an operation runs this marks it stale so
   * a late result can never overwrite the user's new text.
   */
  onComposerTextChanged(): void {
    if (this.selfWriting) return;
    if (this.status === "running") this.editedWhileRunning = true;
  }

  /** The prompt was submitted while running: treat it as a cancellation. */
  onSubmitted(): void {
    if (this.status === "running") this.cancel();
  }

  /** Restore the original draft text of the last successful optimization. */
  undo(): string | null {
    const original = this.undoStack.pop();
    if (original === null) return null;
    this.markSelfWrite(original);
    if (this.status !== "running") this.status = "idle";
    this.lastError = null;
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
    if (this.cancelledOpIds.has(op.id)) return;
    // Only the latest operation may write back; a superseded one is dropped.
    if (this.latestOpId !== null && op.id !== this.latestOpId) return;

    if (!outcome.ok) {
      const failed = transition(op, "failed", outcome.error);
      if (failed === null) return;
      this.activeOp = failed;
      this.lastError = outcome.error ?? null;
      this.status = "failed";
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
      return;
    }

    this.undoStack.push(succeeded);
    this.markSelfWrite(outcome.text ?? "");
    this.status = "succeeded";
  }
}