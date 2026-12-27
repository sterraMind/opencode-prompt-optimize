import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import {
  buildOptimizationRequest,
  parseOptimizedPrompt,
  extractMentions,
  extractExplicitRequirements,
  formatOptimizedPrompt,
  OPTIMIZATION_SYSTEM_PROMPT,
} from "../src/prompt-assembler.ts";
import type { OptimizedPrompt } from "../src/types.ts";

describe("prompt-assembler", () => {
  describe("buildOptimizationRequest", () => {
    it("includes the system prompt and user draft", () => {
      const result = buildOptimizationRequest("Fix the login bug");
      assert.ok(result.includes(OPTIMIZATION_SYSTEM_PROMPT));
      assert.ok(result.includes("Fix the login bug"));
    });

    it("includes context block when provided", () => {
      const result = buildOptimizationRequest("Fix bug", "## Context\nSome context");
      assert.ok(result.includes("Some context"));
    });

    it("omits context block when not provided", () => {
      const result = buildOptimizationRequest("Fix bug");
      assert.ok(!result.includes("## Project Context"));
    });

    it("preserves @-mentions in the draft", () => {
      const draft = "Fix @src/auth.ts and @src/utils.ts";
      const result = buildOptimizationRequest(draft);
      assert.ok(result.includes("@src/auth.ts"));
      assert.ok(result.includes("@src/utils.ts"));
    });

    it("orders sections as system prompt, user draft, recent conversation, project context", () => {
      const result = buildOptimizationRequest(
        "Fix bug",
        "### AGENTS.md\nRules",
        "## Recent Conversation\n\n[user] hi",
      );
      assert.ok(result.startsWith(OPTIMIZATION_SYSTEM_PROMPT));
      const draftIndex = result.indexOf("## User Draft");
      const sessionIndex = result.indexOf("## Recent Conversation");
      const contextIndex = result.indexOf("## Project Context");
      assert.ok(draftIndex > 0, "user draft must be present");
      assert.ok(sessionIndex > draftIndex, "conversation comes after the draft");
      assert.ok(contextIndex > sessionIndex, "project context comes after the conversation");
    });

    it("omits the conversation section when the session block is empty", () => {
      const result = buildOptimizationRequest("Fix bug", "### AGENTS.md\nRules", "");
      assert.ok(result.includes("## Project Context"));
      assert.ok(!result.includes("## Recent Conversation"));
    });

    it("includes the conversation section without project context", () => {
      const result = buildOptimizationRequest("Fix bug", "", "## Recent Conversation\n\n[user] hi");
      assert.ok(result.includes("## Recent Conversation"));
      assert.ok(!result.includes("## Project Context"));
    });

    it("instructs the model to resolve references from the conversation", () => {
      assert.match(OPTIMIZATION_SYSTEM_PROMPT, /Recent Conversation/);
      assert.match(OPTIMIZATION_SYSTEM_PROMPT, /resolve references/i);
    });
  });

  describe("parseOptimizedPrompt", () => {
    it("parses all sections from structured output", () => {
      const raw = `## Goal
Fix the login bug

## Constraints
- Must not break existing tests
- Must use TypeScript

## Deliverables
- Fixed authentication module
- Updated test suite

## Acceptance Criteria
- All tests pass
- No security warnings

## Open Questions
- Should we add rate limiting?`;

      const result = parseOptimizedPrompt(raw);
      assert.equal(result.goal, "Fix the login bug");
      assert.deepEqual(result.constraints, [
        "Must not break existing tests",
        "Must use TypeScript",
      ]);
      assert.deepEqual(result.deliverables, [
        "Fixed authentication module",
        "Updated test suite",
      ]);
      assert.deepEqual(result.acceptanceCriteria, [
        "All tests pass",
        "No security warnings",
      ]);
      assert.deepEqual(result.openQuestions, [
        "Should we add rate limiting?",
      ]);
    });

    it("handles missing sections gracefully", () => {
      const raw = `## Goal
Simple goal

## Constraints
No constraints needed`;

      const result = parseOptimizedPrompt(raw);
      assert.equal(result.goal, "Simple goal");
      assert.deepEqual(result.constraints, ["No constraints needed"]);
      assert.deepEqual(result.deliverables, []);
      assert.deepEqual(result.acceptanceCriteria, []);
      assert.deepEqual(result.openQuestions, []);
    });

    it("handles 'None' in Open Questions", () => {
      const raw = `## Goal
Goal

## Open Questions
None`;

      const result = parseOptimizedPrompt(raw);
      assert.deepEqual(result.openQuestions, []);
    });

    it("returns empty structure for empty input", () => {
      const result = parseOptimizedPrompt("");
      assert.equal(result.goal, "");
      assert.deepEqual(result.constraints, []);
      assert.deepEqual(result.deliverables, []);
      assert.deepEqual(result.acceptanceCriteria, []);
      assert.deepEqual(result.openQuestions, []);
    });
  });

  describe("extractMentions", () => {
    it("extracts @-mentioned file paths", () => {
      const draft = "Check @src/main.ts and @lib/utils.ts for issues";
      const result = extractMentions(draft);
      assert.deepEqual(result.sort(), ["lib/utils.ts", "src/main.ts"]);
    });

    it("returns empty array when no mentions", () => {
      const result = extractMentions("No mentions here");
      assert.deepEqual(result, []);
    });

    it("deduplicates mentions", () => {
      const draft = "See @src/a.ts and also @src/a.ts again";
      const result = extractMentions(draft);
      assert.equal(result.length, 1);
      assert.equal(result[0], "src/a.ts");
    });
  });

  describe("extractExplicitRequirements", () => {
    it("extracts lines with requirement markers", () => {
      const draft = `Some intro text
要求: Must support Node 22
需要: Use TypeScript
Other text
Must: Be fast`;
      const result = extractExplicitRequirements(draft);
      assert.ok(result.length >= 2);
    });

    it("returns empty array when no markers found", () => {
      const result = extractExplicitRequirements("Just some text");
      assert.deepEqual(result, []);
    });
  });

  describe("formatOptimizedPrompt", () => {
    it("formats all sections", () => {
      const prompt: OptimizedPrompt = {
        goal: "Fix bug",
        constraints: ["No breaking changes"],
        deliverables: ["Fixed code"],
        acceptanceCriteria: ["Tests pass"],
        openQuestions: ["Which version?"],
      };
      const result = formatOptimizedPrompt(prompt);
      assert.ok(result.includes("## Goal"));
      assert.ok(result.includes("Fix bug"));
      assert.ok(result.includes("## Constraints"));
      assert.ok(result.includes("No breaking changes"));
      assert.ok(result.includes("## Deliverables"));
      assert.ok(result.includes("Fixed code"));
      assert.ok(result.includes("## Acceptance Criteria"));
      assert.ok(result.includes("Tests pass"));
      assert.ok(result.includes("## Open Questions"));
      assert.ok(result.includes("Which version?"));
    });

    it("omits empty sections", () => {
      const prompt: OptimizedPrompt = {
        goal: "Goal",
        constraints: [],
        deliverables: [],
        acceptanceCriteria: [],
        openQuestions: [],
      };
      const result = formatOptimizedPrompt(prompt);
      assert.ok(result.includes("## Goal"));
      assert.ok(!result.includes("## Constraints"));
      assert.ok(!result.includes("## Deliverables"));
    });

    it("omits 'None' open questions", () => {
      const prompt: OptimizedPrompt = {
        goal: "Goal",
        constraints: [],
        deliverables: [],
        acceptanceCriteria: [],
        openQuestions: ["None"],
      };
      const result = formatOptimizedPrompt(prompt);
      assert.ok(!result.includes("None"));
    });
  });
});