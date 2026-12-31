/**
 * Ambient types for the OpenCode host plugin modules `@opencode/plugin`
 * and `@opencode/ui`.
 *
 * The runtime implementation is supplied by OpenCode Desktop (plugin
 * contract 1.22) at load time; it is deliberately NOT a package dependency
 * of this plugin. This file declares only the surface the plugin uses, so
 * `npm run typecheck` can pass without the host package installed.
 */

declare module "@opencode/plugin" {
  /** Connection handle returned by Signal.Connect. */
  export interface Connection {
    Disconnect?(): void;
  }

  /** Signal from contract 1.22: use `.Connect(callback)`. */
  export interface Signal<TArgs extends unknown[] = []> {
    Connect(callback: (...args: TArgs) => void): Connection;
    Once(callback: (...args: TArgs) => void): Connection;
    Wait(): Promise<TArgs>;
  }

  /** Host "Toast" service (contract 1.22, optional). */
  export interface ToastService {
    Error(title: string, description?: string): void;
    Show?(spec: { title: string; description?: string }): void;
  }

  /** Contract 1.22 Tone values. */
  export type Tone = "success" | "warning" | "danger" | "accent";

  /** One clickable row inside a composer pill menu. */
  export interface ComposerPillRow {
    id: string;
    label: string;
    icon?: string;
    tone?: Tone;
    detail?: string;
    run?(): void;
  }

  /** What the pill shows in the composer toolbar. */
  export interface ComposerPillView {
    label: string;
    icon?: string;
    tone?: Tone;
    title?: string;
    /** When present (and renderMenu is absent), clicking the pill opens the rows as a menu. */
    rows?: ComposerPillRow[];
  }

  /** Spec passed to ctx.AddComposerPill. */
  export interface ComposerPillSpec {
    id: string;
    order?: number;
    show(props: { sessionId: string; directory: string }): ComposerPillView | null | undefined;
    renderMenu?(props: { sessionId: string; directory: string }): unknown;
    run?(props: { sessionId: string; directory: string }): void;
  }

  /** Spec passed to ctx.AddCommand (command palette entry). */
  export interface CommandSpec {
    id: string;
    title: string;
    description?: string;
    group?: string;
    bind?: string;
    editable?: boolean;
    requiresSession?: boolean;
    run?(input?: string): void | Promise<void>;
  }

  /** Contribution handle returned by ctx.Add* (Withdraw / Refresh). */
  export interface Contribution {
    Withdraw(): void;
    Refresh(): void;
  }

  /** Signal a plugin fires itself (`ctx.CreateSignal()`). */
  export interface ScriptSignal<TArgs extends unknown[] = []> extends Signal<TArgs> {
    Fire(...args: TArgs): void;
    Version(): number;
  }

  /** A render callback receives this first. */
  export interface View {
    readonly dark: boolean;
    readonly reducedMotion: boolean;
    Memo(
      key: string,
      version: string | number,
      build: () => unknown,
    ): unknown;
    Handler(
      callback: (event: UiEvent) => void | Promise<void>,
    ): (event: UiEvent) => void | Promise<void>;
  }

  /** Event handed to UI handlers (ui.switch / ui.select). */
  export interface UiEvent {
    kind: string;
    key?: string;
    checked?: boolean;
    value?: string;
    text?: string;
    [key: string]: unknown;
  }

  /** Session as returned by Sessions.Routed() (contract 1.22). */
  export interface RoutedSession {
    id: string;
    [key: string]: unknown;
  }

  /** Host "Sessions" service surface used by plugins. */
  export interface SessionsService {
    /** The session currently routed in the window, or null. */
    Routed(): RoutedSession | null;
    /** Fires when the routed session changes. */
    RoutedChanged?: Signal<[unknown]>;
  }

  /** Spec passed to ctx.AddSettingsPage. */
  export interface SettingsPageSpec {
    id: string;
    title: string;
    description?: string;
    icon?: string;
    about?: boolean;
    entries?: Array<{ id: string; title: string; description?: string; keywords?: string }>;
    render(view: View, props: { target?: string }): unknown;
    renderActions?(view: View): unknown;
  }

  /** A global value saved by the host (`Store.Value`). */
  export interface StoreValue<T> {
    Get(): T;
    Set(value: T): void;
    Version(): number;
    Changed: Signal<[T]>;
  }

  /** Host "Store" service: values the host saves for this plugin. */
  export interface StoreService {
    Value<T>(name: string, defaultValue: T): StoreValue<T>;
  }

  /** Context object handed to the defineWindow callback (contract 1.22). */
  export interface PluginWindowContext {
    /** Register a pill in the composer toolbar. */
    AddComposerPill(spec: ComposerPillSpec): Contribution | void;
    /** Register a command palette command. */
    AddCommand(spec: CommandSpec): Contribution | void;
    /** Register a settings page. */
    AddSettingsPage(spec: SettingsPageSpec): Contribution | void;
    /** Create a plugin-fired signal (its Version() can drive a View.Memo). */
    CreateSignal<TArgs extends unknown[] = []>(): ScriptSignal<TArgs>;
    /** Create a text editor for a settings field; matched by creation order. */
    CreateEditor(initial?: string): Editor;
    /** The app's own menus (window half). Absent on older hosts. */
    readonly Menu?: MenuService;
    /** Resolve a host service by name, e.g. "Composer", "Models", "Server". */
    GetService<T = unknown>(name: string): T | undefined;
    /** Plugin options from the manifest / host configuration. */
    readonly options: Record<string, unknown>;
    /** Contract version of the running host. */
    readonly contract: string;
  }

  /** One entry of a host menu (contract 1.22 `MenuEntry`). */
  export interface MenuEntry {
    kind?: "item" | "group" | "separator";
    id?: string;
    title?: string;
    enabled?: boolean;
    checked?: boolean;
    children?: MenuEntry[];
  }

  /** Where a menu opens: beside the element with `anchorKey`, or at a point. */
  export interface MenuOpenSpec {
    anchorKey?: string;
    x?: number;
    y?: number;
    items: MenuEntry[];
    label?: string;
    side?: string;
    align?: string;
    minWidth?: number;
    width?: number;
  }

  export interface MenuService {
    /** Resolves with the picked item's id, or null/undefined when dismissed. */
    OpenAsync(spec: MenuOpenSpec): Promise<string | null | undefined>;
  }

  /** Text editor bound to a `ui.field` (contract 1.22). */
  export interface Editor {
    Text(): string;
    SetText(text: string): void;
    Changed: Signal<[string]>;
  }

  export interface PluginDefinition {
    /** Register a window-scoped plugin; the host calls `register` at load time. */
    defineWindow(register: (ctx: PluginWindowContext) => void): unknown;
  }

  const plugin: PluginDefinition;
  export default plugin;
}

declare module "@opencode/ui" {
  import type { UiEvent } from "@opencode/plugin";

  export interface UiNode {
    readonly __uiNode?: unknown;
  }

  export type UiHandler = (event: UiEvent) => void | Promise<void>;

  export interface UiSelectOption {
    value: string;
    label: string;
  }

  /** Event payload of a `ui.slider` onChange. */
  export interface UiSliderEvent extends UiEvent {
    numberValue?: number;
    /** True when the user released the slider (not during a drag). */
    committed?: boolean;
  }

  export function settingsList(
    props: { title?: string; catalog?: boolean; [key: string]: unknown },
    rows: UiNode[],
  ): UiNode;
  export function settingsRow(
    props: { id: string; title: string; description?: string; [key: string]: unknown },
    control?: UiNode,
  ): UiNode;
  export function switchControl(props: {
    checked: boolean;
    disabled?: boolean;
    onChange?: UiHandler;
    [key: string]: unknown;
  }): UiNode;
  export { switchControl as switch };
  export function select(props: {
    value?: string;
    placeholder?: string;
    options: UiSelectOption[];
    disabled?: boolean;
    onChange?: UiHandler;
    [key: string]: unknown;
  }): UiNode;
  export function slider(props: {
    value: number;
    min?: number;
    max?: number;
    step?: number;
    label?: string;
    showValue?: boolean;
    disabled?: boolean;
    size?: unknown;
    onChange?: (event: UiSliderEvent) => void | Promise<void>;
    [key: string]: unknown;
  }): UiNode;
  export function field(props: {
    editor: import("@opencode/plugin").Editor;
    placeholder?: string;
    [key: string]: unknown;
  }): UiNode;
  export function text(
    content: string | number,
    props?: Record<string, unknown>,
  ): UiNode;
  export function icon(name: string, props?: Record<string, unknown>): UiNode;
  export function col(
    props: Record<string, unknown>,
    children?: UiNode[],
  ): UiNode;
  export function row(
    props: Record<string, unknown>,
    children?: UiNode[],
  ): UiNode;
  export function button(props: {
    text?: string;
    onPress?: UiHandler;
    [key: string]: unknown;
  }): UiNode;
}
