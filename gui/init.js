"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// gui/init.ts
var init_exports = {};
__export(init_exports, {
  default: () => init_default
});
module.exports = __toCommonJS(init_exports);
var import_plugin = __toESM(require("@opencode/plugin"), 1);
var ui = __toESM(require("@opencode/ui"), 1);

// gui/src/model-config.ts
function parseModelRef(ref) {
  if (typeof ref !== "string") return null;
  const slash = ref.indexOf("/");
  if (slash <= 0 || slash === ref.length - 1) return null;
  const providerId = ref.slice(0, slash).trim();
  const modelId = ref.slice(slash + 1).trim();
  if (providerId === "" || modelId === "") return null;
  return { providerId, modelId };
}
function formatModelRef(ref) {
  return `${ref.providerId}/${ref.modelId}`;
}

// gui/src/model-adapter.ts
var NoModelsAvailableError = class extends Error {
  constructor() {
    super("No models available. Configure models in OpenCode settings.");
    __publicField(this, "code", "no-models");
    this.name = "NoModelsAvailableError";
  }
};
var ModelNotSelectedError = class extends Error {
  constructor() {
    super("No model selected. Please choose a model first.");
    __publicField(this, "code", "no-selection");
    this.name = "ModelNotSelectedError";
  }
};
var ModelUnavailableError = class extends Error {
  constructor(providerId, modelId) {
    super(`Model ${modelId} (${providerId}) is no longer available.`);
    __publicField(this, "code", "model-unavailable");
    __publicField(this, "providerId");
    __publicField(this, "modelId");
    this.name = "ModelUnavailableError";
    this.providerId = providerId;
    this.modelId = modelId;
  }
};
var CustomModelNotConfiguredError = class extends Error {
  constructor() {
    super(
      'Custom model is enabled, but no valid custom model is selected. Choose one in Settings -> Prompt Optimizer, or turn off "Use a custom model".'
    );
    __publicField(this, "code", "custom-not-configured");
    this.name = "CustomModelNotConfiguredError";
  }
};
var CustomModelUnavailableError = class extends Error {
  constructor(providerId, modelId) {
    super(
      `Custom model ${modelId} (${providerId}) is not available. Pick another custom model in Settings -> Prompt Optimizer.`
    );
    __publicField(this, "code", "custom-unavailable");
    __publicField(this, "providerId");
    __publicField(this, "modelId");
    this.name = "CustomModelUnavailableError";
    this.providerId = providerId;
    this.modelId = modelId;
  }
};
function isTimeoutError(err) {
  if (!(err instanceof Error)) return false;
  return err.name === "HostCompletionTimeoutError" || err.name === "TimeoutError" || /timed?\s?out|timeout/i.test(err.message);
}
function isAbortError(err) {
  return err instanceof Error && err.name === "AbortError";
}
function describeErrorInfo(err) {
  if (err instanceof NoModelsAvailableError || err instanceof ModelNotSelectedError || err instanceof CustomModelNotConfiguredError) {
    return { error: err.message, code: err.code };
  }
  if (err instanceof ModelUnavailableError) {
    return {
      error: err.message,
      code: err.code,
      details: { providerId: err.providerId, modelId: err.modelId }
    };
  }
  if (err instanceof CustomModelUnavailableError) {
    return {
      error: err.message,
      code: err.code,
      details: { providerId: err.providerId, modelId: err.modelId }
    };
  }
  if (isAbortError(err)) {
    return { error: "Model call was cancelled.", code: "cancelled" };
  }
  if (isTimeoutError(err)) {
    return {
      error: "Model call timed out. Please try again, or raise the timeout in the plugin settings.",
      code: "timeout"
    };
  }
  const message = err instanceof Error ? err.message : String(err);
  if (/empty response/i.test(message)) {
    return { error: message, code: "empty-response" };
  }
  return { error: `Model call failed: ${message}`, code: "failed", details: { message } };
}
var ModelAdapter = class {
  constructor(options) {
    __publicField(this, "catalog");
    __publicField(this, "completion");
    /** Model currently selected in the composer. */
    __publicField(this, "composerModel", null);
    /** Selection mode; "composer" uses the composer model, "custom" uses customModel. */
    __publicField(this, "mode", "composer");
    /** Parsed custom model; null when unset or unparseable. */
    __publicField(this, "customModel", null);
    this.catalog = options.catalog;
    this.completion = options.completion;
  }
  /**
   * Record the model currently selected in the composer
   * (`Composer.Model()`). Called on every optimization run; passing
   * null/undefined clears the composer selection.
   */
  setComposerModel(model) {
    this.composerModel = model !== null && model !== void 0 && typeof model.providerId === "string" && model.providerId !== "" ? { providerId: model.providerId, modelId: model.modelId } : null;
  }
  /** Apply the persisted model configuration (Settings page / plugin options). */
  setConfig(config) {
    this.mode = config.mode === "custom" ? "custom" : "composer";
    this.customModel = this.mode === "custom" ? parseModelRef(config.customModel) : null;
  }
  getMode() {
    return this.mode;
  }
  /**
   * Selected model for the active mode. In custom mode this is the
   * configured custom model (never the composer model); null when unset.
   */
  getSelectedModel() {
    return this.mode === "custom" ? this.customModel : this.composerModel;
  }
  /** List the models configured in the host. */
  async listModels() {
    return Promise.resolve(this.catalog.List());
  }
  /** Check whether a model is present in the host catalog. */
  async isModelAvailable(providerId, modelId) {
    const models = await this.listModels();
    return models.some((m) => m.providerId === providerId && m.modelId === modelId);
  }
  /**
   * Run the optimization for `prompt` through the configured model.
   * Never throws for catalog/selection/availability/timeout problems —
   * those come back as `{ ok: false, error }` with distinct messages.
   */
  async optimize(prompt, options = {}) {
    try {
      const models = await this.listModels();
      if (models.length === 0) {
        throw new NoModelsAvailableError();
      }
      let model;
      if (this.mode === "custom") {
        if (this.customModel === null) {
          throw new CustomModelNotConfiguredError();
        }
        model = this.customModel;
      } else {
        model = this.composerModel;
        if (model === null) {
          throw new ModelNotSelectedError();
        }
      }
      const available = models.some(
        (m) => m.providerId === model.providerId && m.modelId === model.modelId
      );
      if (!available) {
        if (this.mode === "custom") {
          throw new CustomModelUnavailableError(model.providerId, model.modelId);
        }
        throw new ModelUnavailableError(model.providerId, model.modelId);
      }
      const text = await this.completion.complete(
        {
          model,
          prompt,
          directory: options.directory,
          signal: options.signal,
          requestTimeoutMs: options.requestTimeoutMs
        },
        options.signal
      );
      if (typeof text !== "string" || text.trim() === "") {
        throw new Error("Model returned an empty response");
      }
      return { ok: true, text };
    } catch (err) {
      const info = describeErrorInfo(err);
      return { ok: false, error: info.error, code: info.code, details: info.details };
    }
  }
};

// gui/src/host-completion.ts
var HostCompletionTimeoutError = class extends Error {
  constructor(message, timeoutMs) {
    super(message);
    __publicField(this, "timeoutMs");
    this.name = "HostCompletionTimeoutError";
    this.timeoutMs = timeoutMs;
  }
};
var HostCompletionAbortError = class extends Error {
  constructor(message = "Model request was cancelled") {
    super(message);
    this.name = "AbortError";
  }
};
var HostCompletionError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "HostCompletionError";
  }
};
var GENERATE_TEXT_PATH = "/api/experimental/generate/text";
var DEFAULT_REQUEST_TIMEOUT_MS = 12e4;
function asRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : null;
}
function extractAssistantText(json) {
  const candidates = Array.isArray(json) ? json : [json];
  const texts = [];
  for (const item of candidates) {
    const message = asRecord(item);
    if (message === null) continue;
    const info = asRecord(message.info);
    const role = info?.role ?? message.role;
    if (role !== void 0 && role !== "assistant") continue;
    const parts = Array.isArray(message.parts) ? message.parts : [];
    for (const part of parts) {
      const record = asRecord(part);
      if (record !== null && record.type === "text" && typeof record.text === "string" && record.text.trim() !== "") {
        texts.push(record.text);
      }
    }
  }
  return texts.length > 0 ? texts.join("\n") : null;
}
function extractGeneratedText(json) {
  const root = asRecord(json);
  if (root === null) return null;
  const data = asRecord(root.data);
  const candidates = [
    data === null ? void 0 : data.text,
    root.text,
    root.data
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim() !== "") return candidate;
  }
  return extractAssistantText(json);
}
function describeFailure(action, response) {
  const detail = response.error ?? (response.text ? response.text.slice(0, 200) : "");
  return `Failed to ${action}: HTTP ${response.status}${detail !== "" ? ` \u2014 ${detail}` : ""}`;
}
function isAborted(signal) {
  return signal !== void 0 && signal.aborted;
}
function withAbortAndTimeout(pending, timeoutMs, signal) {
  return new Promise((resolve, reject) => {
    if (isAborted(signal)) {
      reject(new HostCompletionAbortError());
      return;
    }
    let timer;
    const onAbort = () => {
      if (timer !== void 0) clearTimeout(timer);
      reject(new HostCompletionAbortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      reject(
        new HostCompletionTimeoutError(
          `Model request timed out after ${Math.round(timeoutMs / 1e3)}s`,
          timeoutMs
        )
      );
    }, timeoutMs);
    const cleanup = () => {
      if (timer !== void 0) clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };
    pending.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (err) => {
        cleanup();
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    );
  });
}
async function completeViaHostServer(options, request) {
  const server = options.server;
  if (server === void 0 || typeof server.RequestAsync !== "function") {
    throw new HostCompletionError("Server service is not available in this OpenCode build");
  }
  const directory = request.directory ?? options.directory;
  const timeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const callOptions = {
    ...directory !== void 0 ? { directory } : {},
    // Server-side per-request deadline, seconds, valid range 1..300.
    timeout: Math.min(300, Math.max(1, Math.ceil(timeoutMs / 1e3)))
  };
  if (isAborted(request.signal)) throw new HostCompletionAbortError();
  const body = { prompt: request.prompt };
  if (request.providerId !== "" && request.modelId !== "") {
    body.model = { id: request.modelId, providerID: request.providerId };
  }
  const pending = server.RequestAsync("POST", GENERATE_TEXT_PATH, body, callOptions);
  const response = await withAbortAndTimeout(pending, timeoutMs, request.signal);
  if (!response.ok) {
    throw new HostCompletionError(describeFailure("generate text", response));
  }
  const text = extractGeneratedText(response.json);
  if (text === null) {
    throw new HostCompletionError(
      "Server did not return generated text for the optimization request"
    );
  }
  return text;
}

// gui/src/host-signals.ts
function attachSignal(signal, listener) {
  if (signal === null || signal === void 0) return () => {
  };
  let connection;
  if (typeof signal.Connect === "function") {
    connection = signal.Connect(listener);
  } else if (typeof signal.subscribe === "function") {
    connection = signal.subscribe(listener);
  } else if (typeof signal.on === "function") {
    connection = signal.on(listener);
  } else {
    return () => {
    };
  }
  if (connection !== null && typeof connection === "object" && typeof connection.Disconnect === "function") {
    const conn = connection;
    return () => {
      conn.Disconnect?.();
    };
  }
  return () => {
  };
}

// gui/src/i18n.ts
var MESSAGES_EN = {
  "settings.title": "Prompt Optimizer",
  "settings.description": "Choose which model rewrites your composer draft",
  "settings.sectionModel": "Model",
  "settings.useCustomModel.title": "Use a custom model",
  "settings.useCustomModel.description": "When off, optimization uses the model selected in the composer.",
  "settings.customModel.title": "Custom model",
  "settings.customModel.description": "Used only when the switch above is on. A missing model is reported as an error and never replaced by the composer model.",
  "settings.chooseModel": "Choose a model",
  "settings.sectionProjectContext": "Project Context",
  "settings.sectionSessionContext": "Session Context",
  "settings.sectionRequest": "Request",
  "settings.contextEnabled.title": "Include project context",
  "settings.contextEnabled.description": "Attach AGENTS.md, README files and documentation to the optimization request.",
  "settings.contextMaxChars.title": "Maximum context characters",
  "settings.contextMaxChars.description": "Rough upper limit for the collected project context.",
  "settings.contextMaxFileKb.title": "Maximum file size (KiB)",
  "settings.contextMaxFileKb.description": "Individual context files larger than this are skipped.",
  "settings.contextIncludeMentions.title": "Include mentioned files",
  "settings.contextIncludeMentions.description": "Read files mentioned with @ in the draft.",
  "settings.contextDocDirectories.title": "Documentation directories",
  "settings.contextDocDirectories.description": "Comma-separated directories whose Markdown files are collected.",
  "settings.contextExcludedKeywords.title": "Excluded keywords",
  "settings.contextExcludedKeywords.description": "Comma-separated keywords; files whose paths contain them are skipped.",
  "settings.sessionContextMessages.title": "Recent conversation messages",
  "settings.sessionContextMessages.description": "How many recent conversation messages to include. Set to 0 to disable.",
  "settings.sessionContextMaxChars.title": "Conversation character limit",
  "settings.sessionContextMaxChars.description": "Rough upper limit for the collected conversation text.",
  "settings.requestTimeoutSeconds.title": "Request timeout (seconds)",
  "settings.requestTimeoutSeconds.description": "How long to wait for the model before giving up.",
  "pill.idle": "Optimize Prompt",
  "pill.running": "Optimizing...",
  "pill.succeeded": "Optimized",
  "pill.failed": "Optimization failed",
  "pill.cancelled": "Cancelled",
  "pill.title": "Optimize the composer draft into a structured prompt",
  "row.optimize.label": "Optimize",
  "row.optimize.detail": "Rewrite the draft into a structured prompt",
  "row.cancel.label": "Cancel",
  "row.cancel.detail": "Stop the running optimization",
  "row.undo.label": "Undo",
  "row.undo.detail": "Restore the original draft",
  "command.group": "Prompt Optimizer",
  "command.optimize.title": "Optimize Prompt",
  "command.optimize.description": "Rewrite the composer draft into a structured prompt",
  "command.cancel.title": "Cancel Optimization",
  "command.cancel.description": "Cancel the running optimization",
  "command.undo.title": "Undo Optimization",
  "command.undo.description": "Restore the original draft text",
  "toast.failedTitle": "Optimization failed",
  "toast.emptyDraftTitle": "Nothing to optimize",
  "toast.emptyDraftDescription": "Type a draft prompt first.",
  "error.noModels": "No models available. Configure models in OpenCode settings.",
  "error.noSelection": "No model selected. Please choose a model first.",
  "error.modelUnavailable": "Model {{modelId}} ({{providerId}}) is no longer available.",
  "error.customNotConfigured": 'Custom model is enabled, but no valid custom model is selected. Choose one in Settings -> Prompt Optimizer, or turn off "Use a custom model".',
  "error.customUnavailable": "Custom model {{modelId}} ({{providerId}}) is not available. Pick another custom model in Settings -> Prompt Optimizer.",
  "error.timeout": "Model call timed out. Please try again, or raise the timeout in the plugin settings.",
  "error.cancelled": "Model call was cancelled.",
  "error.emptyResponse": "Model returned an empty response.",
  "error.failed": "Model call failed: {{message}}"
};
var MESSAGE_KEYS = Object.keys(MESSAGES_EN);
function interpolate(template, args) {
  if (args === void 0) return template;
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (whole, name) => {
    const value = args[name];
    return value === void 0 ? "" : String(value);
  });
}
function createTranslator(host) {
  return (key, args) => {
    if (host !== void 0) {
      try {
        const localized = host.T(key, args);
        if (typeof localized === "string" && localized !== "" && localized !== key) {
          return localized;
        }
      } catch {
      }
    }
    const fallback = MESSAGES_EN[key];
    if (fallback === void 0) return key;
    return interpolate(fallback, args);
  };
}
function errorMessageKey(code) {
  switch (code) {
    case "no-models":
      return "error.noModels";
    case "no-selection":
      return "error.noSelection";
    case "model-unavailable":
      return "error.modelUnavailable";
    case "custom-not-configured":
      return "error.customNotConfigured";
    case "custom-unavailable":
      return "error.customUnavailable";
    case "timeout":
      return "error.timeout";
    case "cancelled":
      return "error.cancelled";
    case "empty-response":
      return "error.emptyResponse";
    default:
      return "error.failed";
  }
}

// gui/src/state-machine.ts
var nextId = 0;
function createOperation(originalText) {
  return {
    id: `opt-${++nextId}-${Date.now()}`,
    state: "running",
    originalText,
    startedAt: Date.now()
  };
}
var VALID_TRANSITIONS = {
  idle: ["running"],
  running: ["succeeded", "failed", "cancelled"],
  succeeded: [],
  failed: [],
  cancelled: []
};
function canTransition(from, to) {
  return VALID_TRANSITIONS[from].includes(to);
}
function transition(op, to, error) {
  if (!canTransition(op.state, to)) {
    return null;
  }
  const updated = { ...op, state: to };
  if (error) {
    updated.error = error;
  }
  return updated;
}
var UndoStack = class {
  constructor() {
    __publicField(this, "stack", []);
  }
  /**
   * Push an operation onto the undo stack.
   */
  push(op) {
    this.stack.push(op);
  }
  /**
   * Pop the most recent operation and return its original text.
   * Returns null if the stack is empty.
   */
  pop() {
    const op = this.stack.pop();
    return op?.originalText ?? null;
  }
  /**
   * Peek at the most recent operation without removing it.
   */
  peek() {
    return this.stack[this.stack.length - 1] ?? null;
  }
  /**
   * Check if the stack is empty.
   */
  isEmpty() {
    return this.stack.length === 0;
  }
  /**
   * Clear the entire stack.
   */
  clear() {
    this.stack = [];
  }
  /**
   * Get the current stack depth.
   */
  size() {
    return this.stack.length;
  }
};
function isLatestOperation(opId, latestOpId) {
  return latestOpId !== null && opId === latestOpId;
}
function shouldWriteBack(op, currentComposerText, latestOpId) {
  if (op.state !== "succeeded") {
    return { write: false, reason: `Operation state is ${op.state}, not succeeded` };
  }
  if (!isLatestOperation(op.id, latestOpId)) {
    return { write: false, reason: "Operation is no longer the latest" };
  }
  if (currentComposerText !== op.originalText) {
    return {
      write: false,
      reason: "Composer text has been modified since optimization started"
    };
  }
  return { write: true, reason: "All checks passed" };
}

// gui/src/gui-controller.ts
var GuiController = class {
  constructor(deps) {
    __publicField(this, "deps");
    __publicField(this, "undoStack", new UndoStack());
    __publicField(this, "cancelledOpIds", /* @__PURE__ */ new Set());
    __publicField(this, "status", "idle");
    __publicField(this, "latestOpId", null);
    __publicField(this, "activeOp", null);
    __publicField(this, "abort", null);
    __publicField(this, "lastError", null);
    /** Set when the user edits the composer while an operation is running. */
    __publicField(this, "editedWhileRunning", false);
    /** Guard so our own SetText does not count as a user edit. */
    __publicField(this, "selfWriting", false);
    this.deps = deps;
  }
  getStatus() {
    return this.status;
  }
  /**
   * The i18n message key for the current status, resolved to the interface
   * language by the host I18n service (see src/i18n.ts).
   */
  statusKey() {
    switch (this.status) {
      case "running":
        return "pill.running";
      case "succeeded":
        return "pill.succeeded";
      case "failed":
        return "pill.failed";
      case "cancelled":
        return "pill.cancelled";
      default:
        return "pill.idle";
    }
  }
  getLastError() {
    return this.lastError;
  }
  canUndo() {
    return !this.undoStack.isEmpty();
  }
  notify() {
    try {
      this.deps.onStateChange?.();
    } catch {
    }
  }
  /**
   * Start an optimization for the current composer draft.
   * Returns false when one is already running or the draft is empty.
   */
  start() {
    if (this.status === "running") return false;
    const draft = this.deps.getComposerText();
    if (draft.trim() === "") return false;
    const op = createOperation(draft);
    this.latestOpId = op.id;
    this.activeOp = op;
    this.lastError = null;
    this.editedWhileRunning = false;
    this.status = "running";
    this.notify();
    const controller = new AbortController();
    this.abort = controller;
    void this.run(op, controller.signal);
    return true;
  }
  /** Mark the running operation cancelled and stop its polling. */
  cancel() {
    if (this.status !== "running" || this.activeOp === null) return;
    const opId = this.activeOp.id;
    this.cancelledOpIds.add(opId);
    const cancelled = transition(this.activeOp, "cancelled");
    if (cancelled !== null) this.activeOp = cancelled;
    this.status = "cancelled";
    this.abort?.abort();
    this.notify();
  }
  /**
   * Composer text changed. While an operation runs this marks it stale so
   * a late result can never overwrite the user's new text. Outside a run,
   * any edit returns the pill to its idle state.
   */
  onComposerTextChanged() {
    if (this.selfWriting) return;
    if (this.status === "running") {
      this.editedWhileRunning = true;
      return;
    }
    if (this.status !== "idle") {
      this.status = "idle";
      this.lastError = null;
      this.notify();
    }
  }
  /** The prompt was submitted while running: treat it as a cancellation. */
  onSubmitted() {
    if (this.status === "running") this.cancel();
  }
  /**
   * The active session changed (or the routed session became undefined).
   * Cancels any in-flight run, drops its late result, clears undo history
   * and returns to idle so nothing from the previous session leaks into
   * the new one's composer.
   */
  onSessionChanged() {
    const running = this.activeOp;
    if (running !== null) this.cancelledOpIds.add(running.id);
    this.abort?.abort();
    this.abort = null;
    this.activeOp = null;
    this.latestOpId = null;
    this.undoStack.clear();
    this.status = "idle";
    this.lastError = null;
    this.editedWhileRunning = false;
    this.notify();
  }
  /** Restore the original draft text of the last successful optimization. */
  undo() {
    const original = this.undoStack.pop();
    if (original === null) return null;
    this.markSelfWrite(original);
    if (this.status !== "running") this.status = "idle";
    this.lastError = null;
    this.notify();
    return original;
  }
  markSelfWrite(text) {
    this.selfWriting = true;
    try {
      this.deps.setComposerText(text);
    } finally {
      this.selfWriting = false;
    }
  }
  async run(op, signal) {
    let outcome;
    try {
      outcome = await this.deps.runOptimization(op.originalText, signal);
    } catch (err) {
      outcome = {
        ok: false,
        error: err instanceof Error ? err.message : String(err)
      };
    }
    this.settle(op, outcome);
  }
  settle(op, outcome) {
    if (this.cancelledOpIds.has(op.id)) return;
    if (this.latestOpId !== null && op.id !== this.latestOpId) return;
    if (!outcome.ok) {
      const failed = transition(op, "failed", outcome.error);
      if (failed === null) return;
      this.activeOp = failed;
      this.lastError = outcome.error ?? null;
      this.status = "failed";
      this.notify();
      return;
    }
    const succeeded = transition(op, "succeeded");
    if (succeeded === null) return;
    this.activeOp = succeeded;
    const decision = shouldWriteBack(
      succeeded,
      this.deps.getComposerText(),
      this.latestOpId
    );
    if (!decision.write || this.editedWhileRunning) {
      this.notify();
      return;
    }
    this.undoStack.push(succeeded);
    this.markSelfWrite(outcome.text ?? "");
    this.status = "succeeded";
    this.notify();
  }
};

// gui/src/prompt-assembler.ts
var OPTIMIZATION_SYSTEM_PROMPT = `You are a prompt optimization assistant. Your task is to rewrite the user's draft prompt into a structured, clear, and actionable prompt.

Rules:
1. Preserve the user's original intent and explicit requirements exactly.
2. Preserve all @-mentions and file references.
3. Do NOT invent project facts, file paths, or technical details not present in the draft or provided context.
4. If information is insufficient, list the missing items under "Open Questions" instead of guessing.
5. When a Recent Conversation section is present, resolve references in the draft (such as "the error above", "do the same", or pronouns) using it, and write the rewritten prompt so it is understandable on its own without the conversation.
6. Output in the exact structure below.

Output format:
## Goal
<one sentence describing the user's goal>

## Constraints
<bullet list of constraints the user stated or implied>

## Deliverables
<bullet list of what the model should produce>

## Acceptance Criteria
<bullet list of how to verify the output is correct>

## Open Questions
<bullet list of items needing user confirmation, or "None" if none>`;
function buildOptimizationRequest(draft, contextBlock = "", sessionBlock = "") {
  const parts = [];
  parts.push(OPTIMIZATION_SYSTEM_PROMPT);
  parts.push("---");
  parts.push("## User Draft\n" + draft.trim());
  const session = sessionBlock.trim();
  if (session !== "") {
    parts.push("---");
    parts.push(session);
  }
  if (contextBlock) {
    parts.push("---");
    parts.push("## Project Context");
    parts.push(contextBlock);
  }
  return parts.join("\n\n");
}
function extractMentions(draft) {
  const regex = /@([\w./_-]+)/g;
  const mentions = /* @__PURE__ */ new Set();
  let match;
  while ((match = regex.exec(draft)) !== null) {
    mentions.add(match[1]);
  }
  return [...mentions];
}

// gui/src/settings-schema.ts
var SETTINGS_SCHEMA = [
  {
    key: "modelMode",
    group: "model",
    label: "model-mode",
    default: "composer",
    optionKey: "modelMode",
    titleKey: "settings.useCustomModel.title",
    descriptionKey: "settings.useCustomModel.description",
    id: "prompt-optimizer.use-custom-model"
  },
  {
    key: "customModel",
    group: "model",
    label: "model",
    default: "",
    optionKey: "model",
    titleKey: "settings.customModel.title",
    descriptionKey: "settings.customModel.description",
    id: "prompt-optimizer.custom-model"
  },
  {
    key: "contextEnabled",
    group: "projectContext",
    label: "boolean",
    default: true,
    optionKey: "contextEnabled",
    titleKey: "settings.contextEnabled.title",
    descriptionKey: "settings.contextEnabled.description"
  },
  {
    key: "contextMaxChars",
    group: "projectContext",
    label: "number",
    default: 8e3,
    min: 1e3,
    max: 5e4,
    step: 500,
    optionKey: "contextMaxChars",
    titleKey: "settings.contextMaxChars.title",
    descriptionKey: "settings.contextMaxChars.description"
  },
  {
    key: "contextMaxFileKb",
    group: "projectContext",
    label: "number",
    default: 32,
    min: 4,
    max: 1024,
    step: 4,
    optionKey: "contextMaxFileKb",
    titleKey: "settings.contextMaxFileKb.title",
    descriptionKey: "settings.contextMaxFileKb.description"
  },
  {
    key: "contextIncludeMentions",
    group: "projectContext",
    label: "boolean",
    default: true,
    optionKey: "contextIncludeMentions",
    titleKey: "settings.contextIncludeMentions.title",
    descriptionKey: "settings.contextIncludeMentions.description"
  },
  {
    key: "contextDocDirectories",
    group: "projectContext",
    label: "string-list",
    default: ["doc", "docs"],
    optionKey: "contextDocDirectories",
    titleKey: "settings.contextDocDirectories.title",
    descriptionKey: "settings.contextDocDirectories.description"
  },
  {
    key: "contextExcludedKeywords",
    group: "projectContext",
    label: "string-list",
    default: [".env", ".git/", "key", "secret", "credential", "password", "token", "auth"],
    optionKey: "contextExcludedKeywords",
    titleKey: "settings.contextExcludedKeywords.title",
    descriptionKey: "settings.contextExcludedKeywords.description"
  },
  {
    key: "sessionContextMessages",
    group: "sessionContext",
    label: "number",
    default: 6,
    min: 0,
    max: 40,
    step: 1,
    optionKey: "sessionContextMessages",
    titleKey: "settings.sessionContextMessages.title",
    descriptionKey: "settings.sessionContextMessages.description"
  },
  {
    key: "sessionContextMaxChars",
    group: "sessionContext",
    label: "number",
    default: 6e3,
    min: 500,
    max: 5e4,
    step: 500,
    optionKey: "sessionContextMaxChars",
    titleKey: "settings.sessionContextMaxChars.title",
    descriptionKey: "settings.sessionContextMaxChars.description"
  },
  {
    key: "requestTimeoutSeconds",
    group: "request",
    label: "number",
    default: 120,
    min: 5,
    max: 300,
    step: 5,
    optionKey: "requestTimeoutSeconds",
    titleKey: "settings.requestTimeoutSeconds.title",
    descriptionKey: "settings.requestTimeoutSeconds.description"
  }
];
var DEFAULT_SETTINGS = buildDefaults();
var LEGACY_OPTION_KEYS = {
  model: "customModel"
};
var LEGACY_STORED_KEYS = {
  mode: "modelMode"
};
function buildDefaults() {
  const defaults = {};
  for (const def of SETTINGS_SCHEMA) {
    defaults[def.key] = Array.isArray(def.default) ? [...def.default] : def.default;
  }
  return defaults;
}
function parseStringList(value) {
  const items = Array.isArray(value) ? value.filter((item) => typeof item === "string") : typeof value === "string" ? value.split(",") : [];
  const result = [];
  for (const raw of items) {
    const item = raw.trim();
    if (item !== "" && !result.includes(item)) {
      result.push(item);
    }
  }
  return result;
}
function clampNumber(value, def) {
  const rounded = Math.round(value);
  const min = def.min ?? -Infinity;
  const max = def.max ?? Infinity;
  return Math.min(max, Math.max(min, rounded));
}
function coerceSetting(def, value) {
  switch (def.label) {
    case "model-mode":
      return value === "custom" ? "custom" : "composer";
    case "model":
      return typeof value === "string" ? value.trim() : "";
    case "boolean":
      return typeof value === "boolean" ? value : void 0;
    case "number": {
      if (typeof value !== "number" || !Number.isFinite(value)) return void 0;
      return clampNumber(value, def);
    }
    case "string-list":
      if (typeof value === "string" || Array.isArray(value)) return parseStringList(value);
      return void 0;
  }
}
function readSource(source) {
  return source ?? {};
}
function resolveSettings(options, stored) {
  const opts = readSource(options);
  const storedRecord = typeof stored === "object" && stored !== null && !Array.isArray(stored) ? stored : void 0;
  const result = {};
  for (const def of SETTINGS_SCHEMA) {
    let value = Array.isArray(def.default) ? [...def.default] : def.default;
    const optionKey = def.optionKey ?? def.key;
    const legacyOption = Object.keys(LEGACY_OPTION_KEYS).find(
      (alias) => LEGACY_OPTION_KEYS[alias] === def.key
    );
    const optionValue = opts[optionKey] !== void 0 ? opts[optionKey] : legacyOption !== void 0 ? opts[legacyOption] : void 0;
    if (optionValue !== void 0) {
      const coerced = coerceSetting(def, optionValue);
      if (coerced !== void 0) value = coerced;
    }
    if (storedRecord !== void 0) {
      const legacyStored = Object.keys(LEGACY_STORED_KEYS).find(
        (alias) => LEGACY_STORED_KEYS[alias] === def.key
      );
      const storedValue = storedRecord[def.key] !== void 0 ? storedRecord[def.key] : legacyStored !== void 0 ? storedRecord[legacyStored] : void 0;
      if (storedValue !== void 0) {
        const coerced = coerceSetting(def, storedValue);
        if (coerced !== void 0) value = coerced;
      }
    }
    result[def.key] = value;
  }
  return result;
}
function contextConfigFrom(settings) {
  return {
    enabled: settings.contextEnabled,
    maxChars: settings.contextMaxChars,
    includeMentions: settings.contextIncludeMentions,
    maxFileBytes: settings.contextMaxFileKb * 1024,
    docDirectories: [...settings.contextDocDirectories],
    excludedKeywords: [...settings.contextExcludedKeywords]
  };
}

// gui/src/types.ts
var DEFAULT_CONTEXT_CONFIG = contextConfigFrom(DEFAULT_SETTINGS);

// gui/src/context-collector.ts
function isExcluded(filename, keywords = DEFAULT_CONTEXT_CONFIG.excludedKeywords) {
  const lower = filename.toLowerCase();
  return keywords.some(
    (keyword) => keyword !== "" && lower.includes(keyword.toLowerCase())
  );
}
async function collectContext(projectDir, mentionedFiles = [], config = DEFAULT_CONTEXT_CONFIG, workspace) {
  if (!config.enabled || workspace === void 0) {
    return { readmes: {}, topLevelEntries: [], mentionedFiles: {} };
  }
  const context = {
    readmes: {},
    topLevelEntries: [],
    mentionedFiles: {},
    docFiles: {}
  };
  const docFiles = context.docFiles ?? {};
  let totalChars = 0;
  const keywords = config.excludedKeywords;
  const maxFileBytes = config.maxFileBytes ?? DEFAULT_CONTEXT_CONFIG.maxFileBytes;
  const agentsPath = joinPath(projectDir, "AGENTS.md");
  const agentsContent = await safeReadFile(workspace, agentsPath, maxFileBytes);
  if (agentsContent !== null && !isExcluded("AGENTS.md", keywords)) {
    context.agentsMd = agentsContent;
    totalChars += agentsContent.length;
  }
  try {
    const entries = await workspace.ListDirAsync(projectDir);
    for (const entry of entries) {
      const name = entry.name || basename(entry.path);
      context.topLevelEntries.push(name);
      if (totalChars >= config.maxChars) continue;
      if (/^README/i.test(name) && !isExcluded(name, keywords)) {
        const filePath = entry.path || joinPath(projectDir, name);
        const content = await safeReadFile(workspace, filePath, maxFileBytes);
        if (content !== null) {
          context.readmes[name] = content;
          totalChars += content.length;
        }
      }
    }
  } catch {
  }
  for (const docDir of config.docDirectories) {
    if (totalChars >= config.maxChars) break;
    if (docDir.trim() === "") continue;
    try {
      const entries = await workspace.ListDirAsync(joinPath(projectDir, docDir));
      const names = entries.filter((entry) => !entry.isDir && entry.name.toLowerCase().endsWith(".md")).map((entry) => entry.name || basename(entry.path)).sort();
      for (const name of names) {
        if (totalChars >= config.maxChars) break;
        if (isExcluded(name, keywords)) continue;
        const filePath = joinPath(joinPath(projectDir, docDir), name);
        const content = await safeReadFile(workspace, filePath, maxFileBytes);
        if (content === null) continue;
        docFiles[`${docDir}/${name}`] = content;
        totalChars += content.length;
      }
    } catch {
    }
  }
  if (config.includeMentions) {
    for (const filePath of mentionedFiles) {
      if (totalChars >= config.maxChars) break;
      const targetPath = joinPath(projectDir, filePath);
      if (isExcluded(basename(targetPath), keywords)) continue;
      const content = await safeReadFile(workspace, targetPath, maxFileBytes);
      if (content !== null) {
        context.mentionedFiles[filePath] = content;
        totalChars += content.length;
      }
    }
  }
  return context;
}
function formatContext(context) {
  const parts = [];
  if (context.agentsMd) {
    parts.push(`### AGENTS.md
${context.agentsMd}`);
  }
  for (const [name, content] of Object.entries(context.readmes)) {
    parts.push(`### ${name}
${content}`);
  }
  if (context.topLevelEntries.length > 0) {
    parts.push(`### Top-level entries
${context.topLevelEntries.join(", ")}`);
  }
  if (context.docFiles !== void 0) {
    for (const [name, content] of Object.entries(context.docFiles)) {
      parts.push(`### ${name}
${content}`);
    }
  }
  for (const [name, content] of Object.entries(context.mentionedFiles)) {
    parts.push(`### Mentioned: ${name}
${content}`);
  }
  return parts.join("\n\n");
}
async function safeReadFile(workspace, filePath, maxFileBytes) {
  try {
    const info = await workspace.StatAsync(filePath);
    if (!info.exists || info.isDir) return null;
    if (info.size > maxFileBytes) return null;
    const result = await workspace.ReadFileAsync(filePath);
    return typeof result?.text === "string" ? result.text : null;
  } catch {
    return null;
  }
}
function joinPath(dir, name) {
  const base = dir.replace(/[\\/]+$/, "");
  const suffix = name.replace(/^[\\/]+/, "");
  return base === "" ? suffix : `${base}/${suffix}`;
}
function basename(path) {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

// gui/src/session-context.ts
function asRecord2(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : null;
}
function normalizeSessionMessages(messages) {
  const list = Array.isArray(messages) ? messages : [];
  const result = [];
  for (const item of list) {
    const record = asRecord2(item);
    if (record === null) continue;
    const info = asRecord2(record.info);
    const roleSource = record.role ?? info?.role;
    const role = roleSource === "user" || roleSource === "assistant" ? roleSource : null;
    if (role === null) continue;
    const texts = [];
    const content = record.content;
    if (typeof content === "string") {
      if (content.trim() !== "") texts.push(content);
    } else if (Array.isArray(content)) {
      for (const part of content) {
        const partRecord = asRecord2(part);
        if (partRecord !== null && partRecord.type === "text" && typeof partRecord.text === "string" && partRecord.text.trim() !== "") {
          texts.push(partRecord.text);
        }
      }
    }
    const parts = record.parts;
    if (Array.isArray(parts)) {
      for (const part of parts) {
        const partRecord = asRecord2(part);
        if (partRecord !== null && partRecord.type === "text" && typeof partRecord.text === "string" && partRecord.text.trim() !== "") {
          texts.push(partRecord.text);
        }
      }
    }
    const text = texts.join("\n").trim();
    if (text !== "") result.push({ role, text });
  }
  return result;
}
function selectRecentMessages(messages, maxMessages, maxChars) {
  if (maxMessages <= 0 || messages.length === 0) return [];
  const recent = messages.slice(Math.max(0, messages.length - maxMessages));
  let budget = Math.max(0, maxChars);
  const kept = [];
  for (let i = recent.length - 1; i >= 0; i--) {
    const message = recent[i];
    const cost = message.text.length + 1;
    if (cost > budget) break;
    budget -= cost;
    kept.unshift(message);
  }
  return kept;
}
function formatSessionContext(messages) {
  const lines = messages.filter((message) => message.text.trim() !== "").map((message) => `[${message.role}] ${message.text}`);
  if (lines.length === 0) return "";
  return `## Recent Conversation

${lines.join("\n\n")}`;
}
async function collectSessionContext(server, sessionId, settings) {
  if (settings.sessionContextMessages <= 0) return "";
  if (server === void 0 || sessionId === null || sessionId === void 0 || sessionId === "") {
    return "";
  }
  try {
    const id = typeof server.EncodeUri === "function" ? server.EncodeUri(sessionId) : encodeURIComponent(sessionId);
    const response = await server.RequestAsync(
      "GET",
      `/api/session/${id}/message`,
      void 0,
      void 0
    );
    if (!response.ok || response.status < 200 || response.status >= 300) return "";
    const messages = normalizeSessionMessages(extractMessageList(response.json));
    const recent = selectRecentMessages(
      messages,
      settings.sessionContextMessages,
      settings.sessionContextMaxChars
    );
    return formatSessionContext(recent);
  } catch {
    return "";
  }
}
function extractMessageList(json) {
  if (Array.isArray(json)) return json;
  const record = asRecord2(json);
  if (record !== null) {
    if (Array.isArray(record.messages)) return record.messages;
    if (Array.isArray(record.data)) return record.data;
    const data = asRecord2(record.data);
    if (data !== null && Array.isArray(data.messages)) return data.messages;
  }
  return [];
}

// gui/init.ts
function safe(fn) {
  try {
    return fn();
  } catch {
    return void 0;
  }
}
var GROUP_ORDER = ["model", "projectContext", "sessionContext", "request"];
function currentListValue(settings, key) {
  return settings[key];
}
function joinList(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === "string").join(", ") : "";
}
var init_default = import_plugin.default.defineWindow((ctx) => {
  const composer = ctx.GetService("Composer");
  const models = ctx.GetService("Models");
  const sessions = ctx.GetService("Sessions");
  const server = ctx.GetService("Server");
  const workspace = ctx.GetService("Workspace");
  const store = ctx.GetService("Store");
  if (composer === void 0) {
    console.error("[prompt-optimizer] Composer service is not available");
    return;
  }
  const directory = () => safe(() => composer.Directory());
  const toast = ctx.GetService("Toast");
  const toastError = (title, description) => {
    try {
      toast?.Error(title, description);
    } catch {
    }
  };
  const i18n = ctx.GetService("I18n");
  let t = createTranslator(i18n);
  const localizeError = (result) => {
    const args = {
      ...result.details ?? {},
      message: result.details?.message ?? result.error ?? ""
    };
    return t(errorMessageKey(result.code), args);
  };
  const settingsStore = safe(
    () => store?.Value("modelConfig", resolveSettings(ctx.options, void 0))
  );
  const refresh = ctx.CreateSignal();
  let settings = resolveSettings(ctx.options, safe(() => settingsStore?.Get()));
  let pill;
  const adapter = new ModelAdapter({
    catalog: {
      List: () => models === void 0 ? [] : safe(() => models.List()) ?? []
    },
    completion: {
      complete: (request) => completeViaHostServer(
        { server, directory: directory(), requestTimeoutMs: request.requestTimeoutMs },
        {
          providerId: request.model.providerId,
          modelId: request.model.modelId,
          prompt: request.prompt,
          directory: request.directory,
          signal: request.signal
        }
      )
    }
  });
  const applySettings = (next) => {
    settings = next;
    adapter.setConfig({ mode: next.modelMode, customModel: next.customModel });
    refresh.Fire();
    pill?.Refresh();
  };
  const saveSettings = (next) => {
    try {
      settingsStore?.Set(next);
    } catch (err) {
      console.error("[prompt-optimizer] failed to save settings", err);
    }
    applySettings(next);
  };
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
      adapter.setComposerModel(safe(() => composer.Model()) ?? null);
      const mentions = extractMentions(draft);
      const dir = directory();
      const context = dir !== void 0 ? await collectContext(dir, mentions, contextConfigFrom(settings), workspace) : void 0;
      const contextBlock = context !== void 0 ? formatContext(context) : "";
      const sessionId = safe(() => sessions?.Routed()?.id) ?? null;
      const sessionBlock = await collectSessionContext(server, sessionId, settings);
      const request = buildOptimizationRequest(draft, contextBlock, sessionBlock);
      const result = await adapter.optimize(request, {
        signal,
        directory: dir,
        requestTimeoutMs: settings.requestTimeoutSeconds * 1e3
      });
      if (!result.ok && controller.getStatus() !== "cancelled") {
        toastError(t("toast.failedTitle"), localizeError(result));
      }
      return result;
    },
    onStateChange: () => {
      pill?.Refresh();
    }
  });
  const startOptimization = () => {
    if (controller.start()) return;
    if (controller.getStatus() !== "running") {
      toastError(t("toast.emptyDraftTitle"), t("toast.emptyDraftDescription"));
    }
  };
  attachSignal(composer.TextChanged, () => controller.onComposerTextChanged());
  attachSignal(composer.Submitted, () => controller.onSubmitted());
  attachSignal(sessions?.RoutedChanged, () => controller.onSessionChanged());
  attachSignal(models?.Changed, () => {
    refresh.Fire();
    pill?.Refresh();
  });
  attachSignal(settingsStore?.Changed, (stored) => {
    applySettings(resolveSettings(ctx.options, stored));
  });
  const asContribution = (value) => value === void 0 ? void 0 : value;
  const listEditors = /* @__PURE__ */ new Map();
  for (const def of SETTINGS_SCHEMA) {
    if (def.label !== "string-list") continue;
    const editor = safe(() => ctx.CreateEditor(joinList(currentListValue(settings, def.key))));
    if (editor === void 0) continue;
    listEditors.set(def.key, editor);
    attachSignal(editor.Changed, () => {
      const parsed = parseStringList(editor.Text());
      const current = currentListValue(settings, def.key);
      const currentList = Array.isArray(current) ? current.filter((item) => typeof item === "string") : [];
      if (parsed.join("\0") === currentList.join("\0")) return;
      saveSettings({ ...settings, [def.key]: parsed });
    });
  }
  const syncListEditors = (current) => {
    for (const def of SETTINGS_SCHEMA) {
      if (def.label !== "string-list") continue;
      const editor = listEditors.get(def.key);
      if (editor === void 0) continue;
      const expected = currentListValue(current, def.key);
      const expectedList = Array.isArray(expected) ? expected : [];
      const parsed = parseStringList(editor.Text());
      if (parsed.join("\0") === expectedList.join("\0")) continue;
      const text = joinList(expectedList);
      if (editor.Text() !== text) editor.SetText(text);
    }
  };
  const GROUP_TITLE_KEYS = {
    model: "settings.sectionModel",
    projectContext: "settings.sectionProjectContext",
    sessionContext: "settings.sectionSessionContext",
    request: "settings.sectionRequest"
  };
  const rowIdOf = (def) => def.id ?? `prompt-optimizer.${def.key}`;
  const buildRow = (view, def, current, modelOptions) => {
    const rowProps = {
      id: rowIdOf(def),
      title: t(def.titleKey),
      description: t(def.descriptionKey)
    };
    switch (def.label) {
      case "model-mode":
        return ui.settingsRow(
          rowProps,
          ui.switch({
            checked: current.modelMode === "custom",
            onChange: view.Handler((event) => {
              saveSettings({
                ...current,
                modelMode: event.checked === true ? "custom" : "composer"
              });
            })
          })
        );
      case "model":
        return ui.settingsRow(
          rowProps,
          ui.select({
            value: current.customModel === "" ? void 0 : current.customModel,
            placeholder: t("settings.chooseModel"),
            options: modelOptions,
            disabled: current.modelMode !== "custom",
            onChange: view.Handler((event) => {
              if (typeof event.value === "string") {
                saveSettings({ ...current, customModel: event.value });
              }
            })
          })
        );
      case "boolean": {
        const checked = currentListValue(current, def.key);
        return ui.settingsRow(
          rowProps,
          ui.switch({
            checked: checked === true,
            onChange: view.Handler((event) => {
              saveSettings({ ...current, [def.key]: event.checked === true });
            })
          })
        );
      }
      case "number": {
        const value = currentListValue(current, def.key);
        return ui.settingsRow(
          rowProps,
          ui.slider({
            value: typeof value === "number" ? value : Number(def.default),
            min: def.min,
            max: def.max,
            step: def.step,
            showValue: true,
            // Only persist when the user releases the slider, not during a drag.
            onChange: (event) => {
              if (event.committed !== true) return;
              if (typeof event.numberValue !== "number") return;
              saveSettings({ ...current, [def.key]: event.numberValue });
            }
          })
        );
      }
      case "string-list": {
        const editor = listEditors.get(def.key);
        if (editor === void 0) return ui.settingsRow(rowProps);
        return ui.settingsRow(rowProps, ui.field({ editor }));
      }
    }
  };
  const registerSettingsPage = () => ctx.AddSettingsPage({
    id: "opencode-prompt-optimizer",
    title: t("settings.title"),
    description: t("settings.description"),
    icon: "sparkles",
    entries: SETTINGS_SCHEMA.map((def) => ({
      id: rowIdOf(def),
      title: t(def.titleKey),
      description: t(def.descriptionKey)
    })),
    render: (view) => view.Memo(
      "prompt-optimizer-settings",
      `${settingsStore?.Version() ?? 0}:${refresh.Version()}`,
      () => {
        const current = settings;
        syncListEditors(current);
        const catalog = safe(() => models?.List()) ?? [];
        const modelOptions = catalog.map((m) => ({
          value: formatModelRef({ providerId: m.providerId, modelId: m.modelId }),
          label: `${m.name} (${m.providerId})`
        }));
        const groups = GROUP_ORDER.map(
          (group) => ui.settingsList(
            { title: t(GROUP_TITLE_KEYS[group]) },
            SETTINGS_SCHEMA.filter((def) => def.group === group).map(
              (def) => buildRow(view, def, current, modelOptions)
            )
          )
        );
        return ui.col({}, groups);
      }
    )
  });
  const registerCommands = () => {
    const registered = [];
    const keep = (value) => {
      const contribution = asContribution(value);
      if (contribution !== void 0) registered.push(contribution);
    };
    keep(
      ctx.AddCommand({
        id: "prompt-optimizer.optimize",
        title: t("command.optimize.title"),
        description: t("command.optimize.description"),
        group: t("command.group"),
        run: () => {
          startOptimization();
        }
      })
    );
    keep(
      ctx.AddCommand({
        id: "prompt-optimizer.cancel",
        title: t("command.cancel.title"),
        description: t("command.cancel.description"),
        group: t("command.group"),
        run: () => {
          controller.cancel();
        }
      })
    );
    keep(
      ctx.AddCommand({
        id: "prompt-optimizer.undo",
        title: t("command.undo.title"),
        description: t("command.undo.description"),
        group: t("command.group"),
        run: () => {
          controller.undo();
        }
      })
    );
    return registered;
  };
  let settingsContribution = asContribution(registerSettingsPage());
  let commands = registerCommands();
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
  const pillHandle = ctx.AddComposerPill({
    id: "prompt-optimizer",
    order: 10,
    show: () => {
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
          }
        }
      ];
      if (status === "running") {
        rows.push({
          id: "cancel",
          label: t("row.cancel.label"),
          detail: t("row.cancel.detail"),
          run: () => {
            controller.cancel();
          }
        });
      }
      if (controller.canUndo()) {
        rows.push({
          id: "undo",
          label: t("row.undo.label"),
          detail: t("row.undo.detail"),
          run: () => {
            controller.undo();
          }
        });
      }
      return {
        label: t(controller.statusKey()),
        icon: "sparkles",
        tone: status === "running" ? "accent" : status === "failed" ? "danger" : void 0,
        title: t("pill.title"),
        rows
      };
    }
  });
  pill = pillHandle === void 0 ? void 0 : pillHandle;
});
