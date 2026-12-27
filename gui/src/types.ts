/**
 * Shared type definitions for the prompt optimizer plugin.
 */

import { DEFAULT_SETTINGS, contextConfigFrom } from "./settings-schema.ts";

/** Structured output from the prompt optimization system prompt. */
export interface OptimizedPrompt {
  /** The user's goal or intent. */
  goal: string;
  /** Constraints the user stated or implied. */
  constraints: string[];
  /** What the model should deliver. */
  deliverables: string[];
  /** How to verify the output meets the requirement. */
  acceptanceCriteria: string[];
  /** Items that need user confirmation before proceeding. */
  openQuestions: string[];
}

/** State of an optimization operation. */
export type OptimizerState =
  | "idle"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";

/** A single optimization operation tracked by the state machine. */
export interface Operation {
  /** Unique operation identifier. */
  id: string;
  /** Current state. */
  state: OptimizerState;
  /** The original composer text before optimization. */
  originalText: string;
  /** Timestamp when the operation started. */
  startedAt: number;
  /** Error message if the operation failed. */
  error?: string;
}

/** Result of a model optimization call. */
export interface OptimizationResult {
  /** Whether the call succeeded. */
  ok: boolean;
  /** The optimized prompt text (present on success). */
  text?: string;
  /** Parsed structured output (present on success). */
  structured?: OptimizedPrompt;
  /** Error message (present on failure). */
  error?: string;
  /**
   * Machine-readable failure reason for localization (present on failure):
   * "no-models" | "no-selection" | "model-unavailable" |
   * "custom-not-configured" | "custom-unavailable" | "timeout" |
   * "cancelled" | "empty-response" | "failed".
   */
  code?: string;
  /** Values interpolated into the localized failure message. */
  details?: { providerId?: string; modelId?: string; message?: string };
}

/** Context collected from the project for inclusion in the optimization prompt. */
export interface ProjectContext {
  /** Content of AGENTS.md if present. */
  agentsMd?: string;
  /** Content of README files. */
  readmes: Record<string, string>;
  /** Top-level directory listing. */
  topLevelEntries: string[];
  /** Files explicitly mentioned with @ in the draft. */
  mentionedFiles: Record<string, string>;
  /** Markdown files read from the configured doc directories, keyed "dir/name". */
  docFiles?: Record<string, string>;
}

/** Configuration for the context collector. */
export interface ContextConfig {
  /** Whether to read project context files. Default: true. */
  enabled: boolean;
  /** Maximum total characters for context. Default: 8000. */
  maxChars: number;
  /** Whether to include @-mentioned files. Default: true. */
  includeMentions: boolean;
  /** Maximum size of a single file in bytes. Default: 32768. */
  maxFileBytes: number;
  /** Project-relative directories whose markdown files are read. Default: ["doc", "docs"]. */
  docDirectories: string[];
  /** Case-insensitive substrings; a file whose name contains one is excluded. */
  excludedKeywords: string[];
}

/** Default context configuration, derived from the settings schema defaults. */
export const DEFAULT_CONTEXT_CONFIG: ContextConfig = contextConfigFrom(DEFAULT_SETTINGS);

/** Model entry from the host's Models service (contract 1.22 shape). */
export interface ModelEntry {
  providerId: string;
  modelId: string;
  name: string;
  providerName?: string;
  integration?: string;
  free: boolean;
  paid: boolean;
}