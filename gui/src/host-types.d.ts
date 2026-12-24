/**
 * Ambient types for the OpenCode host plugin module `@opencode/plugin`.
 *
 * The runtime implementation is supplied by OpenCode Desktop (plugin
 * contract 1.22) at load time; it is deliberately NOT a package dependency
 * of this plugin. This file declares only the surface the plugin uses, so
 * `npm run typecheck` can pass without the host package installed.
 */

declare module "@opencode/plugin" {
  /** One clickable row inside a composer pill menu. */
  export interface ComposerPillRow {
    id: string;
    label: string;
    icon?: string;
    tone?: string;
    detail?: string;
    run?(): void;
  }

  /** What the pill shows in the composer toolbar. */
  export interface ComposerPillView {
    label: string;
    icon?: string;
    tone?: string;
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

  /** Context object handed to the defineWindow callback (contract 1.22). */
  export interface PluginWindowContext {
    /** Register a pill in the composer toolbar. */
    AddComposerPill(spec: ComposerPillSpec): void;
    /** Register a command palette command. */
    AddCommand(spec: CommandSpec): void;
    /** Resolve a host service by name, e.g. "Composer", "Models", "Server". */
    GetService<T = unknown>(name: string): T | undefined;
    /** Plugin options from the manifest / host configuration. */
    readonly options: Record<string, unknown>;
    /** Contract version of the running host. */
    readonly contract: string;
  }

  export interface PluginDefinition {
    /** Register a window-scoped plugin; the host calls `register` at load time. */
    defineWindow(register: (ctx: PluginWindowContext) => void): unknown;
  }

  const plugin: PluginDefinition;
  export default plugin;
}