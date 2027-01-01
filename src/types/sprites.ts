/**
 * Pane theme files: a published agent icon as an agent-pane theme file (registry API
 * `GET /definitions/agent/:name/theme` and `POST /sprites/themes`, 2026-12-30; `outranks`
 * 2026-12-31).
 */

/**
 * Where the icon came from. Registry-owned vocabulary: parsed as a string, so a source this SDK
 * does not know does not throw.
 */
export type PaneThemeIconSource = 'definition' | 'profile' | 'platform_profile' | 'archetype' | (string & {});

/** What the file binds in the pane: one agent by name, or every agent of a thinker profile. */
export type PaneThemeBinds = { name: string } | { profile: string };

/** One theme file, as the registry serves it. */
export interface PaneThemeFile {
  /** The file's `theme_id`: the bound name or thinker key, never the starting theme's. */
  themeId: string;
  /**
   * The name the registry suggests for the file. A client writing to disk should build the name
   * from the `theme_id` inside `content` and check it, not trust this field.
   */
  fileName: string;
  binds: PaneThemeBinds;
  /** The icon the file draws. */
  icon: { source: PaneThemeIconSource; spriteId: string; version: number };
  /** The shipped theme the file started from, or null for a plain one. */
  startedFrom: string | null;
  /**
   * The definition's org. The pane binds by bare name, so a file for another org's agent also
   * applies to a platform agent of that name.
   */
  org: { slug: string; platform: boolean };
  /**
   * One note per colour role the theme format could not draw. Empty means nothing was folded, not
   * that the colours are the published icon's.
   */
  notes: Array<{ at: string; detail: string }>;
  /**
   * The agents whose built-in pane look this file replaces beyond its own purpose, once it is in the
   * person's theme folder, sorted. Warn on any non-empty list. A platform agent's own file is `[]`.
   * The registry computes it from the platform agents a signed-out visitor can see, so `[]` can
   * still miss an agent that is private or unpublished in the registry. It can also overstate: an
   * agent already held in the folder by its own name-bound file keeps that look (subtract those),
   * and a pane that is already running keeps what it loaded until it restarts.
   */
  outranks: string[];
  /** The exact file text. Write these bytes. */
  content: string;
}

/** Options for {@link PaneThemeFile} reads of one agent. */
export interface PaneThemeOptions {
  /**
   * The org whose agent to read, as a slug without `@` (`acme` for `@acme/name`). Omit it and the
   * bare name means the org that first published it. The name itself must be bare: `'@acme/x'` is
   * refused.
   */
  org?: string;
  /**
   * `X.Y.Z`, or `'latest'`: the public head (newest published, else newest deprecated, never
   * archived). Omitted: the definition's head, which can be an archived version when nothing
   * published or deprecated is newer.
   */
  version?: string;
}

/** One agent in a {@link PaneThemeFile} batch read. */
export interface PaneThemeItem extends PaneThemeOptions {
  /** The agent's bare name. Put the org in `org`, not in the name. */
  name: string;
}

/** The error of one batch item, as the registry's error envelope has it. */
export interface PaneThemeItemError {
  code: string;
  message: string;
  details?: unknown;
}

/**
 * One result of a batch read, in the order of the items. An item that failed does not fail the
 * batch. Narrow with `'theme' in result`.
 */
export type PaneThemeResult =
  | { status: 200; theme: PaneThemeFile }
  | { status: number; error: PaneThemeItemError };
