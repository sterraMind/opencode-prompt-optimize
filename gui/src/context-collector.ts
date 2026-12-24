/**
 * Context collector: reads project files with strict exclusion rules.
 *
 * Only reads AGENTS.md, README*, top-level directory listing, and
 * explicitly mentioned files. Excludes .env*, keys, secrets, credentials.
 */

import { readFile, readdir, stat } from "node:fs/promises";
import { join, basename } from "node:path";
import type { ProjectContext, ContextConfig } from "./types.ts";
import { DEFAULT_CONTEXT_CONFIG, EXCLUDED_PATTERNS } from "./types.ts";

/**
 * Check if a filename matches exclusion patterns.
 */
export function isExcluded(filename: string): boolean {
  return EXCLUDED_PATTERNS.some((pattern) => pattern.test(filename));
}

/**
 * Collect project context for the optimization request.
 *
 * @param projectDir - Absolute path to the project root.
 * @param mentionedFiles - File paths explicitly mentioned with @ in the draft.
 * @param config - Context configuration options.
 * @returns Collected context, truncated to the configured character limit.
 */
export async function collectContext(
  projectDir: string,
  mentionedFiles: string[] = [],
  config: ContextConfig = DEFAULT_CONTEXT_CONFIG,
): Promise<ProjectContext> {
  if (!config.enabled) {
    return { readmes: {}, topLevelEntries: [], mentionedFiles: {} };
  }

  const context: ProjectContext = {
    readmes: {},
    topLevelEntries: [],
    mentionedFiles: {},
  };

  let totalChars = 0;

  // Read AGENTS.md
  const agentsPath = join(projectDir, "AGENTS.md");
  const agentsContent = await safeReadFile(agentsPath);
  if (agentsContent !== null && !isExcluded("AGENTS.md")) {
    context.agentsMd = agentsContent;
    totalChars += agentsContent.length;
  }

  // Read README files
  try {
    const entries = await readdir(projectDir);
    for (const entry of entries) {
      if (totalChars >= config.maxChars) break;

      // Collect top-level entries
      context.topLevelEntries.push(entry);

      // Read README* files
      if (/^README/i.test(entry) && !isExcluded(entry)) {
        const filePath = join(projectDir, entry);
        const content = await safeReadFile(filePath);
        if (content !== null) {
          context.readmes[entry] = content;
          totalChars += content.length;
        }
      }
    }
  } catch {
    // Directory not readable — skip silently
  }

  // Read mentioned files (if enabled and within budget)
  if (config.includeMentions) {
    for (const filePath of mentionedFiles) {
      if (totalChars >= config.maxChars) break;

      const absolutePath = join(projectDir, filePath);
      if (isExcluded(basename(absolutePath))) continue;

      const content = await safeReadFile(absolutePath);
      if (content !== null) {
        context.mentionedFiles[filePath] = content;
        totalChars += content.length;
      }
    }
  }

  return context;
}

/**
 * Format collected context into a string for inclusion in the optimization request.
 */
export function formatContext(context: ProjectContext): string {
  const parts: string[] = [];

  if (context.agentsMd) {
    parts.push(`### AGENTS.md\n${context.agentsMd}`);
  }

  for (const [name, content] of Object.entries(context.readmes)) {
    parts.push(`### ${name}\n${content}`);
  }

  if (context.topLevelEntries.length > 0) {
    parts.push(`### Top-level entries\n${context.topLevelEntries.join(", ")}`);
  }

  for (const [name, content] of Object.entries(context.mentionedFiles)) {
    parts.push(`### Mentioned: ${name}\n${content}`);
  }

  return parts.join("\n\n");
}

// --- internal ---

async function safeReadFile(filePath: string): Promise<string | null> {
  try {
    const s = await stat(filePath);
    if (!s.isFile()) return null;
    // Skip files larger than 32KB to avoid context explosion
    if (s.size > 32 * 1024) return null;
    return await readFile(filePath, "utf-8");
  } catch {
    return null;
  }
}