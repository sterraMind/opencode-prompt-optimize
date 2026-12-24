/**
 * OpenCode Desktop GUI Plugin — Prompt Optimizer
 *
 * Entry point: registers a composer pill (button) and a command
 * that optimize the user's draft prompt using a configured model.
 */

import {
  buildOptimizationRequest,
  parseOptimizedPrompt,
  formatOptimizedPrompt,
} from "./src/prompt-assembler.js";
import { collectContext, formatContext } from "./src/context-collector.js";
import { createOperation, transition, UndoStack, isLatestOperation } from "./src/state-machine.js";
import { ModelAdapter } from "./src/model-adapter.js";
import type { Operation, ContextConfig } from "./src/types.js";

// --- Host API type declarations (provided by the OpenCode Desktop runtime) ---

declare global {
  /** The plugin context provided by the OpenCode Desktop host. */
  var __PLUGIN_CONTEXT__: PluginContext | undefined;
}

interface PluginContext {
  AddComposerPill(spec: ComposerPillSpec): void;
  AddCommand(spec: CommandSpec): void;
  GetService(name: string): any;
}

interface ComposerPillSpec {
  id: string;
  order: number;
  show(props: ComposerPillProps): ComposerPillView | null;
  run?(props: ComposerPillProps): void;
}

interface ComposerPillProps {
  sessionId: string;
  directory: string;
}

interface ComposerPillView {
  label: string;
  icon?: string;
  tone?: "default" | "primary" | "danger";
  title?: string;
  rows?: string[];
}

interface CommandSpec {
  id: string;
  title: string;
  description?: string;
  group?: string;
  run?(input?: string): void | Promise<void>;
}

interface ComposerService {
  Text(): string;
  SetText(text: string): void;
  Directory(): string;
  Model(): { providerId: string; modelId: string } | null;
}

interface ModelsService {
  List(): Array<{ id: string; providerId: string; label?: string }>;
}

// --- Plugin state ---

const undoStack = new UndoStack();
let latestOpId: string | null = null;
let modelAdapter: ModelAdapter | null = null;

/**
 * Get the host services, with fallback for testing.
 */
function getHostService<T>(name: string): T | null {
  if (typeof __PLUGIN_CONTEXT__ !== "undefined") {
    return __PLUGIN_CONTEXT__.GetService(name) as T | null;
  }
  return null;
}

/**
 * Initialize the plugin. Called by the OpenCode Desktop host.
 */
export function init(ctx: PluginContext): void {
  // Store context for later use
  globalThis.__PLUGIN_CONTEXT__ = ctx;

  // Initialize model adapter
  const modelsService = ctx.GetService("Models") as ModelsService | null;
  if (modelsService) {
    modelAdapter = new ModelAdapter({
      List: async () => modelsService.List(),
      Complete: async (opts) => {
        // Use the host's completion endpoint
        const completionService = ctx.GetService("Completion");
        if (!completionService) {
          throw new Error("Host completion service not available");
        }
        return completionService.Complete(opts);
      },
    });
  }

  // Register the composer pill (button above the input)
  ctx.AddComposerPill({
    id: "prompt-optimizer",
    order: 10,
    show(props: ComposerPillProps): ComposerPillView {
      return {
        label: "Optimize Prompt",
        icon: "✨",
        tone: "primary",
        title: "Optimize your prompt with AI",
      };
    },
    run(props: ComposerPillProps): void {
      void handleOptimize(props);
    },
  });

  // Register the command (also accessible from command palette)
  ctx.AddCommand({
    id: "optimize-prompt",
    title: "Optimize Prompt",
    description: "Rewrite the current draft into a structured prompt",
    group: "AI",
    run(): void {
      const composerService = ctx.GetService("Composer") as ComposerService | null;
      if (!composerService) {
        console.error("[prompt-optimizer] Composer service not available");
        return;
      }
      const directory = composerService.Directory();
      void handleOptimize({ sessionId: "", directory });
    },
  });
}

/**
 * Main optimization handler.
 */
async function handleOptimize(props: ComposerPillProps): Promise<void> {
  const composerService = getHostService<ComposerService>("Composer");
  if (!composerService) {
    console.error("[prompt-optimizer] Composer service not available");
    return;
  }

  const originalText = composerService.Text();
  if (!originalText.trim()) {
    return; // Empty draft — do nothing
  }

  // Create operation and update state
  const op = createOperation(originalText);
  latestOpId = op.id;

  try {
    // Collect project context
    const mentionedFiles = extractMentionsFromDraft(originalText);
    const context = await collectContext(props.directory, mentionedFiles);
    const contextBlock = formatContext(context);

    // Build the optimization request
    const request = buildOptimizationRequest(originalText, contextBlock || undefined);

    // Get the optimized prompt from the model
    if (!modelAdapter) {
      throw new Error("Model adapter not initialized");
    }

    const result = await modelAdapter.optimize(
      "You are a prompt optimization assistant. Rewrite the user's draft into a clear, structured prompt.",
      request,
    );

    if (!result.ok || !result.text) {
      throw new Error(result.error ?? "Model returned empty response");
    }

    // Check if this operation is still the latest
    if (!isLatestOperation(op.id, latestOpId)) {
      return; // Stale operation — discard
    }

    // Mark as succeeded and push to undo stack
    const succeeded = transition(op, "succeeded");
    if (succeeded) {
      undoStack.push(succeeded);
    }

    // Write back the optimized text
    composerService.SetText(result.text);

  } catch (err) {
    // Mark as failed
    const message = err instanceof Error ? err.message : String(err);
    transition(op, "failed", message);
    console.error("[prompt-optimizer] Optimization failed:", message);
  }
}

/**
 * Extract @-mentioned files from the draft.
 */
function extractMentionsFromDraft(draft: string): string[] {
  const regex = /@([\w./_-]+)/g;
  const mentions = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = regex.exec(draft)) !== null) {
    mentions.add(match[1]);
  }
  return [...mentions];
}

/**
 * Undo the last optimization.
 */
export function undoOptimization(): string | null {
  return undoStack.pop();
}

// Auto-init when loaded by the host
if (typeof __PLUGIN_CONTEXT__ !== "undefined") {
  init(__PLUGIN_CONTEXT__);
}