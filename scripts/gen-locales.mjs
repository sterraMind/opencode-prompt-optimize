/**
 * Regenerate `gui/locales/<id>.json` from the message maps in `gui/src/i18n.ts`.
 *
 * The maps are the single source of truth; the JSON catalogs are what the host
 * I18n service reads. `gui/test/i18n.test.ts` fails when they drift apart.
 *
 * Usage: node scripts/gen-locales.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const { MESSAGES_EN, MESSAGES_ZH } = await import(
  pathToFileURL(join(repo, "gui/src/i18n.ts")).href
);

const catalogs = { en: MESSAGES_EN, zh: MESSAGES_ZH };
const outDir = join(repo, "gui", "locales");
mkdirSync(outDir, { recursive: true });

const sorted = (source) =>
  Object.fromEntries(Object.entries(source).sort(([a], [b]) => a.localeCompare(b)));

for (const [id, source] of Object.entries(catalogs)) {
  writeFileSync(join(outDir, `${id}.json`), `${JSON.stringify(sorted(source), null, 2)}\n`);
}

const enKeys = Object.keys(MESSAGES_EN);
const zhKeys = Object.keys(MESSAGES_ZH);
const missing = enKeys.filter((key) => !zhKeys.includes(key));
const extra = zhKeys.filter((key) => !enKeys.includes(key));
console.log(`en=${enKeys.length} zh=${zhKeys.length} missingInZh=${missing.length}`);
if (missing.length > 0 || extra.length > 0) {
  console.error(`missing in zh: ${missing.join(", ")}; extra in zh: ${extra.join(", ")}`);
  process.exit(1);
}