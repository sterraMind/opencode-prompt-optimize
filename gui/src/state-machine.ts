/**
 * Optimization state machine with undo stack.
 *
 * States: idle → running → succeeded | failed | cancelled
 * Each operation has a unique ID; only the latest operation can write back.
 */

import type { Operation, OptimizerState } from "./types.ts";

let nextId = 0;

/**
 * Create a new optimization operation.
 */
export function createOperation(originalText: string): Operation {
  return {
    id: `opt-${++nextId}-${Date.now()}`,
    state: "running",
    originalText,
    startedAt: Date.now(),
  };
}

/**
 * Valid state transitions.
 */
const VALID_TRANSITIONS: Record<OptimizerState, OptimizerState[]> = {
  idle: ["running"],
  running: ["succeeded", "failed", "cancelled"],
  succeeded: [],
  failed: [],
  cancelled: [],
};

/**
 * Check if a state transition is valid.
 */
export function canTransition(from: OptimizerState, to: OptimizerState): boolean {
  return VALID_TRANSITIONS[from].includes(to);
}

/**
 * Transition an operation to a new state.
 * Returns the updated operation, or null if the transition is invalid.
 */
export function transition(
  op: Operation,
  to: OptimizerState,
  error?: string,
): Operation | null {
  if (!canTransition(op.state, to)) {
    return null;
  }
  const updated: Operation = { ...op, state: to };
  if (error) {
    updated.error = error;
  }
  return updated;
}

/**
 * Undo stack for restoring original text after optimization.
 */
export class UndoStack {
  private stack: Operation[] = [];

  /**
   * Push an operation onto the undo stack.
   */
  push(op: Operation): void {
    this.stack.push(op);
  }

  /**
   * Pop the most recent operation and return its original text.
   * Returns null if the stack is empty.
   */
  pop(): string | null {
    const op = this.stack.pop();
    return op?.originalText ?? null;
  }

  /**
   * Peek at the most recent operation without removing it.
   */
  peek(): Operation | null {
    return this.stack[this.stack.length - 1] ?? null;
  }

  /**
   * Check if the stack is empty.
   */
  isEmpty(): boolean {
    return this.stack.length === 0;
  }

  /**
   * Clear the entire stack.
   */
  clear(): void {
    this.stack = [];
  }

  /**
   * Get the current stack depth.
   */
  size(): number {
    return this.stack.length;
  }
}

/**
 * Check if an operation is still the active (latest) one.
 * Used to prevent stale write-backs after the user has moved on.
 */
export function isLatestOperation(
  opId: string,
  latestOpId: string | null,
): boolean {
  return latestOpId !== null && opId === latestOpId;
}

/**
 * Determine if write-back should proceed.
 * Returns false if the user manually sent, edited, or the operation is stale.
 */
export function shouldWriteBack(
  op: Operation,
  currentComposerText: string,
  latestOpId: string | null,
): { write: boolean; reason: string } {
  // Operation must be in succeeded state
  if (op.state !== "succeeded") {
    return { write: false, reason: `Operation state is ${op.state}, not succeeded` };
  }

  // Operation must still be the latest
  if (!isLatestOperation(op.id, latestOpId)) {
    return { write: false, reason: "Operation is no longer the latest" };
  }

  // Composer text must still match the original (user hasn't manually edited)
  if (currentComposerText !== op.originalText) {
    return {
      write: false,
      reason: "Composer text has been modified since optimization started",
    };
  }

  return { write: true, reason: "All checks passed" };
}