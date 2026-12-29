/**
 * Context collector: reads project files through the host Workspace service.
 *
 * Desktop GUI plugins run in a sandboxed JavaScript runtime that does not
 * expose `node:fs` or `node:path`. All file access therefore goes through the
 * host's Workspace service (ReadFileAsync, ListDirAsync, StatAsync).
 *
 * Only reads AGENTS.md, README*, top-level directory listing, and
 * explicitly mentioned files. Excludes .env*, keys, secrets, credentials.
 */

import type { ProjectContext, ContextConfig } from "./types.ts";
import { DEFAULT_CONTEXT_CONFIG } from "./types.ts";
import type { OptimizerLogger } from "./debug-log.ts";

/** The subset of the host "Workspace" service used by this module. */
export interface WorkspaceFs {
  ReadFileAsync(path: string): Promise<{ text?: string | null; error?: string | null }>;
  ListDirAsync(path?: string): Promise<Array<{ name: string; path: string; isDir: boolean; size: number }>>;
  StatAsync(path: string): Promise<{ exists: boolean; isDir: boolean; size: number }>;
}

/**
 * Check whether a filename matches an exclusion keyword.
 * Case-insensitive substring match against any keyword; an empty keyword list
 * excludes nothing.
 */
export function isExcluded(
  filename: string,
  keywords: string[] = DEFAULT_CONTEXT_CONFIG.excludedKeywords,
): boolean {
  const lower = filename.toLowerCase();
  return keywords.some(
    (keyword) => keyword !== "" && lower.includes(keyword.toLowerCase()),
  );
}

/**
 * Collect project context for the optimization request.
 *
 * @param projectDir - Absolute path to the project root.
 * @param mentionedFiles - File paths explicitly mentioned with @ in the draft.
 * @param config - Context configuration options.
 * @param workspace - Host Workspace service. Without it no files are read.
 * @param log - Optional debug logger; failures are recorded instead of
 *   being swallowed silently.
 * @returns Collected context, bounded by the configured character limit.
 */
export async function collectContext(
  projectDir: string,
  mentionedFiles: string[] = [],
  config: ContextConfig = DEFAULT_CONTEXT_CONFIG,
  workspace?: WorkspaceFs,
  log?: OptimizerLogger,
): Promise<ProjectContext> {
  if (!config.enabled || workspace === undefined) {
    if (!config.enabled) {
      log?.debug("context.disabled", { projectDir });
    } else {
      log?.warn("context.noWorkspace", { projectDir });
    }
    return { readmes: {}, topLevelEntries: [], mentionedFiles: {} };
  }

  const context: ProjectContext = {
    readmes: {},
    topLevelEntries: [],
    mentionedFiles: {},
    docFiles: {},
  };
  const docFiles: Record<string, string> = context.docFiles ?? {};

  let totalChars = 0;
  const keywords = config.excludedKeywords;
  const maxFileBytes = config.maxFileBytes ?? DEFAULT_CONTEXT_CONFIG.maxFileBytes;

  // Read AGENTS.md
  const agentsPath = joinPath(projectDir, "AGENTS.md");
  const agentsContent = await safeReadFile(workspace, agentsPath, maxFileBytes, log);
  if (agentsContent !== null && !isExcluded("AGENTS.md", keywords)) {
    context.agentsMd = agentsContent;
    totalChars += agentsContent.length;
  }

  // List top-level entries and read README* files
  try {
    const entries = await workspace.ListDirAsync(projectDir);
    for (const entry of entries) {
      const name = entry.name || basename(entry.path);
      context.topLevelEntries.push(name);

      if (totalChars >= config.maxChars) continue;
      if (/^README/i.test(name) && !isExcluded(name, keywords)) {
        // entry.path is relative to the workspace root and accepted directly.
        const filePath = entry.path || joinPath(projectDir, name);
        const content = await safeReadFile(workspace, filePath, maxFileBytes, log);
        if (content !== null) {
          context.readmes[name] = content;
          totalChars += content.length;
        }
      }
    }
  } catch (err) {
    // Directory not readable — record and continue without it.
    log?.warn("context.listDirFailed", {
      projectDir,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // Read markdown files from the configured documentation directories.
  for (const docDir of config.docDirectories) {
    if (totalChars >= config.maxChars) break;
    if (docDir.trim() === "") continue;
    try {
      const entries = await workspace.ListDirAsync(joinPath(projectDir, docDir));
      const names = entries
        .filter((entry) => !entry.isDir && entry.name.toLowerCase().endsWith(".md"))
        .map((entry) => entry.name || basename(entry.path))
        .sort();
      for (const name of names) {
        if (totalChars >= config.maxChars) break;
        if (isExcluded(name, keywords)) continue;
        const filePath = joinPath(joinPath(projectDir, docDir), name);
        const content = await safeReadFile(workspace, filePath, maxFileBytes, log);
        if (content === null) continue;
        docFiles[`${docDir}/${name}`] = content;
        totalChars += content.length;
      }
    } catch (err) {
      // Directory missing or unreadable — record and continue.
      log?.debug("context.docDirSkipped", {
        docDir,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Read mentioned files (if enabled and within budget)
  if (config.includeMentions) {
    for (const filePath of mentionedFiles) {
      if (totalChars >= config.maxChars) break;

      const targetPath = joinPath(projectDir, filePath);
      if (isExcluded(basename(targetPath), keywords)) continue;

      const content = await safeReadFile(workspace, targetPath, maxFileBytes, log);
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

  if (context.docFiles !== undefined) {
    for (const [name, content] of Object.entries(context.docFiles)) {
      parts.push(`### ${name}\n${content}`);
    }
  }

  for (const [name, content] of Object.entries(context.mentionedFiles)) {
    parts.push(`### Mentioned: ${name}\n${content}`);
  }

  return parts.join("\n\n");
}

// --- internal ---

async function safeReadFile(
  workspace: WorkspaceFs,
  filePath: string,
  maxFileBytes: number,
  log?: OptimizerLogger,
): Promise<string | null> {
  try {
    const info = await workspace.StatAsync(filePath);
    if (!info.exists || info.isDir) {
      log?.debug("context.fileSkipped", { path: filePath, reason: "missing" });
      return null;
    }
    if (info.size > maxFileBytes) {
      log?.debug("context.fileSkipped", {
        path: filePath,
        reason: "tooLarge",
        size: info.size,
        maxFileBytes,
      });
      return null;
    }
    const result = await workspace.ReadFileAsync(filePath);
    if (typeof result?.text !== "string") {
      log?.debug("context.fileSkipped", { path: filePath, reason: "empty" });
      return null;
    }
    return result.text;
  } catch (err) {
    log?.warn("context.readFileFailed", {
      path: filePath,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

function joinPath(dir: string, name: string): string {
  const base = dir.replace(/[\\/]+$/, "");
  const suffix = name.replace(/^[\\/]+/, "");
  return base === "" ? suffix : `${base}/${suffix}`;
}

function basename(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}
