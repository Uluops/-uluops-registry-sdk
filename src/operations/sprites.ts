/**
 * Pane theme reads for the Registry SDK: a published agent icon as an agent-pane theme file.
 *
 * Only an agent has a theme file, so both reads address agents only. Both are reads: they never
 * send `X-Org-Slug` (the POST is not a definition write). Which org's agent a bare name means is
 * the registry's rule: the org that holds the name's claim (its first publisher, followed through a
 * rehome). To read another org's agent, pass `org`, which reaches the `@org/name` route (or the batch
 * item's `org`).
 */

import type { RegistryHttpClient } from '../http/http-client.js';
import type { PaneThemeFile, PaneThemeItem, PaneThemeOptions, PaneThemeResult } from '../types/sprites.js';
import { MAX_THEME_BATCH } from '../config/constants.js';
import {
  paneThemeFileSchema, paneThemeBatchShapeSchema, paneThemeOkItemSchema, paneThemeErrorItemSchema,
} from '../types/response-schemas.js';
import { parseResponse } from '../http/parse-response.js';
import { ClientRefusedError } from '../errors/errors.js';
import { sanitizeForDisplay, sanitizeString } from '@uluops/sdk-core';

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
const OPTION_KEYS: ReadonlySet<string> = new Set(['org', 'version']);

/** A refusal before sending. `item` (`items[i]`) prefixes the message and is kept in `details`. */
function refuse(message: string, field: string, item?: string): never {
  throw new ClientRefusedError(item === undefined ? message : `${item}: ${message}`, item === undefined ? { field } : { field, item });
}

/** A value's own property: an inherited `org` or `version` is not read. */
function own(o: object, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(o, key) ? (o as Record<string, unknown>)[key] : undefined;
}

/**
 * Refuse a key outside `allowed`: a mistyped `orgSlug` would otherwise be dropped and read the bare
 * name's agent, which is another org's. An inherited enumerable key is refused too, since only own
 * properties are read (see `own`): an inherited `org` would otherwise be dropped the same way.
 */
function checkKeys(o: object, allowed: ReadonlySet<string>, takes: string, item?: string): void {
  const unknown: string[] = [];
  for (const k in o) {
    if (!Object.prototype.hasOwnProperty.call(o, k)) refuse(`inherited key ${k}; pass a plain object`, k, item);
    if (!allowed.has(k)) unknown.push(k);
  }
  if (unknown.length > 0) refuse(`unknown key ${unknown.join(', ')}; ${takes}`, unknown[0] ?? 'options', item);
}

function checkName(name: unknown, item?: string): asserts name is string {
  if (typeof name !== 'string' || name.length === 0) refuse('name is required', 'name', item);
  if (name.startsWith('@') || name.includes('/')) {
    refuse(`name must be a bare agent name; pass the org as { org } (got "${name}")`, 'name', item);
  }
  if (name.length > AGENT_NAME_MAX || !AGENT_NAME.test(name)) {
    refuse(`name must be lower-case letters, digits and hyphens, starting with a letter, at most ${AGENT_NAME_MAX} characters`, 'name', item);
  }
}

function checkOrg(org: unknown, item?: string): asserts org is string {
  const message = "org must be an org slug without '@' (e.g. 'acme' for @acme/name): 1-100 characters, no '/' or whitespace";
  if (typeof org !== 'string' || !ORG_SLUG.test(org)) refuse(message, 'org', item);
  // A lone surrogate passes the pattern and makes encodeURIComponent throw a URIError.
  try { encodeURIComponent(org); } catch { refuse(message, 'org', item); }
}

function checkVersion(version: unknown, item?: string): asserts version is string {
  if (typeof version !== 'string' || version.length > VERSION_MAX || !VERSION.test(version)) {
    refuse("version must be X.Y.Z or 'latest'", 'version', item);
  }
}

/**
 * The checked address of one agent, from the caller's own `org` and `version` only. `'latest'` is
 * kept, not dropped: the registry reads it as the public head (newest published, else newest
 * deprecated, never archived) and an omitted version as the head, which can be archived. Either way
 * the file is drawn from the lineage (see {@link PaneThemeOptions.version}).
 */
function addressOf(name: unknown, source: object | undefined, item?: string): PaneThemeItem {
  checkName(name, item);
  const org = source === undefined ? undefined : own(source, 'org');
  const version = source === undefined ? undefined : own(source, 'version');
  if (org !== undefined) checkOrg(org, item);
  if (version !== undefined) checkVersion(version, item);
  return { name, ...(org !== undefined ? { org } : {}), ...(version !== undefined ? { version } : {}) };
}

/**
 * Read one agent's pane theme file.
 *
 * @param http - Registry HTTP client
 * @param name - The agent's bare name
 * @param options - `org` to read that org's agent (`@org/name`); `version` to require that version
 *   to exist and be visible (the file is drawn from the lineage either way)
 * @returns The theme file; write `content` as it is
 * @throws {ClientRefusedError} A malformed name, org or version, options that are not an object, or
 *   an option other than `org` and `version`, before sending
 * @throws {RegistryApiError} 404 not found or `NO_ICON`, 409 `AMBIGUOUS_NAME`, 422 `ICON_GRID` or
 *   `THEME_INVALID` (with `details.problems` and `details.notes`), 500 `INTERNAL_ERROR` for an icon
 *   that cannot be made a file; 429 or 503 once retries are spent
 * @throws {ResponseValidationError} A 200 that does not match the file's shape (a missing `outranks`)
 */
export async function theme(
  http: RegistryHttpClient,
  name: string,
  options?: PaneThemeOptions,
): Promise<PaneThemeFile> {
  if (options !== undefined && (options === null || typeof options !== 'object' || Array.isArray(options))) {
    refuse('options must be an object: { org?, version? }', 'options');
  }
  if (options !== undefined) checkKeys(options, OPTION_KEYS, 'options take org and version');
  const a = addressOf(name, options);
  // `@latest` is sent as is: the registry reads it as the public head, not as an omitted version.
  const org = a.org !== undefined ? `@${encodeURIComponent(a.org)}/` : '';
  const version = a.version !== undefined ? `@${encodeURIComponent(a.version)}` : '';
  const path = `/definitions/agent/${org}${encodeURIComponent(a.name)}${version}/theme`;
  return parseResponse(paneThemeFileSchema, await http.get<PaneThemeFile>(path, undefined), 'sprites.theme');
}

/**
 * Read up to {@link MAX_THEME_BATCH} agents' pane theme files in one request. One result per item,
 * in order; an item the registry refused (not found, `NO_ICON`, `THEME_INVALID`, …) carries its
 * error and does not fail the others. An item's `error.message` and every string in its `details`
 * have control characters stripped, and sensitive keys in `details` are redacted, so they are safe
 * to print.
 *
 * @param http - Registry HTTP client
 * @param items - The agents, each a bare `name` with optional `org` and `version`
 * @returns One result per item; narrow with `'theme' in result`
 * @throws {ClientRefusedError} An empty list, more than 100 items, or a malformed item (named by its
 *   index, `items[i]`), before sending; the whole call, not that item
 * @throws {RegistryApiError} A refusal of the whole request (400, 401, or 429 / 503 once retries are
 *   spent)
 * @throws {ResponseValidationError} A result count that differs from the items, or one result whose
 *   shape drifted, named by its index and field; this fails the whole call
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
      if (item === null || typeof item !== 'object' || Array.isArray(item)) refuse('must be { name, org?, version? }', 'items', field);
      checkKeys(item, ITEM_KEYS, 'an item takes name, org and version', field);
      return { type: 'agent' as const, ...addressOf(own(item, 'name'), item, field) };
    }),
  };
  // A read, so a repeat is harmless: retried like a GET (429, 503, network, after a token refresh).
  const response = await http.post<unknown>('/sprites/themes', body, { retryMutations: true });
  const parsed = parseResponse(batchSchemaFor(body.items), response, 'sprites.themes');
  return parsed.results.map((r): PaneThemeResult => ('theme' in r ? r : {
    status: r.status,
    error: {
      code: r.error.code,
      message: sanitizeString(r.error.message, 0),
      ...(r.error.details === undefined ? {} : { details: cleanDetails(r.error.details) }),
    },
  }));
}

/**
 * An item error's `details`, safe to print: sensitive keys redacted (sdk-core `sanitizeForDisplay`,
 * as a thrown error's `toJSON` does) and control characters stripped from every string, which
 * `sanitizeForDisplay` leaves in values. Parsed JSON has no cycles; depth is bounded all the same.
 */
function cleanDetails(details: unknown, depth = 0): unknown {
  if (typeof details === 'string') return sanitizeString(details, 0);
  if (details === null || typeof details !== 'object' || depth > 16) return depth > 16 ? '[depth]' : details;
  if (Array.isArray(details)) return details.map((v) => cleanDetails(v, depth + 1));
  const redacted = depth === 0 ? sanitizeForDisplay(details as Record<string, unknown>) : (details as Record<string, unknown>);
  return Object.fromEntries(Object.entries(redacted).map(([k, v]) => [sanitizeString(k, 0), cleanDetails(v, depth + 1)]));
}

/**
 * The batch's schema for these items. Each result is checked against the shape its own `status`
 * selects (a 200 carries a theme, anything else an error), so drift is reported at the item and
 * field that changed (`results.1.theme.outranks`, `items[1] <name>`), not as a union miss. Results
 * are matched to items by position, so a count that differs is drift too.
 */
function batchSchemaFor(items: readonly PaneThemeItem[]) {
  return paneThemeBatchShapeSchema.superRefine((batch, ctx) => {
    if (batch.results.length !== items.length) {
      ctx.addIssue({ code: 'custom', path: ['results'], message: `${batch.results.length} results for ${items.length} items` });
      return;
    }
    batch.results.forEach((r, i) => {
      const shape = r.status === 200 ? paneThemeOkItemSchema : paneThemeErrorItemSchema;
      const checked = shape.safeParse(r);
      if (checked.success) return;
      for (const issue of checked.error.issues) {
        ctx.addIssue({ code: 'custom', path: ['results', i, ...issue.path], message: `${issue.message} (items[${i}] ${items[i]?.name ?? ''})` });
      }
    });
  }).transform((batch) => ({
    results: batch.results.map((r) => (r.status === 200 ? paneThemeOkItemSchema.parse(r) : paneThemeErrorItemSchema.parse(r))),
  }));
}
