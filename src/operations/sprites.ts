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
import { validateDefinitionName, validateVersion } from '../config/validators.js';
import { MAX_THEME_BATCH } from '../config/constants.js';
import { paneThemeFileSchema, paneThemeBatchResponseSchema } from '../types/response-schemas.js';
import { parseResponse } from '../http/parse-response.js';
import { ClientRefusedError, ResponseValidationError } from '../errors/errors.js';
import { z } from 'zod';

/** An org slug as the registry takes it: no `@`, no `/`, no whitespace, 1-100 characters. */
const ORG_SLUG = /^[^@/\s]{1,100}$/;

function checkOrg(org: string, field: string): void {
  if (typeof org !== 'string' || !ORG_SLUG.test(org)) {
    throw new ClientRefusedError(
      `${field} must be an org slug without '@' (e.g. 'acme' for @acme/name): 1-100 characters, no '/' or whitespace`,
      { field },
    );
  }
}

/** The checked address of one agent. `version` is dropped when it means latest. */
function addressOf(name: string, options: PaneThemeOptions | undefined, field: string): PaneThemeItem {
  try {
    validateDefinitionName(name);
    if (options?.org !== undefined) checkOrg(options.org, 'org');
    if (options?.version !== undefined && options.version !== 'latest') validateVersion(options.version);
  } catch (err) {
    if (err instanceof ClientRefusedError && field !== '') {
      throw new ClientRefusedError(`${field}: ${err.message}`, { ...(err.details as object | undefined), item: field });
    }
    throw err;
  }
  return {
    name,
    ...(options?.org !== undefined ? { org: options.org } : {}),
    ...(options?.version !== undefined && options.version !== 'latest' ? { version: options.version } : {}),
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
 *   `THEME_INVALID` (with `details.problems` and `details.notes`)
 */
export async function theme(
  http: RegistryHttpClient,
  name: string,
  options?: PaneThemeOptions,
): Promise<PaneThemeFile> {
  const a = addressOf(name, options, '');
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
  const body = { items: items.map((item, i) => ({ type: 'agent' as const, ...addressOf(item?.name, item, `items[${i}]`) })) };
  const parsed = parseResponse(paneThemeBatchResponseSchema, await http.post<unknown>('/sprites/themes', body), 'sprites.themes');
  if (parsed.results.length !== items.length) {
    // Results are matched to items by position, so a count that differs leaves none matchable.
    throw new ResponseValidationError(
      new z.ZodError([{ code: 'custom', path: ['results'], message: `${parsed.results.length} results for ${items.length} items` }]),
      'sprites.themes',
    );
  }
  return parsed.results as PaneThemeResult[];
}
