/**
 * OpenCode Desktop GUI plugin entry — Prompt Optimizer.
 *
 * Contract 1.22: the host loads this module and calls the function given
 * to `plugin.defineWindow` with a window context. There is no global
 * `__PLUGIN_CONTEXT__` and no `init` export.
 *
 * The composer pill (AddComposerPill), the command palette entries
 * (AddCommand) and the settings page (AddSettingsPage) drive
 * `GuiController`, which owns cancellation, stale write-back protection
 * and undo. Model calls go through the host Server service as a single
 * stateless generate/text request (src/host-completion.ts): no session is
 * created, the user's active session is never touched, no credentials are
 * read or stored, and draft text is never logged.
 */

import plugin from "@opencode/plugin";
import type {
  Contribution,
  Editor,
  MenuService,
  ScriptSignal,
  StoreService,
  StoreValue,
  ToastService,
  View,
} from "@opencode/plugin";
import * as ui from "@opencode/ui";
import type { UiNode } from "@opencode/ui";
import { ModelAdapter } from "./src/model-adapter.ts";
import { createLogger, type OptimizerLogger } from "./src/debug-log.ts";
import {
  completeViaHostServer,
  type ServerService,
} from "./src/host-completion.ts";
import { attachSignal, type HostSignal } from "./src/host-signals.ts";
import {
  createTranslator,
  errorMessageKey,
  type I18nService,
  type MessageArgs,
} from "./src/i18n.ts";
import { GuiController } from "./src/gui-controller.ts";
import { buildOptimizationRequest, extractMentions } from "./src/prompt-assembler.ts";
import { collectContext, formatContext, type WorkspaceFs } from "./src/context-collector.ts";
import { formatModelRef } from "./src/model-config.ts";
import {
  SETTINGS_SCHEMA,
  contextConfigFrom,
  parseStringList,
  resolveSettings,
  type PluginSettings,
  type SettingDefinition,
  type SettingGroup,
} from "./src/settings-schema.ts";
import { collectSessionContext, type SessionTimelineService } from "./src/session-context.ts";
import type { ModelEntry, OptimizationResult } from "./src/types.ts";

/** Host "Composer" service surface used by this plugin. */
interface ComposerService {
  Text(): string;
  SetText(text: string): void;
  Directory(): string;
  /** Present since contract 1.5; when false the pill should hide itself. */
  Active?(): boolean;
  Model(): { providerId: string; modelId: string } | null;
  TextChanged?: HostSignal;
  Submitted?: HostSignal;
  Focus?(): void;
}

/** Host "Models" service surface used by this plugin. */
interface ModelsService {
  List(): ModelEntry[];
  Changed?: HostSignal;
}

  /** Host "Sessions" service surface used by this plugin. */
interface SessionsService {
  Routed(): { id: string } | null;
  RoutedChanged?: HostSignal;
}

/** Host "Server" service surface used for session reads. */
interface SessionServerService {
  RequestAsync(
    method: string,
    path: string,
    body?: unknown,
    options?: unknown,
  ): Promise<{ ok: boolean; status: number; json?: unknown; text: string; error?: string }>;
  EncodeUri?(text: string): string;
}

function safe<T>(fn: () => T): T | undefined {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

/** Settings page group order. */
const GROUP_ORDER: SettingGroup[] = ["model", "projectContext", "sessionContext", "request", "advanced"];

/** Read a setting value by schema key (typed loosely on purpose). */
function currentListValue(settings: PluginSettings, key: string): unknown {
  return (settings as unknown as Record<string, unknown>)[key];
}

/** Render a string list as the comma-separated editor text. */
function joinList(value: unknown): string {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string").join(", ")
    : "";
}

export default plugin.defineWindow((ctx) => {
  const composer = ctx.GetService<ComposerService>("Composer");
  const models = ctx.GetService<ModelsService>("Models");
  const sessions = ctx.GetService<SessionsService>("Sessions");
  const server = ctx.GetService<ServerService>("Server");
  const timeline = ctx.GetService<SessionTimelineService>("Timeline");
  const workspace = ctx.GetService<WorkspaceFs>("Workspace");
  const store = ctx.GetService<StoreService>("Store");

  if (composer === undefined) {
    console.error("[prompt-optimizer] Composer service is not available");
    return;
  }

  const directory = (): string | undefined => safe(() => composer.Directory());

  // Toast service is optional: older hosts may not expose it.
  const toast = ctx.GetService<ToastService>("Toast");
  const toastError = (title: string, description?: string): void => {
    try {
      toast?.Error(title, description);
    } catch {
      // Never break the optimization flow because a toast failed.
    }
  };
  /** Informational toast; falls back to Error on hosts without Show. */
  const toastInfo = (title: string, description?: string): void => {
    try {
      if (typeof (toast as { Show?: unknown })?.Show === "function") {
        (toast as { Show(spec: { title: string; description?: string }): void }).Show({
          title,
          description,
        });
        return;
      }
      toast?.Error(title, description);
    } catch {
      // Never break the optimization flow because a toast failed.
    }
  };

  // ---------------------------------------------------------------------
  // Localization
  // ---------------------------------------------------------------------

  /**
   * The host I18n service reads `locales/<id>.json` from this plugin folder
   * and falls back to `locales/en.json`. Older hosts may not expose it, so
   * `createTranslator` also falls back to the English map in src/i18n.ts.
   */
  const i18n = ctx.GetService<I18nService>("I18n");
  let t = createTranslator(i18n);

  /** Localized failure text for an optimization result. */
  const localizeError = (result: OptimizationResult): string => {
    const args: MessageArgs = {
      ...(result.details ?? {}),
      message: result.details?.message ?? result.error ?? "",
    };
    return t(errorMessageKey(result.code), args);
  };

  // ---------------------------------------------------------------------
  // Plugin settings (Store-backed, Settings page)
  //
  // The store name stays "modelConfig" for backward compatibility with the
  // 1.1.0 layout; the stored value is now the full settings object. Legacy
  // fields are mapped by resolveSettings (stored `mode` -> `modelMode`).
  // ---------------------------------------------------------------------

  /** Persisted settings; declared under [[stores]] in plugin.toml. */
  const settingsStore: StoreValue<PluginSettings> | undefined = safe(() =>
    store?.Value<PluginSettings>("modelConfig", resolveSettings(ctx.options, undefined)),
  );

  /** Redraw signal for the settings page memo and pill. */
  const refresh: ScriptSignal<[]> = ctx.CreateSignal<[]>();

  /** Settings in effect (stored value wins over plugin options). */
  let settings: PluginSettings = resolveSettings(ctx.options, safe(() => settingsStore?.Get()));

  /**
   * Leveled debug logger. Recreated whenever the settings change so the
   * configured level, full-content flag and masking keywords always match.
   * Events carry metadata only unless `logFullContent` is on and the level
   * is `debug`; the sink is the webview console, nothing is written to disk.
   */
  let logger: OptimizerLogger = createLogger({
    level: settings.logLevel,
    fullContent: settings.logFullContent,
    keywords: settings.contextExcludedKeywords,
  });

  let pill: Contribution | undefined;

  const adapter = new ModelAdapter({
    catalog: {
      List: () => (models === undefined ? [] : safe(() => models.List()) ?? []),
    },
    log: logger,
    completion: {
      complete: (request) =>
        completeViaHostServer(
          { server, directory: directory(), requestTimeoutMs: request.requestTimeoutMs },
          {
            providerId: request.model.providerId,
            modelId: request.model.modelId,
            prompt: request.prompt,
            directory: request.directory,
            signal: request.signal,
          },
        ),
    },
  });

  /** True when two settings objects carry the same values (lists compared item by item). */
  const sameSettings = (a: PluginSettings, b: PluginSettings): boolean => {
    for (const def of SETTINGS_SCHEMA) {
      const key = def.key as keyof PluginSettings;
      const left = a[key];
      const right = b[key];
      if (Array.isArray(left) || Array.isArray(right)) {
        const l = Array.isArray(left) ? left : [];
        const r = Array.isArray(right) ? right : [];
        if (l.length !== r.length || l.some((item, index) => item !== r[index])) return false;
      } else if (left !== right) {
        return false;
      }
    }
    return true;
  };

  /** Push the model part of the settings into the adapter. */
  const applySettings = (next: PluginSettings): void => {
    const wasFullContent = settings.logFullContent;
    // Only redraw when something actually changed: a redraw replaces the
    // settings page's nodes, which would close an open dropdown or end a
    // drag in progress. Store `Changed` can deliver the same value twice.
    const changed = !sameSettings(settings, next);
    settings = next;
    logger = createLogger({
      level: settings.logLevel,
      fullContent: settings.logFullContent,
      keywords: settings.contextExcludedKeywords,
    });
    adapter.setLogger(logger);
    // Warn (toast + log) the first time full-content logging is enabled.
    if (!wasFullContent && settings.logFullContent) {
      logger.warn("settings.fullContentEnabled", { level: settings.logLevel });
      toastInfo(t("toast.logFullContentTitle"), t("toast.logFullContentDescription"));
    }
    adapter.setConfig({ mode: next.modelMode, customModel: next.customModel });
    if (changed) {
      refresh.Fire();
      pill?.Refresh();
    }
  };

  /** Persist a new settings object from the settings page. */
  const saveSettings = (next: PluginSettings): void => {
    try {
      settingsStore?.Set(next);
    } catch (err) {
      console.error("[prompt-optimizer] failed to save settings", err);
    }
    applySettings(next);
  };

  // ---------------------------------------------------------------------
  // Controller
  // ---------------------------------------------------------------------

  const controller = new GuiController({
    getComposerText: () => safe(() => composer.Text()) ?? "",
    setComposerText: (text) => {
      try {
        composer.SetText(text);
      } catch (err) {
        console.error("[prompt-optimizer] failed to write composer text", err);
      }
    },
    getSessionId: () => safe(() => sessions?.Routed()?.id) ?? null,
    getResultApplyMode: () => settings.resultApplyMode,
    onPendingResult: (sessionId) => {
      // A result is ready for (or was parked against) a session. Refresh
      // the pill so an "apply" action can appear, and toast when the user
      // is already sitting in that session.
      pill?.Refresh();
      if (
        controller.hasPendingResult() &&
        (safe(() => sessions?.Routed()?.id) ?? null) === sessionId
      ) {
        toastInfo(t("toast.resultReadyTitle"), t("toast.resultReadyDescription"));
      }
    },
    runOptimization: async (draft, signal) => {
      // Refresh the composer model on every run. In custom mode the adapter
      // ignores it and uses the configured custom model instead.
      adapter.setComposerModel(safe(() => composer.Model()) ?? null);

      const startedAt = Date.now();
      logger.debug("optimization.started", {
        sessionId: safe(() => sessions?.Routed()?.id) ?? null,
        draftChars: draft.length,
      });

      const mentions = extractMentions(draft);
      const dir = directory();
      const context =
        dir !== undefined
          ? await collectContext(dir, mentions, contextConfigFrom(settings), workspace, logger)
          : undefined;
      const contextBlock = context !== undefined ? formatContext(context) : "";

      // Recent conversation: prefer the host's Timeline service, falling back
      // to the session message endpoint when Timeline is unavailable.
      const sessionId = safe(() => sessions?.Routed()?.id) ?? null;
      const sessionBlock = await collectSessionContext(server, sessionId, settings, logger, timeline);

      const request = buildOptimizationRequest(draft, contextBlock, sessionBlock);
      logger.debug("prompt.assembled", {
        contextChars: contextBlock.length,
        sessionChars: sessionBlock.length,
      });
      const result = await adapter.optimize(request, {
        signal,
        directory: dir,
        requestTimeoutMs: settings.requestTimeoutSeconds * 1000,
      });
      logger[result.ok ? "info" : "error"](
        result.ok ? "optimization.succeeded" : "optimization.failed",
        {
          durationMs: Date.now() - startedAt,
          code: result.code,
          resultChars: result.text?.length ?? 0,
        },
      );
      if (!result.ok && controller.getStatus() !== "cancelled") {
        toastError(t("toast.failedTitle"), localizeError(result));
      }
      return result;
    },
    onStateChange: () => {
      pill?.Refresh();
    },
  });

  /** Start an optimization, or explain why it cannot start. */
  const startOptimization = (): void => {
    if (controller.start()) return;
    // start() returned false: either one is already running or the draft
    // is empty. Only the empty-draft case gets a toast.
    if (controller.getStatus() !== "running") {
      toastError(t("toast.emptyDraftTitle"), t("toast.emptyDraftDescription"));
    }
  };

  // Treat user edits and submissions during a run as stale/cancel signals
  // so late responses never overwrite the composer. Contract 1.22 signals
  // attach via `.Connect` (see src/host-signals.ts).
  attachSignal(composer.TextChanged, () => controller.onComposerTextChanged());
  attachSignal(composer.Submitted, () => controller.onSubmitted());

  // Switching sessions no longer cancels an in-flight run: it keeps running
  // in the background and its result is bound to the session that started
  // it (see GuiController.onSessionChanged).
  attachSignal(sessions?.RoutedChanged, () => controller.onSessionChanged());

  // The model catalog or the stored settings changed (possibly from another
  // window): re-resolve the settings and redraw.
  attachSignal(models?.Changed, () => {
    refresh.Fire();
    pill?.Refresh();
  });
  attachSignal(settingsStore?.Changed, (stored?: unknown) => {
    applySettings(resolveSettings(ctx.options, stored));
  });

  // ---------------------------------------------------------------------
  // Settings page, composer pill and command palette
  //
  // Specs bake their copy in at registration time, so a language change
  // withdraws them and registers fresh ones (I18n.Changed, contract 1.22).
  // ---------------------------------------------------------------------

  const asContribution = (value: Contribution | void): Contribution | undefined =>
    value === undefined ? undefined : value;

  // Text editors for the string-list settings. The host matches editors by
  // creation order across hot reload, so they are created once here, in
  // schema order, and re-synced whenever the settings change.
  const listEditors = new Map<string, Editor>();
  for (const def of SETTINGS_SCHEMA) {
    if (def.label !== "string-list") continue;
    const editor = safe(() => ctx.CreateEditor(joinList(currentListValue(settings, def.key))));
    if (editor === undefined) continue;
    listEditors.set(def.key, editor);
    attachSignal(editor.Changed, () => {
      const parsed = parseStringList(editor.Text());
      const current = currentListValue(settings, def.key);
      const currentList = Array.isArray(current)
        ? current.filter((item): item is string => typeof item === "string")
        : [];
      if (parsed.join("\u0000") === currentList.join("\u0000")) return;
      saveSettings({ ...settings, [def.key]: parsed });
    });
  }

  /** Push settings values back into the string-list editors. */
  const syncListEditors = (current: PluginSettings): void => {
    for (const def of SETTINGS_SCHEMA) {
      if (def.label !== "string-list") continue;
      const editor = listEditors.get(def.key);
      if (editor === undefined) continue;
      const expected = currentListValue(current, def.key);
      const expectedList = Array.isArray(expected) ? expected : [];
      const parsed = parseStringList(editor.Text());
      // The editor's own text already parses to the stored value (the user is
      // typing, e.g. a trailing comma): leave the text alone.
      if (parsed.join("\u0000") === expectedList.join("\u0000")) continue;
      const text = joinList(expectedList);
      if (editor.Text() !== text) editor.SetText(text);
    }
  };

  const GROUP_TITLE_KEYS: Record<SettingGroup, string> = {
    model: "settings.sectionModel",
    projectContext: "settings.sectionProjectContext",
    sessionContext: "settings.sectionSessionContext",
    request: "settings.sectionRequest",
    advanced: "settings.sectionAdvanced",
  };

  const rowIdOf = (def: SettingDefinition): string =>
    def.id ?? `prompt-optimizer.${def.key}`;

  const buildRow = (
    view: View,
    def: SettingDefinition,
    current: PluginSettings,
    modelOptions: Array<{ value: string; label: string }>,
  ): UiNode => {
    const rowId = rowIdOf(def);
    const rowProps = {
      id: rowId,
      title: t(def.titleKey),
      description: t(def.descriptionKey),
    };

    // Every interactive node gets a stable `key`: the contract makes a key the
    // identity that survives re-renders and the anchor for popovers and menus.
    // Official Desktop plugins (packages/desktop/plugins/browser/settings.js)
    // build settings-row dropdowns as a `menuTrigger` row plus `Menu.OpenAsync`
    // anchored on that key, and size sliders explicitly.
    const dropdown = (opts: {
      value: string | undefined;
      items: Array<{ value: string; label: string }>;
      disabled: boolean;
      placeholder: string;
    }): UiNode => {
      const key = `${rowId}.select`;
      const label = t(def.titleKey);
      const currentLabel =
        opts.value === undefined
          ? opts.placeholder
          : (opts.items.find((item) => item.value === opts.value)?.label ?? opts.value);
      return ui.row(
        {
          key,
          role: "button",
          label,
          h: 24,
          py: 4,
          pl: 8,
          pr: 4,
          gap: 4,
          radius: 4,
          align: "center",
          hover: opts.disabled ? undefined : "surface-hover",
          press: opts.disabled ? undefined : "surface-press",
          hoverTransition: "instant",
          shrink: true,
          minW: 0,
          opacity: opts.disabled ? 0.5 : undefined,
          menuTrigger: !opts.disabled,
          onPress: async () => {
            if (opts.disabled) return;
            // The menu service is reached through GetService, like the official
            // Desktop plugins do (`ctx.GetService("Menu")`); it is not a direct
            // member of the window context.
            const menu = safe(() => ctx.GetService<MenuService>("Menu"));
            if (menu === undefined || menu === null) return;
            const picked = await menu.OpenAsync({
              anchorKey: key,
              label,
              align: "end",
              minWidth: 160,
              items: opts.items.map((item) => ({
                id: item.value,
                title: item.label,
                checked: item.value === opts.value,
              })),
            });
            if (typeof picked === "string" && picked !== opts.value) {
              saveSettings({ ...current, [def.key]: picked });
            }
          },
        },
        [
          ui.text(currentLabel, {
            size: 13,
            weight: "medium",
            lineHeight: 16,
            color: opts.disabled ? "text-muted" : "text-chrome",
            truncate: true,
            shrink: true,
            minW: 0,
          }),
          ui.icon("select-chevron", { size: 16, color: "icon-weak" }),
        ],
      );
    };

    switch (def.label) {
      case "model-mode":
        return ui.settingsRow(
          rowProps,
          ui.switch({
            key: `${rowId}.switch`,
            checked: current.modelMode === "custom",
            onChange: view.Handler((event) => {
              saveSettings({
                ...current,
                modelMode: event.checked === true ? "custom" : "composer",
              });
            }),
          }),
        );
      case "model":
        return ui.settingsRow(
          rowProps,
          dropdown({
            value: current.customModel === "" ? undefined : current.customModel,
            placeholder: t("settings.chooseModel"),
            items: modelOptions,
            disabled: current.modelMode !== "custom",
          }),
        );
      case "boolean": {
        const checked = currentListValue(current, def.key);
        return ui.settingsRow(
          rowProps,
          ui.switch({
            key: `${rowId}.switch`,
            checked: checked === true,
            onChange: view.Handler((event) => {
              saveSettings({ ...current, [def.key]: event.checked === true });
            }),
          }),
        );
      }
      case "number": {
        const value = currentListValue(current, def.key);
        return ui.settingsRow(
          rowProps,
          ui.slider({
            key: `${rowId}.slider`,
            w: 200,
            value: typeof value === "number" ? value : Number(def.default),
            min: def.min,
            max: def.max,
            step: def.step,
            showValue: true,
            // Only persist when the user releases the slider, not during a drag.
            onChange: view.Handler((event) => {
              if (event.committed !== true) return;
              if (typeof event.numberValue !== "number") return;
              saveSettings({ ...current, [def.key]: event.numberValue });
            }),
          }),
        );
      }
      case "string-list": {
        const editor = listEditors.get(def.key);
        if (editor === undefined) return ui.settingsRow(rowProps);
        return ui.settingsRow(
          rowProps,
          ui.field({ key: `${rowId}.field`, editor, w: 200 }),
        );
      }
      case "choice": {
        const value = currentListValue(current, def.key);
        return ui.settingsRow(
          rowProps,
          dropdown({
            value: typeof value === "string" ? value : undefined,
            placeholder: "",
            items: (def.choices ?? []).map((choice) => ({ value: choice, label: choice })),
            disabled: false,
          }),
        );
      }
    }
  };

  const registerSettingsPage = (): Contribution | void =>
    ctx.AddSettingsPage({
      id: "opencode-prompt-optimizer",
      title: t("settings.title"),
      description: t("settings.description"),
      icon: "sparkles",
      entries: SETTINGS_SCHEMA.map((def) => ({
        id: rowIdOf(def),
        title: t(def.titleKey),
        description: t(def.descriptionKey),
      })),
      render: (view) =>
        view.Memo(
          "prompt-optimizer-settings",
          `${settingsStore?.Version() ?? 0}:${refresh.Version()}`,
          () => {
            const current = settings;
            syncListEditors(current);
            const catalog = safe(() => models?.List()) ?? [];
            const modelOptions = catalog.map((m) => ({
              value: formatModelRef({ providerId: m.providerId, modelId: m.modelId }),
              label: `${m.name} (${m.providerId})`,
            }));
            const groups = GROUP_ORDER.map((group) =>
              ui.settingsList(
                { title: t(GROUP_TITLE_KEYS[group]) },
                SETTINGS_SCHEMA.filter((def) => def.group === group).map((def) =>
                  buildRow(view, def, current, modelOptions),
                ),
              ),
            );
            return ui.col({}, groups);
          },
        ),
    });

  const registerCommands = (): Contribution[] => {
    const registered: Contribution[] = [];
    const keep = (value: Contribution | void): void => {
      const contribution = asContribution(value);
      if (contribution !== undefined) registered.push(contribution);
    };
    keep(
      ctx.AddCommand({
        id: "prompt-optimizer.optimize",
        title: t("command.optimize.title"),
        description: t("command.optimize.description"),
        group: t("command.group"),
        run: () => {
          startOptimization();
        },
      }),
    );
    keep(
      ctx.AddCommand({
        id: "prompt-optimizer.cancel",
        title: t("command.cancel.title"),
        description: t("command.cancel.description"),
        group: t("command.group"),
        run: () => {
          controller.cancel();
        },
      }),
    );
    keep(
      ctx.AddCommand({
        id: "prompt-optimizer.undo",
        title: t("command.undo.title"),
        description: t("command.undo.description"),
        group: t("command.group"),
        run: () => {
          controller.undo();
        },
      }),
    );
    return registered;
  };

  let settingsContribution = asContribution(registerSettingsPage());
  let commands = registerCommands();

  // Re-register the localized specs and redraw when the interface language
  // changes. Without this the page title and the command palette would keep
  // the copy of the language the window was opened in.
  attachSignal(i18n?.Changed, () => {
    t = createTranslator(i18n);
    settingsContribution?.Withdraw();
    settingsContribution = asContribution(registerSettingsPage());
    for (const contribution of commands) {
      contribution.Withdraw();
    }
    commands = registerCommands();
    refresh.Fire();
    pill?.Refresh();
  });

  // ---------------------------------------------------------------------
  // Composer pill
  // ---------------------------------------------------------------------

  const pillHandle: Contribution | void = ctx.AddComposerPill({
    id: "prompt-optimizer",
    order: 10,
    show: () => {
      // Hide the pill when there is no active composer (contract 1.22
      // Composer.Active(), available since 1.5).
      if (typeof composer.Active === "function" && composer.Active() === false) {
        return null;
      }
      const status = controller.getStatus();
      const rows = [
        {
          id: "optimize",
          label: t("row.optimize.label"),
          detail: t("row.optimize.detail"),
          run: () => {
            startOptimization();
          },
        },
      ];
      if (status === "running") {
        rows.push({
          id: "cancel",
          label: t("row.cancel.label"),
          detail: t("row.cancel.detail"),
          run: () => {
            controller.cancel();
          },
        });
      }
      if (controller.hasPendingResult()) {
        rows.push({
          id: "apply-pending",
          label: t("row.applyPending.label"),
          detail: t("row.applyPending.detail"),
          run: () => {
            controller.applyPendingResult();
          },
        });
      }
      if (controller.canUndo()) {
        rows.push({
          id: "undo",
          label: t("row.undo.label"),
          detail: t("row.undo.detail"),
          run: () => {
            controller.undo();
          },
        });
      }
      return {
        label: t(controller.statusKey()),
        icon: "sparkles",
        tone: status === "running" ? "accent" : status === "failed" ? "danger" : undefined,
        title: t("pill.title"),
        rows,
      };
    },
  });
  pill = pillHandle === undefined ? undefined : pillHandle;
});