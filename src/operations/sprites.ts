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
import {
  paneThemeFileSchema, paneThemeBatchShapeSchema, paneThemeOkItemSchema, paneThemeErrorItemSchema,
} from '../types/response-schemas.js';
import { parseResponse } from '../http/parse-response.js';
import { ClientRefusedError } from '../errors/errors.js';
import { sanitizeForDisplay, sanitizeString } from '@uluops/sdk-core';

/**
 * What the SDK checks, and why so little (Alex 2027-01-01, lens run #89 option (b)). The registry
 * validates every value these reads send (name, org, version, the batch size) and answers a bad one
 * with a 400 that names the field (`items.1.name`). A copy of those rules here would drift, as the
 * shared `validateDefinitionName` already had. So the SDK refuses only what the registry cannot
 * see: a key it would never receive (an unknown or inherited option or item key is dropped before
 * the request, so a mistyped `orgSlug` would read the bare name's agent), a value that is not a
 * string, and, on the GET, what would change the path itself.
 */
const ITEM_KEYS: ReadonlySet<string> = new Set(['name', 'org', 'version']);
const OPTION_KEYS: ReadonlySet<string> = new Set(['org', 'version']);

/** A refusal before sending. `item` (`items[i]`) prefixes the message and is kept in `details`. */
function refuse(message: string, field: string, item?: string): never {
  throw new ClientRefusedError(item === undefined ? message : `${item}: ${message}`, item === undefined ? { field } : { field, item });
}

/** A value's own property: an inherited one is refused by `checkKeys`, never read. */
function own(o: object, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(o, key) ? (o as Record<string, unknown>)[key] : undefined;
}

/**
 * Refuse a key outside `allowed`, and any inherited enumerable key: neither would reach the
 * registry (the SDK sends only the own keys it knows), so a mistyped `orgSlug` or an inherited `org`
 * would silently read the bare name's agent, which can be another org's.
 */
function checkKeys(o: object, allowed: ReadonlySet<string>, takes: string, item?: string): void {
  const unknown: string[] = [];
  for (const k in o) {
    if (!Object.prototype.hasOwnProperty.call(o, k)) refuse(`inherited key ${k}; pass a plain object`, k, item);
    if (!allowed.has(k)) unknown.push(k);
  }
  if (unknown.length > 0) refuse(`unknown key ${unknown.join(', ')}; ${takes}`, unknown[0] ?? 'options', item);
}

function checkString(value: unknown, field: string, item?: string): asserts value is string {
  if (typeof value !== 'string') refuse(`${field} must be a string`, field, item);
}

/**
 * A value that goes into the GET's path must keep the path's shape: not empty, no `/`, and
 * encodable (a lone surrogate makes `encodeURIComponent` throw a URIError). The name also takes no
 * `@`: the registry splits a name at its last `@` into a version, so `x@1.0.0` would silently read
 * `x` at 1.0.0, and `@acme/x` is the qualified form, which these reads take as `{ org }`.
 */
function checkPathSegment(value: string, field: string): void {
  // A name of `.` or `..` is a dot segment, which URL resolution would remove; sdk-core's request
  // path check already refuses it (ClientRefusedError), so it is not repeated here.
  if (value.length === 0 || value.includes('/')) refuse(`${field} must be one non-empty path segment (no '/')`, field);
  if (field === 'name' && value.includes('@')) {
    refuse(`name must be a bare agent name; pass the org as { org } and the version as { version } (got "${value}")`, 'name');
  }
  try { encodeURIComponent(value); } catch { refuse(`${field} is not well-formed text`, field); }
}

/**
 * Read one agent's pane theme file.
 *
 * @param http - Registry HTTP client
 * @param name - The agent's bare name
 * @param options - `org` to read that org's agent (`@org/name`); `version` to require that version
 *   to exist and be visible (the file is drawn from the lineage either way)
 * @returns The theme file; write `content` as it is
 * @throws {ClientRefusedError} Before sending: options that are not an object or carry a key other
 *   than `org` and `version`; a value that is not a string; a name with `@` or `/` (pass `{ org }`);
 *   an empty value or one with `/`, which would change the path
 * @throws {RegistryApiError} 400 `VALIDATION_ERROR` for a name, org or version the registry refuses;
 *   404 not found or `NO_ICON`, 409 `AMBIGUOUS_NAME`, 422 `ICON_GRID` or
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
  checkString(name, 'name');
  checkPathSegment(name, 'name');
  const orgValue = options === undefined ? undefined : own(options, 'org');
  const versionValue = options === undefined ? undefined : own(options, 'version');
  if (orgValue !== undefined) { checkString(orgValue, 'org'); checkPathSegment(orgValue, 'org'); }
  if (versionValue !== undefined) { checkString(versionValue, 'version'); checkPathSegment(versionValue, 'version'); }
  // `@latest` is sent as is: the registry reads it as the public head, not as an omitted version.
  const org = orgValue !== undefined ? `@${encodeURIComponent(orgValue)}/` : '';
  const version = versionValue !== undefined ? `@${encodeURIComponent(versionValue)}` : '';
  const path = `/definitions/agent/${org}${encodeURIComponent(name)}${version}/theme`;
  return parseResponse(paneThemeFileSchema, await http.get<PaneThemeFile>(path, undefined), 'sprites.theme');
}

/**
 * Read up to `MAX_THEME_BATCH` (100) agents' pane theme files in one request (the registry's limit:
 * split a longer list; an empty one answers `[]` with no request). One result per item,
 * in order; an item the registry refused (not found, `NO_ICON`, `THEME_INVALID`, …) carries its
 * error and does not fail the others. An item's `error.message` and every string in its `details`
 * have control characters stripped, and sensitive keys in `details` are redacted, so they are safe
 * to print.
 *
 * @param http - Registry HTTP client
 * @param items - The agents, each a bare `name` with optional `org` and `version`
 * @returns One result per item; narrow with `'theme' in result`
 * @throws {ClientRefusedError} `items` not an array, or an item that is not an object or has a key
 *   other than `name`, `org` and `version` (named `items[i]`), before sending
 * @throws {RegistryApiError} A refusal of the whole request: 400 `VALIDATION_ERROR` for a bad value
 *   or more than 100 items, with `details` keyed by field (`items.1.name`); 401; or 429 / 503 once
 *   retries are spent
 * @throws {ResponseValidationError} A result count that differs from the items, or one result whose
 *   shape drifted, named by its index and field; this fails the whole call
 */
export async function themes(
  http: RegistryHttpClient,
  items: readonly PaneThemeItem[],
): Promise<PaneThemeResult[]> {
  if (!Array.isArray(items)) refuse('items must be an array of { name, org?, version? }', 'items');
  // Nothing asked, nothing to answer: no request (as users.batch). The registry would 400 it.
  if (items.length === 0) return [];
  const body = {
    // Array.from, not map: map skips the holes of a sparse array, which JSON would send as null.
    items: Array.from(items, (item, i) => {
      const field = `items[${i}]`;
      if (item === null || typeof item !== 'object' || Array.isArray(item)) refuse('must be { name, org?, version? }', 'items', field);
      checkKeys(item, ITEM_KEYS, 'an item takes name, org and version', field);
      // Values go as given: the registry judges them and names a bad one (`items.1.name`).
      const name = own(item, 'name');
      const org = own(item, 'org');
      const version = own(item, 'version');
      return {
        type: 'agent' as const,
        name: name as string,
        ...(org !== undefined ? { org: org as string } : {}),
        ...(version !== undefined ? { version: version as string } : {}),
      };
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
