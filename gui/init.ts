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
  ScriptSignal,
  StoreService,
  StoreValue,
  ToastService,
} from "@opencode/plugin";
import * as ui from "@opencode/ui";
import { ModelAdapter } from "./src/model-adapter.ts";
import {
  completeViaHostServer,
  type ServerService,
} from "./src/host-completion.ts";
import { attachSignal, type HostSignal } from "./src/host-signals.ts";
import { GuiController } from "./src/gui-controller.ts";
import { buildOptimizationRequest, extractMentions } from "./src/prompt-assembler.ts";
import { collectContext, formatContext, type WorkspaceFs } from "./src/context-collector.ts";
import {
  formatModelRef,
  resolveModelConfig,
  type ModelConfig,
} from "./src/model-config.ts";
import type { ModelEntry } from "./src/types.ts";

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
  RoutedChanged?: HostSignal;
}

function safe<T>(fn: () => T): T | undefined {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

export default plugin.defineWindow((ctx) => {
  const composer = ctx.GetService<ComposerService>("Composer");
  const models = ctx.GetService<ModelsService>("Models");
  const sessions = ctx.GetService<SessionsService>("Sessions");
  const server = ctx.GetService<ServerService>("Server");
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

  // ---------------------------------------------------------------------
  // Model configuration (Store-backed, Settings page)
  // ---------------------------------------------------------------------

  /** Persisted model configuration; declared under [[stores]] in plugin.toml. */
  const configStore: StoreValue<ModelConfig> | undefined = safe(() =>
    store?.Value<ModelConfig>("modelConfig", resolveModelConfig(ctx.options, undefined)),
  );

  /** Redraw signal for the settings page memo and pill. */
  const refresh: ScriptSignal<[]> = ctx.CreateSignal<[]>();

  /** Model configuration in effect (Store wins over plugin options). */
  let config: ModelConfig = resolveModelConfig(ctx.options, safe(() => configStore?.Get()));

  let pill: Contribution | undefined;

  const adapter = new ModelAdapter({
    catalog: {
      List: () => (models === undefined ? [] : safe(() => models.List()) ?? []),
    },
    completion: {
      complete: (request) =>
        completeViaHostServer(
          { server, directory: directory() },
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
  adapter.setConfig(config);

  const applyConfig = (next: ModelConfig): void => {
    config = next;
    adapter.setConfig(next);
    refresh.Fire();
    pill?.Refresh();
  };

  /** Persist a new configuration from the settings page. */
  const saveConfig = (next: ModelConfig): void => {
    try {
      configStore?.Set(next);
    } catch (err) {
      console.error("[prompt-optimizer] failed to save model configuration", err);
    }
    applyConfig(next);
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
    runOptimization: async (draft, signal) => {
      // Refresh the composer model on every run. In custom mode the adapter
      // ignores it and uses the configured custom model instead.
      adapter.setComposerModel(safe(() => composer.Model()) ?? null);

      const mentions = extractMentions(draft);
      const dir = directory();
      const context =
        dir !== undefined
          ? await collectContext(dir, mentions, undefined, workspace)
          : undefined;
      const contextBlock = context !== undefined ? formatContext(context) : "";
      const request = buildOptimizationRequest(draft, contextBlock);
      const result = await adapter.optimize(request, { signal, directory: dir });
      if (!result.ok && controller.getStatus() !== "cancelled") {
        toastError("Optimization failed", result.error);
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
      toastError("Empty draft", "Please enter a draft before optimizing");
    }
  };

  // Treat user edits and submissions during a run as stale/cancel signals
  // so late responses never overwrite the composer. Contract 1.22 signals
  // attach via `.Connect` (see src/host-signals.ts).
  attachSignal(composer.TextChanged, () => controller.onComposerTextChanged());
  attachSignal(composer.Submitted, () => controller.onSubmitted());

  // Switching sessions cancels an in-flight run and clears undo history so
  // nothing from the previous session leaks into the new composer.
  attachSignal(sessions?.RoutedChanged, () => controller.onSessionChanged());

  // The model catalog or the stored configuration changed (possibly from
  // another window): re-apply the config and redraw.
  attachSignal(models?.Changed, () => {
    refresh.Fire();
    pill?.Refresh();
  });
  attachSignal(configStore?.Changed, (stored?: unknown) => {
    applyConfig(resolveModelConfig(ctx.options, stored));
  });

  // ---------------------------------------------------------------------
  // Settings page
  // ---------------------------------------------------------------------

  ctx.AddSettingsPage({
    id: "opencode-prompt-optimizer",
    title: "Prompt Optimizer",
    description: "Choose which model rewrites your composer draft",
    icon: "sparkles",
    entries: [
      {
        id: "prompt-optimizer.use-custom-model",
        title: "Use a custom model",
        description: "When off, optimization uses the model selected in the composer.",
      },
      {
        id: "prompt-optimizer.custom-model",
        title: "Custom model",
        description: "Used only when \"Use a custom model\" is on.",
      },
    ],
    render: (view) =>
      view.Memo(
        "prompt-optimizer-settings",
        `${configStore?.Version() ?? 0}:${refresh.Version()}`,
        () => {
          const current = config;
          const catalog = safe(() => models?.List()) ?? [];
          const options = catalog.map((m) => ({
            value: formatModelRef({ providerId: m.providerId, modelId: m.modelId }),
            label: `${m.name} (${m.providerId})`,
          }));
          return ui.settingsList({ title: "Model" }, [
            ui.settingsRow(
              {
                id: "prompt-optimizer.use-custom-model",
                title: "Use a custom model",
                description:
                  "When off, optimization uses the model selected in the composer.",
              },
              ui.switch({
                checked: current.mode === "custom",
                onChange: view.Handler((event) => {
                  saveConfig({
                    mode: event.checked === true ? "custom" : "composer",
                    customModel: config.customModel,
                  });
                }),
              }),
            ),
            ui.settingsRow(
              {
                id: "prompt-optimizer.custom-model",
                title: "Custom model",
                description:
                  "Used only when the switch above is on. A missing model is reported as an error and never replaced by the composer model.",
              },
              ui.select({
                value: current.customModel === "" ? undefined : current.customModel,
                placeholder: "Choose a model",
                options,
                disabled: current.mode !== "custom",
                onChange: view.Handler((event) => {
                  if (typeof event.value === "string") {
                    saveConfig({ mode: config.mode, customModel: event.value });
                  }
                }),
              }),
            ),
          ]);
        },
      ),
  });

  // ---------------------------------------------------------------------
  // Composer pill + commands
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
          label: "Optimize",
          detail: "Rewrite the draft into a structured prompt",
          run: () => {
            startOptimization();
          },
        },
      ];
      if (status === "running") {
        rows.push({
          id: "cancel",
          label: "Cancel",
          detail: "Stop the running optimization",
          run: () => {
            controller.cancel();
          },
        });
      }
      if (controller.canUndo()) {
        rows.push({
          id: "undo",
          label: "Undo",
          detail: "Restore the original draft",
          run: () => {
            controller.undo();
          },
        });
      }
      return {
        label: controller.getStatusLabel(),
        icon: "sparkles",
        tone: status === "running" ? "accent" : status === "failed" ? "danger" : undefined,
        title: "Optimize the composer draft into a structured prompt",
        rows,
      };
    },
  });
  pill = pillHandle === undefined ? undefined : pillHandle;

  ctx.AddCommand({
    id: "prompt-optimizer.optimize",
    title: "Optimize Prompt",
    description: "Rewrite the composer draft into a structured prompt",
    group: "Prompt Optimizer",
    run: () => {
      startOptimization();
    },
  });
  ctx.AddCommand({
    id: "prompt-optimizer.cancel",
    title: "Cancel Optimization",
    description: "Cancel the running optimization",
    group: "Prompt Optimizer",
    run: () => {
      controller.cancel();
    },
  });
  ctx.AddCommand({
    id: "prompt-optimizer.undo",
    title: "Undo Optimization",
    description: "Restore the original draft text",
    group: "Prompt Optimizer",
    run: () => {
      controller.undo();
    },
  });
});
