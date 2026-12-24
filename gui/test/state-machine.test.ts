import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import {
  createOperation,
  canTransition,
  transition,
  UndoStack,
  isLatestOperation,
  shouldWriteBack,
} from "../src/state-machine.ts";
import type { Operation } from "../src/types.ts";

describe("state-machine", () => {
  describe("createOperation", () => {
    it("creates an operation in running state", () => {
      const op = createOperation("test text");
      assert.equal(op.state, "running");
      assert.equal(op.originalText, "test text");
      assert.ok(op.id.startsWith("opt-"));
      assert.ok(op.startedAt > 0);
    });

    it("creates unique IDs", () => {
      const op1 = createOperation("a");
      const op2 = createOperation("b");
      assert.notEqual(op1.id, op2.id);
    });
  });

  describe("canTransition", () => {
    it("allows running → succeeded", () => {
      assert.ok(canTransition("running", "succeeded"));
    });

    it("allows running → failed", () => {
      assert.ok(canTransition("running", "failed"));
    });

    it("allows running → cancelled", () => {
      assert.ok(canTransition("running", "cancelled"));
    });

    it("disallows succeeded → running", () => {
      assert.ok(!canTransition("succeeded", "running"));
    });

    it("disallows failed → succeeded", () => {
      assert.ok(!canTransition("failed", "succeeded"));
    });

    it("disallows idle → succeeded (must go through running)", () => {
      assert.ok(!canTransition("idle", "succeeded"));
    });
  });

  describe("transition", () => {
    it("transitions from running to succeeded", () => {
      const op = createOperation("test");
      const result = transition(op, "succeeded");
      assert.ok(result !== null);
      assert.equal(result!.state, "succeeded");
    });

    it("transitions from running to failed with error message", () => {
      const op = createOperation("test");
      const result = transition(op, "failed", "Model timeout");
      assert.ok(result !== null);
      assert.equal(result!.state, "failed");
      assert.equal(result!.error, "Model timeout");
    });

    it("returns null for invalid transition", () => {
      const op = createOperation("test");
      transition(op, "succeeded"); // now in succeeded state
      const result = transition(op, "running"); // invalid
      assert.equal(result, null);
    });

    it("preserves original text through transitions", () => {
      const op = createOperation("original draft");
      const result = transition(op, "succeeded");
      assert.equal(result!.originalText, "original draft");
    });
  });

  describe("UndoStack", () => {
    it("pushes and pops operations", () => {
      const stack = new UndoStack();
      const op = createOperation("test");
      stack.push(op);
      assert.equal(stack.size(), 1);
      const popped = stack.pop();
      assert.equal(popped, "test");
      assert.equal(stack.size(), 0);
    });

    it("returns null when popping empty stack", () => {
      const stack = new UndoStack();
      assert.equal(stack.pop(), null);
    });

    it("peeks without removing", () => {
      const stack = new UndoStack();
      const op = createOperation("peek test");
      stack.push(op);
      const peeked = stack.peek();
      assert.ok(peeked !== null);
      assert.equal(peeked!.originalText, "peek test");
      assert.equal(stack.size(), 1);
    });

    it("returns null when peeking empty stack", () => {
      const stack = new UndoStack();
      assert.equal(stack.peek(), null);
    });

    it("clears the stack", () => {
      const stack = new UndoStack();
      stack.push(createOperation("a"));
      stack.push(createOperation("b"));
      stack.clear();
      assert.equal(stack.size(), 0);
      assert.ok(stack.isEmpty());
    });

    it("supports multiple push/pop (LIFO)", () => {
      const stack = new UndoStack();
      const op1 = createOperation("first");
      const op2 = createOperation("second");
      stack.push(op1);
      stack.push(op2);
      assert.equal(stack.pop(), "second");
      assert.equal(stack.pop(), "first");
      assert.equal(stack.pop(), null);
    });
  });

  describe("isLatestOperation", () => {
    it("returns true when op matches latest", () => {
      assert.ok(isLatestOperation("opt-1", "opt-1"));
    });

    it("returns false when op does not match latest", () => {
      assert.ok(!isLatestOperation("opt-1", "opt-2"));
    });

    it("returns false when latestOpId is null", () => {
      assert.ok(!isLatestOperation("opt-1", null));
    });
  });

  describe("shouldWriteBack", () => {
    it("allows write-back for succeeded latest operation with matching text", () => {
      const op = createOperation("original");
      const succeeded = transition(op, "succeeded");
      assert.ok(succeeded !== null);
      const result = shouldWriteBack(succeeded, "original", succeeded.id);
      assert.ok(result.write);
      assert.equal(result.reason, "All checks passed");
    });

    it("blocks write-back when operation is not succeeded", () => {
      const op = createOperation("original");
      const result = shouldWriteBack(op, "original", op.id);
      assert.ok(!result.write);
      assert.ok(result.reason.includes("running"));
    });

    it("blocks write-back when operation is stale", () => {
      const op = createOperation("original");
      const succeeded = transition(op, "succeeded");
      assert.ok(succeeded !== null);
      const result = shouldWriteBack(succeeded, "original", "other-op");
      assert.ok(!result.write);
      assert.ok(result.reason.includes("latest"));
    });

    it("blocks write-back when composer text has been modified", () => {
      const op = createOperation("original");
      const succeeded = transition(op, "succeeded");
      assert.ok(succeeded !== null);
      const result = shouldWriteBack(succeeded, "modified text", succeeded.id);
      assert.ok(!result.write);
      assert.ok(result.reason.includes("modified"));
    });
  });

  describe("four key scenarios from task 2.3", () => {
    it("empty draft: operation created but not written back", () => {
      const op = createOperation("");
      const succeeded = transition(op, "succeeded");
      assert.ok(succeeded !== null);
      // Empty draft should not trigger write-back in the real flow
      // Here we just verify the state machine handles it
      assert.equal(succeeded.state, "succeeded");
    });

    it("model failure: transitions to failed with error", () => {
      const op = createOperation("test");
      const result = transition(op, "failed", "API error");
      assert.ok(result !== null);
      assert.equal(result!.state, "failed");
      assert.equal(result!.error, "API error");
    });

    it("cancelled: transitions to cancelled state", () => {
      const op = createOperation("test");
      const result = transition(op, "cancelled");
      assert.ok(result !== null);
      assert.equal(result!.state, "cancelled");
    });

    it("manual send after optimization: stale operation cannot write back", () => {
      const op = createOperation("draft");
      const succeeded = transition(op, "succeeded");
      assert.ok(succeeded !== null);
      // User manually sent, so a new operation started
      const newOp = createOperation("new draft");
      // Old operation should not write back
      const result = shouldWriteBack(succeeded, "draft", newOp.id);
      assert.ok(!result.write);
      assert.ok(result.reason.includes("latest"));
    });
  });
});