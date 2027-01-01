/**
 * Wiring tests for the GUI signal attachment (contract 1.22).
 *
 * `gui/init.ts` cannot be imported here because it imports the host-supplied
 * `@opencode/plugin` module at runtime. Instead these tests cover
 * `attachSignal` from `src/host-signals.ts` — the exact function init.ts
 * uses to wire `Composer.TextChanged` / `Composer.Submitted` — plus a
 * source-level assertion that init.ts routes its signals through it.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { attachSignal } from "../src/host-signals.ts";

describe("attachSignal (contract 1.22 Signal wiring)", () => {
  it("uses .Connect when available (contract 1.22 Signal)", () => {
    const attached: Array<(...args: unknown[]) => void> = [];
    let disconnects = 0;
    const signal = {
      Connect(callback: (...args: unknown[]) => void) {
        attached.push(callback);
        return { Disconnect: () => disconnects++ };
      },
    };
    const listener = () => {};
    const detach = attachSignal(signal, listener);

    assert.equal(attached.length, 1);
    assert.equal(attached[0], listener);
    detach();
    assert.equal(disconnects, 1, "detach must call Connection.Disconnect");
  });

  it("prefers .Connect over .subscribe/.on when several exist", () => {
    const calls: string[] = [];
    const signal = {
      Connect(callback: () => void) {
        calls.push("connect");
        callback();
      },
      subscribe() {
        calls.push("subscribe");
      },
      on() {
        calls.push("on");
      },
    };
    attachSignal(signal, () => {});
    assert.deepEqual(calls, ["connect"], "only .Connect may be used");
  });

  it("falls back to .subscribe when .Connect is missing", () => {
    let attached: (() => void) | null = null;
    const detach = attachSignal(
      {
        subscribe(callback: () => void) {
          attached = callback;
        },
      },
      () => {},
    );
    assert.equal(typeof attached, "function");
    // No Connection object returned -> detach is a harmless no-op.
    assert.doesNotThrow(() => detach());
  });

  it("falls back to .on when .Connect and .subscribe are missing", () => {
    let attached: (() => void) | null = null;
    attachSignal(
      {
        on(callback: () => void) {
          attached = callback;
        },
      },
      () => {},
    );
    assert.equal(typeof attached, "function");
  });

  it("tolerates null/undefined signals and unknown shapes", () => {
    assert.doesNotThrow(() => attachSignal(null, () => {})());
    assert.doesNotThrow(() => attachSignal(undefined, () => {})());
    assert.doesNotThrow(() => attachSignal({}, () => {})());
  });

  it("invokes the fired callback with the signal arguments", () => {
    let attached: ((...args: unknown[]) => void) | null = null;
    attachSignal(
      {
        Connect(callback: (...args: unknown[]) => void) {
          attached = callback;
          return undefined;
        },
      },
      (text: string) => {
        assert.equal(text, "hello");
      },
    );
    attached?.("hello");
  });
});

describe("init.ts signal wiring (source inspection)", () => {
  const initSource = readFileSync(
    fileURLToPath(new URL("../init.ts", import.meta.url)),
    "utf8",
  );

  it("wires Composer.TextChanged and Composer.Submitted through attachSignal", () => {
    assert.match(
      initSource,
      /attachSignal\(composer\.TextChanged,\s*\(\)\s*=>\s*controller\.onComposerTextChanged\(\)\)/,
      "Composer.TextChanged must be wired via attachSignal to onComposerTextChanged",
    );
    assert.match(
      initSource,
      /attachSignal\(composer\.Submitted,\s*\(\)\s*=>\s*controller\.onSubmitted\(\)\)/,
      "Composer.Submitted must be wired via attachSignal to onSubmitted",
    );
  });

  it("no longer probes for .subscribe/.on directly in init.ts", () => {
    assert.ok(
      !/subscribeSignal/.test(initSource),
      "the old subscribeSignal helper must be gone",
    );
    assert.ok(
      !/signal\.subscribe/.test(initSource),
      "init.ts must not probe .subscribe itself; host-signals.ts owns the fallbacks",
    );
  });

  it("hides the pill when Composer.Active() is false", () => {
    assert.match(
      initSource,
      /composer\.Active\(\)\s*===\s*false/,
      "show() must return null when Composer.Active() is false",
    );
  });

  it("shows Toast.Error on failure and on empty-draft start", () => {
    assert.match(initSource, /toastError\(t\("toast\.failedTitle"\),\s*localizeError\(result\)\)/);
    assert.match(
      initSource,
      /toastError\(t\("toast\.emptyDraftTitle"\),\s*t\("toast\.emptyDraftDescription"\)\)/,
    );
  });

  it("localizes every user-facing string through the I18n service", () => {
    assert.match(initSource, /ctx\.GetService<I18nService>\("I18n"\)/);
    assert.match(initSource, /createTranslator\(i18n\)/);
    // No hard-coded English UI copy left in the window half.
    assert.ok(
      !/"(Optimize Prompt|Optimization failed|Use a custom model|Custom model)"/.test(initSource),
      "hard-coded UI strings must move to the catalogs",
    );
    // Language changes must re-register the specs that baked their copy in.
    assert.match(initSource, /attachSignal\(i18n\?\.Changed,/);
    assert.match(initSource, /settingsContribution\?\.Withdraw\(\)/);
  });

  it("wires session changes to controller.onSessionChanged via attachSignal", () => {
    assert.match(
      initSource,
      /attachSignal\(sessions\?\.RoutedChanged,\s*\(\)\s*=>\s*controller\.onSessionChanged\(\)\)/,
      "Sessions.RoutedChanged must cancel/clear state on session switch",
    );
  });

  it("registers a settings page for the model configuration", () => {
    assert.match(initSource, /ctx\.AddSettingsPage\(\{/);
    assert.match(initSource, /ui\.switch\(/);
    assert.match(initSource, /menuTrigger: !opts\.disabled/);
    assert.match(initSource, /GetService<MenuService>\("Menu"\)/);
    assert.match(initSource, /OpenAsync\(\{\s*anchorKey: key/);
    assert.match(initSource, /const key = `\$\{rowId\}\.select`/);
    assert.match(initSource, /ui\.settingsList\(/);
    assert.match(initSource, /ui\.settingsRow\(/);
  });

  it("stores the settings through Store.Value and plugin.toml [[stores]]", () => {
    assert.match(
      initSource,
      /store\?\.Value<PluginSettings>\("modelConfig",\s*resolveSettings\(ctx\.options,\s*undefined\)\)/,
    );
    const toml = readFileSync(
      fileURLToPath(new URL("../plugin.toml", import.meta.url)),
      "utf8",
    );
    assert.match(toml, /\[\[stores\]\]\s*name\s*=\s*"modelConfig"/);
  });

  it("re-applies the stored settings when another window changes them", () => {
    assert.match(initSource, /attachSignal\(settingsStore\?\.Changed,/);
    assert.match(initSource, /applySettings\(resolveSettings\(ctx\.options,\s*stored\)\)/);
  });

  it("refreshes the pill when the controller state changes", () => {
    assert.match(initSource, /onStateChange:\s*\(\)\s*=>\s*\{/);
    assert.match(initSource, /pill\?\.Refresh\(\)/);
  });

  it("drives the settings page memo version from the refresh signal", () => {
    assert.match(initSource, /ctx\.CreateSignal<\[\]>\(\)/);
    assert.match(initSource, /refresh\.Version\(\)/);
    assert.match(initSource, /refresh\.Fire\(\)/);
  });
});

describe("built gui/init.js (schema-driven settings and session context)", () => {
  const bundle = readFileSync(
    fileURLToPath(new URL("../init.js", import.meta.url)),
    "utf8",
  );

  it("iterates the settings schema to build rows and editors", () => {
    assert.match(bundle, /for \(const def of SETTINGS_SCHEMA\)/);
    assert.match(bundle, /ctx\.CreateEditor\(/);
    assert.match(bundle, /ui\.slider\(/);
    assert.match(bundle, /ui\.field\(/);
    assert.match(bundle, /ui\.settingsList\(/);
    // Every interactive control carries a stable key (re-render identity and
    // the anchor for popovers and menus) and an explicit width where needed.
    assert.match(bundle, /key: `\$\{rowId\}\.switch`/);
    assert.match(bundle, /key: `\$\{rowId\}\.slider`,\s*w: 200/);
    assert.match(bundle, /key: `\$\{rowId\}\.field`,\s*editor,\s*w: 200/);
    assert.match(bundle, /ui\.icon\("select-chevron"/);
    // The page is not rebuilt when a store update carries the same values.
    assert.match(bundle, /const changed = !sameSettings\(settings, next\)/);
  });

  it("keeps the two pre-existing settings row ids", () => {
    assert.ok(bundle.includes("prompt-optimizer.use-custom-model"));
    assert.ok(bundle.includes("prompt-optimizer.custom-model"));
  });

  it("reads the routed session context and forwards the configured timeout", () => {
    assert.match(bundle, /collectSessionContext\(server, sessionId, settings, logger, timeline\)/);
    assert.match(bundle, /sessions\?\.Routed\(\)/);
    assert.match(bundle, /requestTimeoutMs: settings\.requestTimeoutSeconds \* 1e3/);
  });

  it("applies stored settings changes through resolveSettings", () => {
    assert.match(bundle, /attachSignal\(settingsStore\?\.Changed,/);
    assert.match(bundle, /applySettings\(resolveSettings\(ctx\.options, stored\)\)/);
  });
});

describe("init.ts reliability wiring (optimizer-reliability-and-debug)", () => {
  const initSource = readFileSync(
    fileURLToPath(new URL("../init.ts", import.meta.url)),
    "utf8",
  );

  it("builds the logger from settings and recreates it when they change", () => {
    assert.match(initSource, /createLogger\(\{\s*level: settings\.logLevel,\s*fullContent: settings\.logFullContent/);
    assert.match(initSource, /adapter\.setLogger\(logger\)/);
  });

  it("renders choice settings as a select and adds the advanced group", () => {
    assert.match(initSource, /case "choice":/);
    assert.match(initSource, /menuTrigger: !opts\.disabled/);
    assert.match(initSource, /GetService<MenuService>\("Menu"\)/);
    assert.match(initSource, /OpenAsync\(\{\s*anchorKey: key/);
    assert.match(initSource, /const key = `\$\{rowId\}\.select`/);
    assert.match(initSource, /advanced: "settings\.sectionAdvanced"/);
  });

  it("warns the first time full-content logging is switched on", () => {
    assert.match(
      initSource,
      /if \(!wasFullContent && settings\.logFullContent\) \{[\s\S]{0,200}toastInfo\(\s*t\("toast\.logFullContentTitle"/,
    );
  });

  it("passes the logger into context collection and the model adapter", () => {
    assert.match(
      initSource,
      /collectContext\(dir, mentions, contextConfigFrom\(settings\), workspace, logger\)/,
    );
    assert.match(initSource, /collectSessionContext\(server, sessionId, settings, logger, timeline\)/);
    assert.match(initSource, /log: logger,/);
  });

  it("binds results to the routed session and keeps runs alive across switches", () => {
    assert.match(initSource, /getSessionId: \(\) => safe\(\(\) => sessions\?\.Routed\(\)\?\.id\) \?\? null/);
    assert.match(initSource, /getResultApplyMode: \(\) => settings\.resultApplyMode/);
    assert.match(initSource, /onPendingResult: \(sessionId\) =>/);
    assert.match(
      initSource,
      /attachSignal\(sessions\?\.RoutedChanged, \(\) => controller\.onSessionChanged\(\)\)/,
    );
    assert.match(initSource, /controller\.applyPendingResult\(\)/);
  });

  it("keeps the bundle free of node:fs and unexpected requires", () => {
    const bundle = readFileSync(fileURLToPath(new URL("../init.js", import.meta.url)), "utf8");
    assert.ok(!bundle.includes("node:fs"));
    assert.ok(!/require\(["']fs["']\)/.test(bundle));
  });
});

describe("built gui/init.js (debug logging and background results)", () => {
  const bundle = readFileSync(
    fileURLToPath(new URL("../init.js", import.meta.url)),
    "utf8",
  );

  it("creates the leveled logger from settings and refreshes it on change", () => {
    assert.match(bundle, /createLogger\(\{/);
    assert.match(bundle, /level: settings\.logLevel/);
    assert.match(bundle, /fullContent: settings\.logFullContent/);
    // Recreated inside applySettings as well (at least two call sites).
    assert.ok((bundle.match(/createLogger\(\{/g) ?? []).length >= 2);
    assert.match(bundle, /adapter\.setLogger\(logger\)/);
  });

  it("passes the logger to context collection so silent failures are recorded", () => {
    assert.match(
      bundle,
      /collectContext\(dir, mentions, contextConfigFrom\(settings\), workspace, logger\)/,
    );
    assert.match(bundle, /logger\.debug\("optimization\.started"/);
  });

  it("renders the choice control for the log-level and apply-mode settings", () => {
    assert.match(bundle, /case "choice":/);
    assert.match(bundle, /menuTrigger: !opts\.disabled/);
    assert.match(bundle, /GetService\("Menu"\)/);
    assert.match(bundle, /OpenAsync\(\{\s*anchorKey: key/);
    assert.match(bundle, /const key = `\$\{rowId\}\.select`/);
    assert.match(bundle, /settings\.sectionAdvanced/);
  });

  it("warns once when full-content logging is switched on", () => {
    assert.match(bundle, /toast\.logFullContentTitle/);
  });

  it("binds the controller to the routed session and the apply mode", () => {
    assert.match(bundle, /getSessionId: \(\) => safe\(\(\) => sessions\?\.Routed\(\)\?\.id\) \?\? null/);
    assert.match(bundle, /getResultApplyMode: \(\) => settings\.resultApplyMode/);
    assert.match(bundle, /onPendingResult:/);
    assert.match(bundle, /controller\.hasPendingResult\(\)/);
    assert.match(bundle, /controller\.applyPendingResult\(\)/);
    assert.match(bundle, /attachSignal\(sessions\?\.RoutedChanged, \(\) => controller\.onSessionChanged\(\)\)/);
  });
});