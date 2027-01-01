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

  it("sends version 'latest' as @latest: the registry reads it as the public head, not as an omitted version", async () => {
    const bare = nock(MOCK_BASE_URL).get('/definitions/agent/code-validator@latest/theme').reply(200, ONE);
    const qualified = nock(MOCK_BASE_URL).get('/definitions/agent/@acme/code-validator@latest/theme').reply(200, ONE);

    await spritesOps.theme(http, 'code-validator', { version: 'latest' });
    await spritesOps.theme(http, 'code-validator', { org: 'acme', version: 'latest' });

    expect(bare.isDone()).toBe(true);
    expect(qualified.isDone()).toBe(true);
  });

  it.each([
    ['a trailing hyphen', 'aristotle-analyst-'],
    ['200 characters', `a${'b'.repeat(199)}`],
  ])('sends a name the registry accepts: %s', async (_label, name) => {
    const scope = nock(MOCK_BASE_URL).get(`/definitions/agent/${name}/theme`).reply(200, ONE);

    await spritesOps.theme(http, name);

    expect(scope.isDone()).toBe(true);
  });

  it.each([
    ['a qualified name in the name argument', '@acme/code-validator', undefined],
    ['a name with @ (the registry would split it into a version)', 'code-validator@1.0.0', undefined],
    ['a name with /', 'code/validator', undefined],
    // Refused by sdk-core's path check, not by sprites.ts: pinned so a change there is seen.
    ['a name that is a dot segment (..)', '..', undefined],
    ['a name that is a dot segment (.)', '.', undefined],
    ['an empty name', '', undefined],
    ['a name with a lone surrogate', 'code\uD800', undefined],
    ['an org with a lone surrogate', 'code-validator', { org: 'ac\uD800me' }],
    ['an org with /', 'code-validator', { org: 'acme/x' }],
    ['an empty org', 'code-validator', { org: '' }],
    ['a version with /', 'code-validator', { version: '1.0.0/x' }],
    ['a null org (untyped caller)', 'code-validator', { org: null as unknown as string }],
    ['a number as version (untyped caller)', 'code-validator', { version: 1 as unknown as string }],
  ])('refuses %s before sending (the path would change or break)', async (_label, name, options) => {
    // No interceptor: a request would fail with a network error, not a ClientRefusedError.
    await expect(spritesOps.theme(http, name, options)).rejects.toBeInstanceOf(ClientRefusedError);
  });

  it.each([
    ['a mistyped orgSlug', { orgSlug: 'acme' }],
    ['a mistyped orgSlug beside a real option', { orgSlug: 'acme', version: '1.0.0' }],
    ['an inherited org', Object.create({ org: 'acme' }) as object],
  ])('CONTROL: refuses %s instead of reading the bare name (another org\'s agent)', async (_label, options) => {
    // No interceptor: a request to the bare-name route would fail as a network error, not a refusal.
    const err = await spritesOps.theme(http, 'code-validator', options as never).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ClientRefusedError);
    expect((err as ClientRefusedError).message).not.toMatch(/^items\[/);
  });

  it.each([
    ['a string', 'acme'],
    ['an array', ['acme']],
    ['null', null],
  ])('refuses options that are %s', async (_label, options) => {
    await expect(spritesOps.theme(http, 'code-validator', options as never)).rejects.toBeInstanceOf(ClientRefusedError);
  });

  it('accepts an org of exactly 100 characters', async () => {
    const org = 'a'.repeat(100);
    const scope = nock(MOCK_BASE_URL).get(`/definitions/agent/@${org}/code-validator/theme`).reply(200, ONE);

    await spritesOps.theme(http, 'code-validator', { org });

    expect(scope.isDone()).toBe(true);
  });

  it.each([
    ['an upper-case name', 'Code-Validator', undefined, '/definitions/agent/Code-Validator/theme'],
    ['a name starting with a digit', '1abc', undefined, '/definitions/agent/1abc/theme'],
    ['a version that is not X.Y.Z', 'code-validator', { version: '1.2' }, '/definitions/agent/code-validator@1.2/theme'],
    ['an org with a space', 'code-validator', { org: 'ac me' }, '/definitions/agent/@ac%20me/code-validator/theme'],
    ['an org with @', 'code-validator', { org: '@acme' }, '/definitions/agent/@%40acme/code-validator/theme'],
  ])('CONTROL (registry judges): sends %s and passes the registry\'s refusal through', async (_label, name, options, path) => {
    const details = { name: ['Name must be lowercase letters, numbers, and hyphens'] };
    const scope = nock(MOCK_BASE_URL).get(path).reply(400, { error: { code: 'VALIDATION_ERROR', message: 'Request validation failed', details } });

    const err = await spritesOps.theme(http, name, options).catch((e: unknown) => e);

    expect(scope.isDone()).toBe(true);
    expect(err).toBeInstanceOf(RegistryApiError);
    expect((err as RegistryApiError).code).toBe('VALIDATION_ERROR');
    expect((err as RegistryApiError).details).toEqual(details);
  });

  it('words a refusal of one agent without an item prefix', async () => {
    const err = await spritesOps.theme(http, 'code-validator', { org: 'a/b' }).catch((e: unknown) => e);

    expect((err as ClientRefusedError).message).toMatch(/^org must be/);
    expect((err as ClientRefusedError).details).not.toHaveProperty('item');
  });

  it.each([
    ['binds missing', (d: Record<string, unknown>) => { delete d.binds; }],
    ['binds with neither name nor profile', (d: Record<string, unknown>) => { d.binds = { agent: 'x' }; }],
    ['notes missing', (d: Record<string, unknown>) => { delete d.notes; }],
    ['a note without detail', (d: Record<string, unknown>) => { d.notes = [{ at: '/sprite/icon' }]; }],
    ['org.platform missing', (d: Record<string, unknown>) => { d.org = { slug: 'ulu-labs' }; }],
    ['content not a string', (d: Record<string, unknown>) => { d.content = { spec: 'x' }; }],
  ])('refuses a 200 with %s as contract drift', async (_label, corrupt) => {
    const data = structuredClone(oneData);
    corrupt(data);
    nock(MOCK_BASE_URL).get('/definitions/agent/aristotle-analyst/theme').reply(200, { data });

    await expect(spritesOps.theme(http, 'aristotle-analyst')).rejects.toBeInstanceOf(ResponseValidationError);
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

  it('refuses a result count that differs from the item count, with a real ZodError', async () => {
    nock(MOCK_BASE_URL).post('/sprites/themes').reply(200, MANY);

    const err = await spritesOps.themes(http, [{ name: 'aristotle-analyst' }]).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ResponseValidationError);
    expect((err as ResponseValidationError).message).toContain('at results: 3 results for 1 items');
    expect((err as ResponseValidationError).zodError).toBeInstanceOf(Error);
  });

  it('refuses fewer results than items as contract drift (results match by position)', async () => {
    nock(MOCK_BASE_URL)
      .post('/sprites/themes')
      .reply(200, { data: { results: [(MANY.data as { results: unknown[] }).results[0]] } });

    await expect(spritesOps.themes(http, [{ name: 'aristotle-analyst' }, { name: 'code-validator' }]))
      .rejects.toBeInstanceOf(ResponseValidationError);
  });

  it.each([
    ['a 200 carrying an error', { status: 200, error: { code: 'NOT_FOUND', message: 'x' } }],
    ['a 404 carrying a theme', { status: 404, theme: oneData }],
    ['an error without a code', { status: 404, error: { message: 'x' } }],
    ['an error without a message', { status: 404, error: { code: 'NOT_FOUND' } }],
  ])('refuses %s as contract drift', async (_label, result) => {
    nock(MOCK_BASE_URL).post('/sprites/themes').reply(200, { data: { results: [result] } });

    await expect(spritesOps.themes(http, [{ name: 'x-agent' }])).rejects.toBeInstanceOf(ResponseValidationError);
  });

  it("sends the checked address: 'latest' kept, type added, nothing else", async () => {
    const scope = nock(MOCK_BASE_URL)
      .post('/sprites/themes', { items: [{ type: 'agent', name: 'x-agent', version: 'latest' }] })
      .reply(200, { data: { results: [{ status: 404, error: { code: 'NOT_FOUND', message: 'x' } }] } });

    await spritesOps.themes(http, [{ name: 'x-agent', version: 'latest' }]);

    expect(scope.isDone()).toBe(true);
  });

  it('refuses an item with an unknown key, so a mistyped orgSlug cannot read the bare name\'s agent', async () => {
    const row = { name: 'code-validator', orgSlug: 'acme' } as unknown as { name: string };

    const err = await spritesOps.themes(http, [row]).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ClientRefusedError);
    expect((err as ClientRefusedError).message).toContain('items[0]: unknown key orgSlug');
  });

  it('refuses a batch item with an inherited key', async () => {
    const row = Object.assign(Object.create({ org: 'acme' }) as object, { name: 'code-validator' });

    const err = await spritesOps.themes(http, [row as { name: string }]).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ClientRefusedError);
    expect((err as ClientRefusedError).message).toContain('items[0]: inherited key org');
  });

  it('names the drifted item and field, not a union miss', async () => {
    const { outranks: _dropped, ...rest } = oneData;
    const results = [(MANY.data as { results: unknown[] }).results[0], { status: 200, theme: rest }];
    nock(MOCK_BASE_URL).post('/sprites/themes').reply(200, { data: { results } });

    const err = await spritesOps.themes(http, [{ name: 'aristotle-analyst' }, { name: 'code-validator' }]).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ResponseValidationError);
    expect((err as Error).message).toContain('at results.1.theme.outranks');
    expect((err as Error).message).toContain('items[1] code-validator');
  });

  it("cleans an item error for printing: control characters stripped everywhere, secrets redacted", async () => {
    const error = { code: 'NOT_FOUND', message: 'not \u001b[31mfound\u0007', details: { hint: 'use \u001b]8;;x\u0007 this', nested: { qualify: ['@a/\u001bx'] }, apiKey: 'plain-words-not-a-token' } };
    nock(MOCK_BASE_URL).post('/sprites/themes').reply(200, { data: { results: [{ status: 404, error }] } });

    const [only] = await spritesOps.themes(http, [{ name: 'x-agent' }]);
    const e = only && 'error' in only ? only.error : null;

    expect(e?.code).toBe('NOT_FOUND');
    expect(e?.message).not.toMatch(/[\u0000-\u001f\u007f]/);
    expect(e?.message).toContain('found');
    expect(JSON.stringify(e?.details)).not.toMatch(/\\u001b|\\u0007/);
    expect(JSON.stringify(e?.details)).not.toContain('plain-words-not-a-token');
  });

  it('retries the batch like a read (503 then 200)', async () => {
    const retrying = new RegistryHttpClient({ apiKey: TEST_API_KEY, retries: 2 });
    const scope = nock(MOCK_BASE_URL)
      .post('/sprites/themes').reply(503, { error: { code: 'SERVICE_UNAVAILABLE', message: 'x' } })
      .post('/sprites/themes').reply(200, { data: { results: [{ status: 404, error: { code: 'NOT_FOUND', message: 'x' } }] } });

    await expect(spritesOps.themes(retrying, [{ name: 'x-agent' }])).resolves.toHaveLength(1);
    expect(scope.isDone()).toBe(true);
  });

  it('passes a whole-request refusal through as RegistryApiError with its code', async () => {
    nock(MOCK_BASE_URL)
      .post('/sprites/themes')
      .reply(400, { error: { code: 'VALIDATION_ERROR', message: 'items: bad' } });

    const err = await spritesOps.themes(http, [{ name: 'x-agent' }]).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(RegistryApiError);
    expect((err as RegistryApiError).statusCode).toBe(400);
    expect((err as RegistryApiError).code).toBe('VALIDATION_ERROR');
  });

  it.each([
    ['not an array', 'nope'],
    ['a null item', [null]],
    // eslint-disable-next-line no-sparse-arrays
    ['a sparse array (a hole)', [{ name: 'x-agent' }, , { name: 'y-agent' }]],
  ])('refuses %s from an untyped caller before sending', async (_label, items) => {
    await expect(spritesOps.themes(http, items as never)).rejects.toBeInstanceOf(ClientRefusedError);
  });

  it('answers an empty list with [] and sends no request', async () => {
    // No interceptor: a request would fail as a network error.
    await expect(spritesOps.themes(http, [])).resolves.toEqual([]);
  });

  it('CONTROL (registry judges): sends 101 items and passes the registry\'s 400 through', async () => {
    const many = Array.from({ length: 101 }, (_, i) => ({ name: `agent-${i}` }));
    const scope = nock(MOCK_BASE_URL)
      .post('/sprites/themes', (body: { items: unknown[] }) => body.items.length === 101)
      .reply(400, { error: { code: 'VALIDATION_ERROR', message: 'Request validation failed', details: { items: ['Too big'] } } });

    const err = await spritesOps.themes(http, many).catch((e: unknown) => e);

    expect(scope.isDone()).toBe(true);
    expect((err as RegistryApiError).code).toBe('VALIDATION_ERROR');
  });

  it('CONTROL (registry judges): sends item values as given, the registry naming a bad one', async () => {
    const items = [{ name: 'ok-agent' }, { name: '1abc', version: '1.2' }, { name: 'x', org: null as unknown as string }];
    const details = { 'items.1.name': ['must be lower-case letters, digits and hyphens, starting with a letter'], 'items.1.version': ['must be X.Y.Z or "latest"'] };
    const scope = nock(MOCK_BASE_URL)
      .post('/sprites/themes', { items: [{ type: 'agent', name: 'ok-agent' }, { type: 'agent', name: '1abc', version: '1.2' }, { type: 'agent', name: 'x', org: null }] })
      .reply(400, { error: { code: 'VALIDATION_ERROR', message: 'Request validation failed', details } });

    const err = await spritesOps.themes(http, items).catch((e: unknown) => e);

    expect(scope.isDone()).toBe(true);
    expect((err as RegistryApiError).details).toEqual(details);
  });

  it('accepts exactly 100 items', async () => {
    const items = Array.from({ length: 100 }, (_, i) => ({ name: `agent-${i}` }));
    const result = { status: 404, error: { code: 'NOT_FOUND', message: 'not found' } };
    nock(MOCK_BASE_URL).post('/sprites/themes').reply(200, { data: { results: items.map(() => result) } });

    await expect(spritesOps.themes(http, items)).resolves.toHaveLength(100);
  });

  it('refuses a bad item before sending and names its index', async () => {
    const row = { name: 'ok', orgslug: 'acme' } as unknown as { name: string };
    const err = await spritesOps.themes(http, [{ name: 'ok-agent' }, row]).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ClientRefusedError);
    expect((err as ClientRefusedError).message).toMatch(/^items\[1\]: unknown key orgslug/);
    expect((err as ClientRefusedError).details).toMatchObject({ field: 'orgslug', item: 'items[1]' });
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
