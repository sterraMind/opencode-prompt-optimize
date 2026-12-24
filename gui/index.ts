/**
 * OpenCode server plugin entry — Prompt Optimizer (cross-surface).
 *
 * Loaded by the core server (role "server", entry convention: "server" -> "index",
 * extension resolved from .ts by Bun/Node loaders). Registers the /optimize
 * command once, so TUI, Web and Desktop all see it through /api/command.
 *
 * The optimization call goes through ctx.experimental.generate.text with no
 * model override (the host picks the default chat model). The optimized prompt
 * is submitted back into the invoking session via ctx.session.prompt using the
 * invocation's own delivery mode, so /optimize behaves identically whether it
 * was typed in the TUI or a web/desktop composer.
 */

import {
  buildOptimizationRequest,
  parseOptimizedPrompt,
  formatOptimizedPrompt,
} from "./src/prompt-assembler.ts";

/** Minimal structural types mirroring the promise-plugin command domain. */
interface OptimizeInvocation {
  sessionID: string;
  prompt: { text: string; files?: unknown[]; agents?: unknown; skills?: unknown };
  delivery: unknown;
}

interface CommandEditor {
  add(definition: {
    name: string;
    description?: string;
    execute: (input: OptimizeInvocation) => Promise<void>;
  }): void;
}

interface PluginContext {
  command: {
    transform: (callback: (editor: CommandEditor) => void) => Promise<unknown>;
  };
  experimental: {
    generate: {
      text: (input: { prompt: string; model?: never }) => Promise<{ text: string }>;
    };
  };
  session: {
    prompt: (input: {
      text: string;
      sessionID: string;
      delivery?: unknown;
      files?: unknown;
    }) => Promise<unknown>;
  };
}

export default {
  id: "opencode-prompt-optimizer",
  setup: async (ctx: PluginContext) => {
    await ctx.command.transform((editor) =>
      editor.add({
        name: "optimize",
        description: "Rewrite the draft prompt into a structured, actionable prompt",
        execute: async (input) => {
          const draft = (input.prompt?.text ?? "").trim();
          if (!draft) {
            throw new Error("/optimize needs <prompt>. Usage: /optimize <draft prompt to optimize>");
          }

          const request = buildOptimizationRequest(draft);
          const result = await ctx.experimental.generate.text({ prompt: request });
          const optimized = parseOptimizedPrompt(result.text);
          const text = formatOptimizedPrompt(optimized);

          await ctx.session.prompt({
            ...input.prompt,
            sessionID: input.sessionID,
            text,
            delivery: input.delivery,
          });
        },
      }),
    );
  },
};
