/**
 * Legacy installer for OpenCode Desktop 2.6.5 and earlier, which only scans
 * local folders for GUI plugins. Desktop 2.6.6+ loads the GUI from the server
 * via the package's ./gui-experimental export, so the single `plugins` entry in
 * opencode.json covers both server and Desktop; do not keep a folder copy
 * alongside that entry.
 *
 * Install the built plugin into OpenCode Desktop's plugin directory.
 *
 * Desktop scans these folders for GUI plugins (folder must contain
 * `plugin.toml`):
 *   - `<data>/plugins/<id>/`            <- default target on Windows
 *   - `~/.config/opencode/plugins/<id>/`
 *   - `<config>/plugins-override/<id>/` (overrides a built-in plugin)
 *
 * The project folder stays the source of truth; this script only copies the
 * build output, so re-running it after `pnpm build` updates the installation.
 *
 * Usage:
 *   node scripts/install-plugin.mjs                 # install to the data dir
 *   node scripts/install-plugin.mjs --target <dir>  # explicit target folder
 *   node scripts/install-plugin.mjs --remove        # uninstall
 */
import { cp, mkdir, rm, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const source = join(repo, "gui");
const id = "opencode-prompt-optimizer";

const arg = (name) => {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
};

const defaultTarget = () => {
  // Desktop scans `<data>/plugins/<id>` for GUI plugins. That directory is
  // Desktop-only, so it cannot collide with the server plugin loader, which
  // also reads `~/.config/opencode/plugins`. Use `--target` to override.
  const windowsData =
    process.env.APPDATA !== undefined && process.env.APPDATA !== ""
      ? join(process.env.APPDATA, "rune-opencode.stable", "plugins", id)
      : undefined;
  if (windowsData !== undefined) return windowsData;
  return join(process.env.HOME ?? process.env.USERPROFILE ?? ".", ".config", "opencode", "plugins", id);
};

const target = arg("--target") ?? defaultTarget();

if (arg("--remove")) {
  await rm(target, { recursive: true, force: true });
  console.log(`removed ${target}`);
  process.exit(0);
}

// Dev-only files that must not ship inside the plugin folder: the 16 MiB /
// 512 file scan cap counts everything, and tests are not part of the runtime.
const skip = new Set(["test", "node_modules", "tsconfig.json", "*.tsbuildinfo"]);

const copy = async (from, to) => {
  const entries = await readdirSafe(from);
  for (const entry of entries) {
    if (skip.has(entry) || (entry.endsWith(".tsbuildinfo") && true)) continue;
    const fromPath = join(from, entry);
    const toPath = join(to, entry);
    const info = await stat(fromPath);
    if (info.isDirectory()) {
      await mkdir(toPath, { recursive: true });
      await copy(fromPath, toPath);
    } else {
      await cp(fromPath, toPath);
    }
  }
};

const readdirSafe = async (dir) => {
  const { readdir } = await import("node:fs/promises");
  return readdir(dir);
};

await mkdir(target, { recursive: true });
await copy(source, target);

const manifest = join(target, "plugin.toml");
if (!existsSync(manifest)) {
  console.error(`install failed: ${manifest} is missing`);
  process.exit(1);
}

console.log(`installed ${id} -> ${target}`);
console.log("Restart OpenCode Desktop to load the updated plugin.");