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
function normalizeModelConfig(value) {
  if (typeof value !== "object" || value === null) return null;
  const raw = value;
  if (raw.mode !== "composer" && raw.mode !== "custom") return null;
  if (raw.customModel !== void 0 && typeof raw.customModel !== "string") return null;
  const customModel = typeof raw.customModel === "string" ? raw.customModel.trim() : "";
  return { mode: raw.mode, customModel };
}
function configFromOptions(options) {
  const opts = options ?? {};
  const mode = opts.modelMode === "custom" ? "custom" : "composer";
  const customModel = typeof opts.model === "string" ? opts.model.trim() : "";
  return { mode, customModel };
}
function resolveModelConfig(options, stored) {
  return normalizeModelConfig(stored) ?? configFromOptions(options);
}

// gui/src/model-adapter.ts
var NoModelsAvailableError = class extends Error {
  constructor() {
    super("No models available. Configure models in OpenCode settings.");
    this.name = "NoModelsAvailableError";
  }
};
var ModelNotSelectedError = class extends Error {
  constructor() {
    super("No model selected. Please choose a model first.");
    this.name = "ModelNotSelectedError";
  }
};
var ModelUnavailableError = class extends Error {
  constructor(providerId, modelId) {
    super(`Model ${modelId} (${providerId}) is no longer available.`);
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
    this.name = "CustomModelNotConfiguredError";
  }
};
var CustomModelUnavailableError = class extends Error {
  constructor(providerId, modelId) {
    super(
      `Custom model ${modelId} (${providerId}) is not available. Pick another custom model in Settings -> Prompt Optimizer.`
    );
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
function describeError(err) {
  if (err instanceof NoModelsAvailableError || err instanceof ModelNotSelectedError || err instanceof ModelUnavailableError || err instanceof CustomModelNotConfiguredError || err instanceof CustomModelUnavailableError) {
    return err.message;
  }
  if (isAbortError(err)) return "Model call was cancelled.";
  if (isTimeoutError(err)) {
    return "Model call timed out. Please try again, or raise the timeout in the plugin settings.";
  }
  const message = err instanceof Error ? err.message : String(err);
  return `Model call failed: ${message}`;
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
        { model, prompt, directory: options.directory, signal: options.signal },
        options.signal
      );
      if (typeof text !== "string" || text.trim() === "") {
        throw new Error("Model returned an empty response");
      }
      return { ok: true, text };
    } catch (err) {
      return { ok: false, error: describeError(err) };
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
var SESSION_TITLE = "Prompt Optimizer";
var DEFAULT_POLL_INTERVAL_MS = 500;
var DEFAULT_REQUEST_TIMEOUT_MS = 12e4;
var PROMPT_CALL_TIMEOUT_SECONDS = 60;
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
function extractSessionId(json) {
  const record = asRecord(json) ?? asRecord(asRecord(json)?.data);
  if (record === null) return null;
  for (const key of ["id", "sessionID", "sessionId"]) {
    const value = record[key];
    if (typeof value === "string" && value !== "") return value;
  }
  return null;
}
function describeFailure(action, response) {
  const detail = response.error ?? (response.text ? response.text.slice(0, 200) : "");
  return `Failed to ${action}: HTTP ${response.status}${detail !== "" ? ` \u2014 ${detail}` : ""}`;
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function isAborted(signal) {
  return signal !== void 0 && signal.aborted;
}
async function completeViaHostServer(options, request) {
  const server = options.server;
  if (server === void 0 || typeof server.RequestAsync !== "function") {
    throw new HostCompletionError("Server service is not available in this OpenCode build");
  }
  const directory = request.directory ?? options.directory;
  const callOptions = directory !== void 0 ? { directory } : {};
  const timeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;
  const signal = request.signal;
  const created = await server.RequestAsync(
    "POST",
    "/api/session",
    { title: options.sessionTitle ?? SESSION_TITLE },
    { ...callOptions }
  );
  if (!created.ok) {
    throw new HostCompletionError(describeFailure("create optimization session", created));
  }
  const sessionId = extractSessionId(created.json);
  if (sessionId === null) {
    throw new HostCompletionError(
      "Server did not return a session id when creating the optimization session"
    );
  }
  const promptResponse = await server.RequestAsync(
    "POST",
    `/api/session/${encodeURIComponent(sessionId)}/prompt`,
    {
      model: { providerID: request.providerId, modelID: request.modelId },
      parts: [{ type: "text", text: request.prompt }]
    },
    { ...callOptions, timeout: PROMPT_CALL_TIMEOUT_SECONDS }
  );
  if (!promptResponse.ok) {
    throw new HostCompletionError(describeFailure("send prompt", promptResponse));
  }
  const immediate = extractAssistantText(promptResponse.json);
  if (immediate !== null) return immediate;
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  for (; ; ) {
    if (isAborted(signal)) throw new HostCompletionAbortError();
    if (Date.now() > deadline) {
      throw new HostCompletionTimeoutError(
        `Model request timed out after ${Math.round(timeoutMs / 1e3)}s`,
        timeoutMs
      );
    }
    await sleep(pollIntervalMs);
    if (isAborted(signal)) throw new HostCompletionAbortError();
    const poll = await server.RequestAsync(
      "GET",
      `/api/session/${encodeURIComponent(sessionId)}/message`,
      void 0,
      { ...callOptions }
    );
    if (!poll.ok) {
      throw new HostCompletionError(describeFailure("poll session messages", poll));
    }
    const text = extractAssistantText(poll.json);
    if (text !== null) return text;
  }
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
  getStatusLabel() {
    switch (this.status) {
      case "running":
        return "Optimizing...";
      case "succeeded":
        return "Optimized";
      case "failed":
        return "Optimization failed";
      case "cancelled":
        return "Cancelled";
      default:
        return "Optimize Prompt";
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
5. Output in the exact structure below.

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
function buildOptimizationRequest(draft, contextBlock) {
  const parts = [];
  parts.push(OPTIMIZATION_SYSTEM_PROMPT);
  parts.push("---");
  parts.push("## User Draft");
  parts.push(draft.trim());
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

// gui/src/types.ts
var DEFAULT_CONTEXT_CONFIG = {
  enabled: true,
  maxChars: 8e3,
  includeMentions: true
};
var EXCLUDED_PATTERNS = [
  /\.env/i,
  /\.git\//,
  /key/i,
  /secret/i,
  /credential/i,
  /password/i,
  /token/i,
  /auth/i
];

// gui/src/context-collector.ts
function isExcluded(filename) {
  return EXCLUDED_PATTERNS.some((pattern) => pattern.test(filename));
}
async function collectContext(projectDir, mentionedFiles = [], config = DEFAULT_CONTEXT_CONFIG, workspace) {
  if (!config.enabled || workspace === void 0) {
    return { readmes: {}, topLevelEntries: [], mentionedFiles: {} };
  }
  const context = {
    readmes: {},
    topLevelEntries: [],
    mentionedFiles: {}
  };
  let totalChars = 0;
  const agentsPath = joinPath(projectDir, "AGENTS.md");
  const agentsContent = await safeReadFile(workspace, agentsPath);
  if (agentsContent !== null && !isExcluded("AGENTS.md")) {
    context.agentsMd = agentsContent;
    totalChars += agentsContent.length;
  }
  try {
    const entries = await workspace.ListDirAsync(projectDir);
    for (const entry of entries) {
      const name = entry.name || basename(entry.path);
      context.topLevelEntries.push(name);
      if (totalChars >= config.maxChars) continue;
      if (/^README/i.test(name) && !isExcluded(name)) {
        const filePath = entry.path || joinPath(projectDir, name);
        const content = await safeReadFile(workspace, filePath);
        if (content !== null) {
          context.readmes[name] = content;
          totalChars += content.length;
        }
      }
    }
  } catch {
  }
  if (config.includeMentions) {
    for (const filePath of mentionedFiles) {
      if (totalChars >= config.maxChars) break;
      const targetPath = joinPath(projectDir, filePath);
      if (isExcluded(basename(targetPath))) continue;
      const content = await safeReadFile(workspace, targetPath);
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
  for (const [name, content] of Object.entries(context.mentionedFiles)) {
    parts.push(`### Mentioned: ${name}
${content}`);
  }
  return parts.join("\n\n");
}
var MAX_FILE_BYTES = 32 * 1024;
async function safeReadFile(workspace, filePath) {
  try {
    const info = await workspace.StatAsync(filePath);
    if (!info.exists || info.isDir) return null;
    if (info.size > MAX_FILE_BYTES) return null;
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

// gui/init.ts
function safe(fn) {
  try {
    return fn();
  } catch {
    return void 0;
  }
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
  const configStore = safe(
    () => store?.Value("modelConfig", resolveModelConfig(ctx.options, void 0))
  );
  const refresh = ctx.CreateSignal();
  let config = resolveModelConfig(ctx.options, safe(() => configStore?.Get()));
  let pill;
  const adapter = new ModelAdapter({
    catalog: {
      List: () => models === void 0 ? [] : safe(() => models.List()) ?? []
    },
    completion: {
      complete: (request) => completeViaHostServer(
        { server, directory: directory() },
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
  adapter.setConfig(config);
  const applyConfig = (next) => {
    config = next;
    adapter.setConfig(next);
    refresh.Fire();
    pill?.Refresh();
  };
  const saveConfig = (next) => {
    try {
      configStore?.Set(next);
    } catch (err) {
      console.error("[prompt-optimizer] failed to save model configuration", err);
    }
    applyConfig(next);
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
      const context = dir !== void 0 ? await collectContext(dir, mentions, void 0, workspace) : void 0;
      const contextBlock = context !== void 0 ? formatContext(context) : "";
      const request = buildOptimizationRequest(draft, contextBlock);
      const result = await adapter.optimize(request, { signal, directory: dir });
      if (!result.ok && controller.getStatus() !== "cancelled") {
        toastError("Optimization failed", result.error);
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
      toastError("Empty draft", "Please enter a draft before optimizing");
    }
  };
  attachSignal(composer.TextChanged, () => controller.onComposerTextChanged());
  attachSignal(composer.Submitted, () => controller.onSubmitted());
  attachSignal(sessions?.RoutedChanged, () => controller.onSessionChanged());
  attachSignal(models?.Changed, () => {
    refresh.Fire();
    pill?.Refresh();
  });
  attachSignal(configStore?.Changed, (stored) => {
    applyConfig(resolveModelConfig(ctx.options, stored));
  });
  ctx.AddSettingsPage({
    id: "opencode-prompt-optimizer",
    title: "Prompt Optimizer",
    description: "Choose which model rewrites your composer draft",
    icon: "sparkles",
    entries: [
      {
        id: "prompt-optimizer.use-custom-model",
        title: "Use a custom model",
        description: "When off, optimization uses the model selected in the composer."
      },
      {
        id: "prompt-optimizer.custom-model",
        title: "Custom model",
        description: 'Used only when "Use a custom model" is on.'
      }
    ],
    render: (view) => view.Memo(
      "prompt-optimizer-settings",
      `${configStore?.Version() ?? 0}:${refresh.Version()}`,
      () => {
        const current = config;
        const catalog = safe(() => models?.List()) ?? [];
        const options = catalog.map((m) => ({
          value: formatModelRef({ providerId: m.providerId, modelId: m.modelId }),
          label: `${m.name} (${m.providerId})`
        }));
        return ui.settingsList({ title: "Model" }, [
          ui.settingsRow(
            {
              id: "prompt-optimizer.use-custom-model",
              title: "Use a custom model",
              description: "When off, optimization uses the model selected in the composer."
            },
            ui.switch({
              checked: current.mode === "custom",
              onChange: view.Handler((event) => {
                saveConfig({
                  mode: event.checked === true ? "custom" : "composer",
                  customModel: config.customModel
                });
              })
            })
          ),
          ui.settingsRow(
            {
              id: "prompt-optimizer.custom-model",
              title: "Custom model",
              description: "Used only when the switch above is on. A missing model is reported as an error and never replaced by the composer model."
            },
            ui.select({
              value: current.customModel === "" ? void 0 : current.customModel,
              placeholder: "Choose a model",
              options,
              disabled: current.mode !== "custom",
              onChange: view.Handler((event) => {
                if (typeof event.value === "string") {
                  saveConfig({ mode: config.mode, customModel: event.value });
                }
              })
            })
          )
        ]);
      }
    )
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
          label: "Optimize",
          detail: "Rewrite the draft into a structured prompt",
          run: () => {
            startOptimization();
          }
        }
      ];
      if (status === "running") {
        rows.push({
          id: "cancel",
          label: "Cancel",
          detail: "Stop the running optimization",
          run: () => {
            controller.cancel();
          }
        });
      }
      if (controller.canUndo()) {
        rows.push({
          id: "undo",
          label: "Undo",
          detail: "Restore the original draft",
          run: () => {
            controller.undo();
          }
        });
      }
      return {
        label: controller.getStatusLabel(),
        icon: "sparkles",
        tone: status === "running" ? "accent" : status === "failed" ? "danger" : void 0,
        title: "Optimize the composer draft into a structured prompt",
        rows
      };
    }
  });
  pill = pillHandle === void 0 ? void 0 : pillHandle;
  ctx.AddCommand({
    id: "prompt-optimizer.optimize",
    title: "Optimize Prompt",
    description: "Rewrite the composer draft into a structured prompt",
    group: "Prompt Optimizer",
    run: () => {
      startOptimization();
    }
  });
  ctx.AddCommand({
    id: "prompt-optimizer.cancel",
    title: "Cancel Optimization",
    description: "Cancel the running optimization",
    group: "Prompt Optimizer",
    run: () => {
      controller.cancel();
    }
  });
  ctx.AddCommand({
    id: "prompt-optimizer.undo",
    title: "Undo Optimization",
    description: "Restore the original draft text",
    group: "Prompt Optimizer",
    run: () => {
      controller.undo();
    }
  });
});
