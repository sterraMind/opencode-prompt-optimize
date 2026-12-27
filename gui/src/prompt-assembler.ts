/**
 * Prompt assembler: builds the optimization request and parses structured output.
 *
 * Pure functions — no I/O, no side effects.
 */

import type { OptimizedPrompt } from "./types.ts";

/** The system prompt sent to the model for optimization. */
export const OPTIMIZATION_SYSTEM_PROMPT = `You are a prompt optimization assistant. Your task is to rewrite the user's draft prompt into a structured, clear, and actionable prompt.

Rules:
1. Preserve the user's original intent and explicit requirements exactly.
2. Preserve all @-mentions and file references.
3. Do NOT invent project facts, file paths, or technical details not present in the draft or provided context.
4. If information is insufficient, list the missing items under "Open Questions" instead of guessing.
5. When a Recent Conversation section is present, resolve references in the draft (such as "the error above", "do the same", or pronouns) using it, and write the rewritten prompt so it is understandable on its own without the conversation.
6. Output in the exact structure below.

Output format:
## Goal
<one sentence describing the user's goal>

## Constraints
<bullet list of constraints the user stated or implied>

## Deliverables
<bullet list of what the model should produce>

## Acceptance Criteria
<bullet list of how to verify the output is correct>

## Open Questions
<bullet list of items needing user confirmation, or "None" if none>`;

/**
 * Build the full optimization request from the user draft, the recent
 * conversation block, and the optional project context block.
 *
 * Section order: system prompt, `## User Draft`, `## Recent Conversation`
 * (when present), `## Project Context` (when present).
 */
export function buildOptimizationRequest(
  draft: string,
  contextBlock = "",
  sessionBlock = "",
): string {
  const parts: string[] = [];
  parts.push(OPTIMIZATION_SYSTEM_PROMPT);
  parts.push("---");
  parts.push("## User Draft\n" + draft.trim());
  const session = sessionBlock.trim();
  if (session !== "") {
    parts.push("---");
    parts.push(session);
  }
  if (contextBlock) {
    parts.push("---");
    parts.push("## Project Context");
    parts.push(contextBlock);
  }
  return parts.join("\n\n");
}

/**
 * Parse the model's structured output into an OptimizedPrompt object.
 * Handles the expected markdown structure and gracefully handles missing sections.
 */
export function parseOptimizedPrompt(raw: string): OptimizedPrompt {
  const sections = splitSections(raw);

  return {
    goal: sections.get("Goal") ?? "",
    constraints: parseBulletList(sections.get("Constraints") ?? ""),
    deliverables: parseBulletList(sections.get("Deliverables") ?? ""),
    acceptanceCriteria: parseBulletList(sections.get("Acceptance Criteria") ?? ""),
    openQuestions: parseBulletList(sections.get("Open Questions") ?? ""),
  };
}

/**
 * Extract @-mentions from a draft string.
 * Returns unique file paths or identifiers mentioned with @.
 */
export function extractMentions(draft: string): string[] {
  const regex = /@([\w./_-]+)/g;
  const mentions = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = regex.exec(draft)) !== null) {
    mentions.add(match[1]);
  }
  return [...mentions];
}

/**
 * Extract explicit requirements from the draft (lines starting with markers
 * like "要求:", "Need:", "Must:", etc.).
 */
export function extractExplicitRequirements(draft: string): string[] {
  const markers = /^(?:要求|需要|must|need|should|shall|要求是)\s*[:：]\s*/i;
  const lines = draft.split("\n");
  const results: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    const match = markers.exec(trimmed);
    if (match) {
      results.push(trimmed.slice(match[0].length).trim());
    }
  }
  return results;
}

/**
 * Format an OptimizedPrompt back into markdown for display in the composer.
 */
export function formatOptimizedPrompt(prompt: OptimizedPrompt): string {
  const parts: string[] = [];
  if (prompt.goal) {
    parts.push(`## Goal\n${prompt.goal}`);
  }
  if (prompt.constraints.length > 0) {
    parts.push(`## Constraints\n${prompt.constraints.map((c) => `- ${c}`).join("\n")}`);
  }
  if (prompt.deliverables.length > 0) {
    parts.push(`## Deliverables\n${prompt.deliverables.map((d) => `- ${d}`).join("\n")}`);
  }
  if (prompt.acceptanceCriteria.length > 0) {
    parts.push(`## Acceptance Criteria\n${prompt.acceptanceCriteria.map((a) => `- ${a}`).join("\n")}`);
  }
  if (prompt.openQuestions.length > 0 && !prompt.openQuestions.some((q) => q === "None")) {
    parts.push(`## Open Questions\n${prompt.openQuestions.map((q) => `- ${q}`).join("\n")}`);
  }
  return parts.join("\n\n");
}

// --- internal helpers ---

function splitSections(raw: string): Map<string, string> {
  const result = new Map<string, string>();
  const lines = raw.split("\n");
  let currentKey: string | null = null;
  let currentLines: string[] = [];

  for (const line of lines) {
    const headerMatch = /^##\s+(.+)$/.exec(line);
    if (headerMatch) {
      if (currentKey !== null) {
        result.set(currentKey, currentLines.join("\n").trim());
      }
      currentKey = headerMatch[1].trim();
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }
  if (currentKey !== null) {
    result.set(currentKey, currentLines.join("\n").trim());
  }
  return result;
}

function parseBulletList(text: string): string[] {
  if (!text || text.trim() === "None" || text.trim() === "无") {
    return [];
  }
  return text
    .split("\n")
    .map((line) => line.replace(/^[-*]\s*/, "").trim())
    .filter((line) => line.length > 0);
}