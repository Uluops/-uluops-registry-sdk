/**
 * Pane theme reads for the Registry SDK: a published agent icon as an agent-pane theme file.
 *
 * Only an agent has a theme file, so both reads address agents only. Both are reads: they never
 * send `X-Org-Slug` (the POST is not a definition write). Which org's agent a bare name means is
 * the registry's rule: the org that first published it. To read another org's agent, pass `org`,
 * which reaches the `@org/name` route (or the batch item's `org`).
 */

import type { RegistryHttpClient } from '../http/http-client.js';
import type { PaneThemeFile, PaneThemeItem, PaneThemeOptions, PaneThemeResult } from '../types/sprites.js';
import { MAX_THEME_BATCH } from '../config/constants.js';
import { paneThemeFileSchema, paneThemeBatchResponseSchema } from '../types/response-schemas.js';
import { parseResponse } from '../http/parse-response.js';
import { ClientRefusedError, ResponseValidationError } from '../errors/errors.js';
import { z } from 'zod';

/** An org slug as the registry takes it: no `@`, no `/`, no whitespace, 1-100 characters. */
const ORG_SLUG = /^[^@/\s]{1,100}$/;

/**
 * An agent name as the theme routes take it (registry-api `routes/v1/schemas.ts` namePattern, and
 * the batch's 200-character cap). Not the SDK's shared `validateDefinitionName`, which allows a
 * leading digit (one such name 400s a whole batch) and refuses a trailing hyphen or a name over
 * 100 characters, both publishable.
 */
const AGENT_NAME = /^[a-z][a-z0-9-]*$/;
const AGENT_NAME_MAX = 200;

/** `X.Y.Z` or `latest`, at most 50 characters (the batch item's rule). */
const VERSION = /^(latest|\d+\.\d+\.\d+)$/;
const VERSION_MAX = 50;

const ITEM_KEYS: ReadonlySet<string> = new Set(['name', 'org', 'version']);

function refuse(message: string, field: string): never {
  throw new ClientRefusedError(message, { field });
}

function checkName(name: unknown): asserts name is string {
  if (typeof name !== 'string' || name.length === 0) refuse('name is required', 'name');
  if (name.startsWith('@') || name.includes('/')) {
    refuse(`name must be a bare agent name; pass the org as { org } (got "${name}")`, 'name');
  }
  if (name.length > AGENT_NAME_MAX || !AGENT_NAME.test(name)) {
    refuse(`name must be lower-case letters, digits and hyphens, starting with a letter, at most ${AGENT_NAME_MAX} characters`, 'name');
  }
}

function checkOrg(org: unknown): asserts org is string {
  const message = "org must be an org slug without '@' (e.g. 'acme' for @acme/name): 1-100 characters, no '/' or whitespace";
  if (typeof org !== 'string' || !ORG_SLUG.test(org)) refuse(message, 'org');
  // A lone surrogate passes the pattern and makes encodeURIComponent throw a URIError.
  try { encodeURIComponent(org); } catch { refuse(message, 'org'); }
}

function checkVersion(version: unknown): asserts version is string {
  if (typeof version !== 'string' || version.length > VERSION_MAX || !VERSION.test(version)) {
    refuse("version must be X.Y.Z or 'latest'", 'version');
  }
}

/**
 * The checked address of one agent. `'latest'` is kept: the registry reads it as the public head
 * (newest published, else newest deprecated, never archived), which an omitted version is not.
 */
function addressOf(name: string, options: PaneThemeOptions | undefined, field: string): PaneThemeItem {
  try {
    checkName(name);
    if (options?.org !== undefined) checkOrg(options.org);
    if (options?.version !== undefined) checkVersion(options.version);
  } catch (err) {
    if (err instanceof ClientRefusedError && field !== '') {
      throw Object.assign(
        new ClientRefusedError(`${field}: ${err.message}`, { ...(err.details as object | undefined), item: field }),
        { cause: err },
      );
    }
    throw err;
  }
  return {
    name,
    ...(options?.org !== undefined ? { org: options.org } : {}),
    ...(options?.version !== undefined ? { version: options.version } : {}),
  };
}

/**
 * Read one agent's pane theme file.
 *
 * @param http - Registry HTTP client
 * @param name - The agent's bare name
 * @param options - `org` to read that org's agent (`@org/name`), `version` for a published version
 * @returns The theme file; write `content` as it is
 * @throws {ClientRefusedError} A malformed name, org or version, before sending
 * @throws {RegistryApiError} 404 not found or `NO_ICON`, 409 `AMBIGUOUS_NAME`, 422 `ICON_GRID` or
 *   `THEME_INVALID` (with `details.problems` and `details.notes`), 500 `INTERNAL_ERROR` for an icon
 *   that cannot be made a file
 */
export async function theme(
  http: RegistryHttpClient,
  name: string,
  options?: PaneThemeOptions,
): Promise<PaneThemeFile> {
  const a = addressOf(name, options, '');
  // `@latest` is sent as is: the registry reads it as the public head, not as an omitted version.
  const org = a.org !== undefined ? `@${encodeURIComponent(a.org)}/` : '';
  const version = a.version !== undefined ? `@${encodeURIComponent(a.version)}` : '';
  const path = `/definitions/agent/${org}${encodeURIComponent(a.name)}${version}/theme`;
  return parseResponse(paneThemeFileSchema, await http.get<PaneThemeFile>(path, undefined), 'sprites.theme');
}

/**
 * Read up to {@link MAX_THEME_BATCH} agents' pane theme files in one request. One result per item,
 * in order; an item that failed (not found, `NO_ICON`, `THEME_INVALID`, …) carries its error and
 * does not fail the others.
 *
 * @param http - Registry HTTP client
 * @param items - The agents, each a bare `name` with optional `org` and `version`
 * @returns One result per item; narrow with `'theme' in result`
 * @throws {ClientRefusedError} An empty list, more than 100 items, or a malformed item (named by its
 *   index), before sending
 */
export async function themes(
  http: RegistryHttpClient,
  items: readonly PaneThemeItem[],
): Promise<PaneThemeResult[]> {
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_THEME_BATCH) {
    throw new ClientRefusedError(`items must hold 1-${MAX_THEME_BATCH} agents; split a longer list`, {
      field: 'items', maxItems: MAX_THEME_BATCH,
    });
  }
  const body = {
    // Array.from, not map: map skips the holes of a sparse array, which JSON would send as null.
    items: Array.from(items, (item, i) => {
      const field = `items[${i}]`;
      if (item === null || typeof item !== 'object') {
        throw new ClientRefusedError(`${field}: must be { name, org?, version? }`, { field: 'items', item: field });
      }
      // An unknown key (a mistyped `orgSlug`) would otherwise be dropped and read the bare name's agent.
      const unknown = Object.keys(item).filter((k) => !ITEM_KEYS.has(k));
      if (unknown.length > 0) {
        throw new ClientRefusedError(`${field}: unknown key ${unknown.join(', ')}; an item takes name, org and version`, { field: unknown[0], item: field });
      }
      return { type: 'agent' as const, ...addressOf(item.name, item, field) };
    }),
  };
  // A read, so a repeat is harmless: retried like a GET (429, 503, network, after a token refresh).
  const response = await http.post<unknown>('/sprites/themes', body, { retryMutations: true });
  const parsed = parseResponse(paneThemeBatchResponseSchema, response, 'sprites.themes');
  if (parsed.results.length !== items.length) {
    // Results are matched to items by position, so a count that differs leaves none matchable.
    throw new ResponseValidationError(
      new z.ZodRealError([{ code: 'custom', path: ['results'], message: `${parsed.results.length} results for ${items.length} items` }]),
      'sprites.themes',
    );
  }
  return parsed.results as PaneThemeResult[];
}
