/**
 * OpenCode server plugin entry — Prompt Optimizer (Web and TUI).
 *
 * Loaded by the core server (role "server", entry convention: "server" -> "index",
 * extension resolved from .ts by Bun/Node loaders). Registers the /optimize
 * command once, so Web and TUI both see it through /api/command.
 *
 * The optimization call goes through ctx.experimental.generate.text with an
 * optional model override (ctx.options.model = "providerID/modelId"). The
 * optimized prompt is written back to the invoking session with resume:false,
 * so the result is visible without starting an agent automatically.
 */

import { readFile, readdir, stat } from "node:fs/promises";
import { join, basename } from "node:path";
import {
  buildOptimizationRequest,
  parseOptimizedPrompt,
  formatOptimizedPrompt,
  extractMentions,
} from "./src/prompt-assembler.ts";
import { configFromOptions, parseModelRef } from "./src/model-config.ts";
import { DEFAULT_CONTEXT_CONFIG, EXCLUDED_PATTERNS } from "./src/types.ts";

/** Minimal structural types mirroring the V2 server plugin command domain. */
interface OptimizeInvocation {
  sessionID: string;
  prompt: {
    text: string;
    files?: unknown[];
    agents?: unknown;
    skills?: unknown;
  };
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
  options?: Record<string, unknown>;
  location?: { directory?: string };
  command: {
    transform: (callback: (editor: CommandEditor) => void) => Promise<unknown>;
  };
  experimental: {
    generate: {
      text: (input: {
        prompt: string;
        model?: { providerID: string; id: string };
      }) => Promise<{ text: string }>;
    };
  };
  session: {
    get: (input: { sessionID: string }) => Promise<{
      location?: { directory?: string };
    }>;
    prompt: (input: {
      text: string;
      sessionID: string;
      delivery?: unknown;
      files?: unknown;
      resume?: boolean;
      metadata?: Record<string, unknown>;
    }) => Promise<unknown>;
  };
}

const MAX_FILE_BYTES = 32 * 1024;

function isExcluded(filename: string): boolean {
  return EXCLUDED_PATTERNS.some((pattern) => pattern.test(filename));
}

async function safeRead(filePath: string): Promise<string | null> {
  try {
    const info = await stat(filePath);
    if (!info.isFile() || info.size > MAX_FILE_BYTES) return null;
    return await readFile(filePath, "utf8");
  } catch {
    return null;
  }
}

/**
 * Collect project structure, instruction files and architecture docs from the
 * local workspace. Excludes keys, secrets and credentials; bounded by maxChars.
 */
export async function collectServerContext(
  projectDir: string,
  mentionedFiles: string[] = [],
): Promise<string> {
  const config = DEFAULT_CONTEXT_CONFIG;
  if (!config.enabled) return "";
  const parts: string[] = [];
  let budget = config.maxChars;

  const agents = await safeRead(join(projectDir, "AGENTS.md"));
  if (agents !== null) {
    parts.push(`### AGENTS.md\n${agents}`);
    budget -= agents.length;
  }

  let entries: string[] = [];
  try {
    entries = (await readdir(projectDir, { withFileTypes: true }))
      .map((entry) => entry.name)
      .sort();
  } catch {
    // Unreadable directory: skip structure and READMEs.
  }
  if (entries.length > 0) {
    parts.push(`### Top-level entries\n${entries.join(", ")}`);
  }

  for (const name of entries) {
    if (budget <= 0) break;
    if (!/^README/i.test(name) || isExcluded(name)) continue;
    const content = await safeRead(join(projectDir, name));
    if (content === null) continue;
    parts.push(`### ${name}\n${content}`);
    budget -= content.length;
  }

  // Architecture and design docs live in doc/ or docs/.
  for (const dirName of ["doc", "docs"]) {
    if (budget <= 0) break;
    let docs: string[] = [];
    try {
      docs = (await readdir(join(projectDir, dirName)))
        .filter((name) => name.toLowerCase().endsWith(".md"))
        .sort();
    } catch {
      continue;
    }
    for (const name of docs) {
      if (budget <= 0) break;
      if (isExcluded(name)) continue;
      const content = await safeRead(join(projectDir, dirName, name));
      if (content === null) continue;
      const slice = content.slice(0, Math.max(0, budget));
      parts.push(`### ${dirName}/${name}\n${slice}`);
      budget -= slice.length;
    }
  }

  if (config.includeMentions) {
    for (const file of mentionedFiles) {
      if (budget <= 0) break;
      if (isExcluded(basename(file))) continue;
      const content = await safeRead(join(projectDir, file));
      if (content === null) continue;
      const slice = content.slice(0, Math.max(0, budget));
      parts.push(`### Mentioned: ${file}\n${slice}`);
      budget -= slice.length;
    }
  }

  return parts.join("\n\n");
}

/** Parse a command invocation and build the final prompt text. */
export async function buildOptimizedText(
  draft: string,
  projectDir: string,
  options?: Record<string, unknown>,
  extraMentions: string[] = [],
): Promise<{ text: string; model?: { providerID: string; id: string } }> {
  const mentions = [...extractMentions(draft), ...extraMentions];
  const context = await collectServerContext(projectDir, mentions);
  const request = buildOptimizationRequest(draft, context || undefined);
  const config = configFromOptions(options);
  const modelRef =
    config.mode === "custom"
      ? parseModelRef(config.customModel)
      : parseModelRef(options?.model);
  const model = modelRef
    ? { providerID: modelRef.providerId, id: modelRef.modelId }
    : undefined;
  if (config.mode === "custom" && model === undefined) {
    throw new Error(
      "Prompt optimizer custom model is invalid. Set plugin option \"model\" to \"providerID/modelID\" in opencode.json.",
    );
  }
  return { text: request, model };
}

/** Keep structured output when parsed; fall back to raw text on unknown format. */
export function renderOptimizedResult(raw: string): string {
  const sections = parseOptimizedPrompt(raw);
  const formatted = formatOptimizedPrompt(sections);
  return formatted !== "" ? formatted : raw.trim();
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

          const session = await ctx.session.get({ sessionID: input.sessionID });
          const projectDir =
            session.location?.directory ?? ctx.location?.directory ?? process.cwd();
          const fileMentions = Array.isArray(input.prompt?.files)
            ? input.prompt.files
                .map((file) => {
                  const record = file as { path?: unknown };
                  return typeof record?.path === "string" ? record.path : "";
                })
                .filter((path) => path !== "")
            : [];
          const { text: request, model } = await buildOptimizedText(
            draft,
            projectDir,
            ctx.options,
            fileMentions,
          );
          const result = await ctx.experimental.generate.text({
            ...(model !== undefined ? { model } : {}),
            prompt: request,
          });
          const optimized = renderOptimizedResult(result.text);

          await ctx.session.prompt({
            ...input.prompt,
            sessionID: input.sessionID,
            text: optimized,
            delivery: input.delivery,
            resume: false,
            metadata: { "opencode-prompt-optimizer": true },
          });
        },
      }),
    );
  },
};
