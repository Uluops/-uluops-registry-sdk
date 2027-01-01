/**
 * The two pane theme reads (sprite studio SS7-2b unit b1; icon-to-pane spec §4 and §8):
 * `GET /definitions/agent[/@:org]/:name[@version]/theme` and `POST /sprites/themes`.
 *
 * The 200 payloads are CAPTURED FROM THE LIVE API (test/fixtures/wire/sprites-theme*.json,
 * 2026-12-31, registry-api b68caa1), never built from the SDK's own schema, so a field the
 * schema does not declare would be stripped here as it would be in production.
 *
 * Unit b1's control: an org-qualified name reaches the `@:org` route. Each path test mocks only
 * the one path it expects, so a call that drops `org` (or spells `@` as `%40`) finds no
 * interceptor and fails.
 */

import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach } from 'vitest';
import nock from 'nock';
import { RegistryHttpClient } from '../src/http/http-client.js';
import * as spritesOps from '../src/operations/sprites.js';
import { RegistryClient } from '../src/client.js';
import { ClientRefusedError, ResponseValidationError, RegistryApiError } from '../src/errors/index.js';
import { TEST_API_KEY, MOCK_BASE_URL } from './setup.js';

const wire = (name: string): { data: unknown } =>
  JSON.parse(readFileSync(new URL(`./fixtures/wire/${name}.json`, import.meta.url), 'utf8')) as { data: unknown };

const ONE = wire('sprites-theme');
const MANY = wire('sprites-themes');
const oneData = ONE.data as Record<string, unknown>;

describe('sprites.theme', () => {
  let http: RegistryHttpClient;

  beforeEach(() => {
    http = new RegistryHttpClient({ apiKey: TEST_API_KEY, retries: 0 });
  });

  it('reads a bare name from /definitions/agent/:name/theme and keeps every field', async () => {
    nock(MOCK_BASE_URL).get('/definitions/agent/aristotle-analyst/theme').reply(200, ONE);

    const file = await spritesOps.theme(http, 'aristotle-analyst');

    expect(file).toEqual(oneData);
    // Survival of the fields a client acts on, by value (z.object strips what it does not declare).
    expect(file.themeId).toBe('aristotle');
    expect(file.fileName).toBe('aristotle.theme.json');
    expect(file.binds).toEqual({ profile: 'aristotle' });
    expect(file.startedFrom).toBe('aristotle');
    expect(file.org).toEqual({ slug: 'ulu-labs', platform: true });
    expect(file.outranks).toEqual([]);
    expect(file.notes).toEqual([]);
    expect(file.icon.source).toBe('profile');
    expect(file.content).toBe(oneData.content);
    expect(JSON.parse(file.content).theme_id).toBe('aristotle');
  });

  it('CONTROL: an org-qualified name reaches the @:org route', async () => {
    const scope = nock(MOCK_BASE_URL).get('/definitions/agent/@acme/code-validator/theme').reply(200, ONE);

    await spritesOps.theme(http, 'code-validator', { org: 'acme' });

    expect(scope.isDone()).toBe(true);
  });

  it('puts the version after the name on both routes', async () => {
    const bare = nock(MOCK_BASE_URL).get('/definitions/agent/code-validator@1.2.0/theme').reply(200, ONE);
    const qualified = nock(MOCK_BASE_URL).get('/definitions/agent/@acme/code-validator@1.2.0/theme').reply(200, ONE);

    await spritesOps.theme(http, 'code-validator', { version: '1.2.0' });
    await spritesOps.theme(http, 'code-validator', { org: 'acme', version: '1.2.0' });

    expect(bare.isDone()).toBe(true);
    expect(qualified.isDone()).toBe(true);
  });

  it("treats version 'latest' as no version", async () => {
    const scope = nock(MOCK_BASE_URL).get('/definitions/agent/code-validator/theme').reply(200, ONE);

    await spritesOps.theme(http, 'code-validator', { version: 'latest' });

    expect(scope.isDone()).toBe(true);
  });

  it.each([
    ['a qualified name in the name argument', '@acme/code-validator', undefined],
    ['an upper-case name', 'Code-Validator', undefined],
    ['an org with @', 'code-validator', { org: '@acme' }],
    ['an org with /', 'code-validator', { org: 'acme/x' }],
    ['an org with a space', 'code-validator', { org: 'ac me' }],
    ['an empty org', 'code-validator', { org: '' }],
    ['a version that is not X.Y.Z', 'code-validator', { version: '1.2' }],
  ])('refuses %s before sending', async (_label, name, options) => {
    // No interceptor: a request would fail with a network error, not a ClientRefusedError.
    await expect(spritesOps.theme(http, name, options)).rejects.toBeInstanceOf(ClientRefusedError);
  });

  it('passes a refusal through with its code and details (422 THEME_INVALID)', async () => {
    const details = { problems: [{ rule: 'schema', at: '/title', detail: 'too long' }], notes: [] };
    nock(MOCK_BASE_URL)
      .get('/definitions/agent/x-agent/theme')
      .reply(422, { error: { code: 'THEME_INVALID', message: 'The theme file is not valid', details } });

    const err = await spritesOps.theme(http, 'x-agent').catch((e: unknown) => e);

    expect(err).toBeInstanceOf(RegistryApiError);
    expect((err as RegistryApiError).statusCode).toBe(422);
    expect((err as RegistryApiError).code).toBe('THEME_INVALID');
    expect((err as RegistryApiError).details).toEqual(details);
  });

  it('passes 404 NO_ICON through as its own code', async () => {
    nock(MOCK_BASE_URL)
      .get('/definitions/agent/plain-agent/theme')
      .reply(404, { error: { code: 'NO_ICON', message: 'plain-agent has no icon' } });

    const err = await spritesOps.theme(http, 'plain-agent').catch((e: unknown) => e);

    expect((err as RegistryApiError).code).toBe('NO_ICON');
    expect((err as RegistryApiError).statusCode).toBe(404);
  });

  it('refuses a 200 without outranks as contract drift, not as []', async () => {
    const { outranks: _dropped, ...rest } = oneData;
    nock(MOCK_BASE_URL).get('/definitions/agent/aristotle-analyst/theme').reply(200, { data: rest });

    await expect(spritesOps.theme(http, 'aristotle-analyst')).rejects.toBeInstanceOf(ResponseValidationError);
  });

  it('keeps an icon source this SDK does not know (a registry-owned vocabulary)', async () => {
    const icon = { ...(oneData.icon as object), source: 'some_new_source' };
    nock(MOCK_BASE_URL).get('/definitions/agent/aristotle-analyst/theme').reply(200, { data: { ...oneData, icon } });

    const file = await spritesOps.theme(http, 'aristotle-analyst');

    expect(file.icon.source).toBe('some_new_source');
  });

  it('keeps a name binding and non-empty outranks and notes by value', async () => {
    const data = {
      ...oneData,
      binds: { name: 'code-validator' },
      outranks: ['code-validator'],
      notes: [{ at: '/sprite/icon', detail: '3 accent2 pixels drawn as accent' }],
      org: { slug: 'acme', platform: false },
      startedFrom: null,
    };
    nock(MOCK_BASE_URL).get('/definitions/agent/@acme/code-validator/theme').reply(200, { data });

    const file = await spritesOps.theme(http, 'code-validator', { org: 'acme' });

    expect(file.binds).toEqual({ name: 'code-validator' });
    expect(file.outranks).toEqual(['code-validator']);
    expect(file.notes).toEqual([{ at: '/sprite/icon', detail: '3 accent2 pixels drawn as accent' }]);
    expect(file.org).toEqual({ slug: 'acme', platform: false });
    expect(file.startedFrom).toBeNull();
  });
});

describe('sprites.themes', () => {
  let http: RegistryHttpClient;

  beforeEach(() => {
    http = new RegistryHttpClient({ apiKey: TEST_API_KEY, retries: 0 });
  });

  it('posts agent items to /sprites/themes and returns one result per item, in order', async () => {
    const scope = nock(MOCK_BASE_URL)
      .post('/sprites/themes', {
        items: [
          { type: 'agent', name: 'aristotle-analyst' },
          { type: 'agent', name: 'code-validator', org: 'ulu-labs' },
          { type: 'agent', name: 'nope-nope' },
        ],
      })
      .reply(200, MANY);

    const results = await spritesOps.themes(http, [
      { name: 'aristotle-analyst' },
      { name: 'code-validator', org: 'ulu-labs' },
      { name: 'nope-nope' },
    ]);

    expect(scope.isDone()).toBe(true);
    expect(results).toEqual((MANY.data as { results: unknown[] }).results);
    expect(results.map((r) => r.status)).toEqual([200, 200, 404]);
    const [first, second, third] = results;
    expect(first && 'theme' in first ? first.theme.themeId : null).toBe('aristotle');
    expect(second && 'theme' in second ? second.theme.binds : null).toEqual({ name: 'code-validator' });
    expect(third && 'error' in third ? third.error.code : null).toBe('NOT_FOUND');
  });

  it('CONTROL: an item with org and version sends both, as the batch body spells them', async () => {
    const scope = nock(MOCK_BASE_URL)
      .post('/sprites/themes', { items: [{ type: 'agent', name: 'code-validator', org: 'acme', version: '1.0.0' }] })
      .reply(200, { data: { results: [(MANY.data as { results: unknown[] }).results[1]] } });

    await spritesOps.themes(http, [{ name: 'code-validator', org: 'acme', version: '1.0.0' }]);

    expect(scope.isDone()).toBe(true);
  });

  it("keeps an item's error details", async () => {
    const details = { grid: 16 };
    nock(MOCK_BASE_URL)
      .post('/sprites/themes')
      .reply(200, { data: { results: [{ status: 422, error: { code: 'ICON_GRID', message: 'grid 16', details } }] } });

    const [only] = await spritesOps.themes(http, [{ name: 'x-agent' }]);

    expect(only && 'error' in only ? only.error.details : null).toEqual(details);
  });

  it('refuses a 200 item whose theme is malformed as contract drift', async () => {
    const { content: _dropped, ...rest } = oneData;
    nock(MOCK_BASE_URL)
      .post('/sprites/themes')
      .reply(200, { data: { results: [{ status: 200, theme: rest }] } });

    await expect(spritesOps.themes(http, [{ name: 'aristotle-analyst' }])).rejects.toBeInstanceOf(ResponseValidationError);
  });

  it('refuses a result count that differs from the item count', async () => {
    nock(MOCK_BASE_URL).post('/sprites/themes').reply(200, MANY);

    await expect(spritesOps.themes(http, [{ name: 'aristotle-analyst' }])).rejects.toBeInstanceOf(ResponseValidationError);
  });

  it('refuses an empty list and a list over 100 before sending', async () => {
    await expect(spritesOps.themes(http, [])).rejects.toBeInstanceOf(ClientRefusedError);
    const many = Array.from({ length: 101 }, (_, i) => ({ name: `agent-${i}` }));
    await expect(spritesOps.themes(http, many)).rejects.toBeInstanceOf(ClientRefusedError);
  });

  it('accepts exactly 100 items', async () => {
    const items = Array.from({ length: 100 }, (_, i) => ({ name: `agent-${i}` }));
    const result = { status: 404, error: { code: 'NOT_FOUND', message: 'not found' } };
    nock(MOCK_BASE_URL).post('/sprites/themes').reply(200, { data: { results: items.map(() => result) } });

    await expect(spritesOps.themes(http, items)).resolves.toHaveLength(100);
  });

  it('refuses a bad item before sending and names its index', async () => {
    const err = await spritesOps.themes(http, [{ name: 'ok-agent' }, { name: 'ok', org: '@acme' }]).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ClientRefusedError);
    expect((err as ClientRefusedError).message).toContain('items[1]');
  });
});

describe('client.sprites', () => {
  it('binds both reads and sends no X-Org-Slug on either, even with orgSlug configured', async () => {
    const client = new RegistryClient({ baseUrl: MOCK_BASE_URL, apiKey: TEST_API_KEY, orgSlug: 'my-org', retries: 0 });
    const one = nock(MOCK_BASE_URL, { badheaders: ['x-org-slug'] })
      .get('/definitions/agent/@acme/code-validator/theme')
      .reply(200, ONE);
    const many = nock(MOCK_BASE_URL, { badheaders: ['x-org-slug'] })
      .post('/sprites/themes')
      .reply(200, { data: { results: [(MANY.data as { results: unknown[] }).results[0]] } });

    const file = await client.sprites.theme('code-validator', { org: 'acme' });
    const results = await client.sprites.themes([{ name: 'aristotle-analyst' }]);

    expect(file.themeId).toBe('aristotle');
    expect(results).toHaveLength(1);
    expect(one.isDone()).toBe(true);
    expect(many.isDone()).toBe(true);
  });
});
