/**
 * definitions.list `include: ['epistemicNature']` (tier-rate-limits checklist D-regsdk-rah, 0.65.0).
 *
 * The payloads are CAPTURED FROM THE LIVE API (test/fixtures/wire/definitions-list-*.json,
 * registry-api 0bf264b, 2026-12-08), never built from this SDK's own field list: a self-consistent
 * fixture cannot show that the schema keeps what the server sends (models-reasoning.test.ts is the
 * precedent). This file is the contract test against the deployed route.
 *
 * Negative control (recorded in the tier-rate-limits D-reg-rah evidence): remove `epistemicNature`
 * from definitionListItemSchema, as 0.64.5 has it, and the keep-the-field tests fail because the
 * default strip (ADR-002) drops it.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import nock from 'nock';
import { readFileSync } from 'node:fs';
import { RegistryHttpClient } from '../src/http/http-client.js';
import * as definitionOps from '../src/operations/definitions.js';
import { ValidationError } from '../src/errors/errors.js';
import { MOCK_BASE_URL, TEST_API_KEY } from './setup.js';

type WireRow = Record<string, unknown> & { namespace: string; epistemicNature?: unknown };
type Wire = { data: { definitions: WireRow[]; total: number; limit: number; offset: number; hasMore?: boolean } };

function wire(name: 'epistemic' | 'epistemic-null' | 'plain'): Wire {
  const file = new URL(`./fixtures/wire/definitions-list-${name}.json`, import.meta.url);
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Wire;
  } catch (err) {
    throw new Error(`wire fixture ${file.pathname} unreadable — re-capture it from the live API`, { cause: err });
  }
}

describe('definitions.list include=epistemicNature (live wire payloads)', () => {
  let http: RegistryHttpClient;
  beforeEach(() => {
    http = new RegistryHttpClient({ apiKey: TEST_API_KEY });
  });

  it('control: the captured payloads carry the field (object, null) and the plain list does not', () => {
    const rows = wire('epistemic').data.definitions;
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.epistemicNature).toEqual(expect.objectContaining({ verifiability: expect.any(String) }));
    expect(wire('epistemic-null').data.definitions.map((r) => r.epistemicNature)).toEqual([null]);
    for (const r of wire('plain').data.definitions) expect(r).not.toHaveProperty('epistemicNature');
  });

  it('keeps every row\'s epistemicNature exactly as served', async () => {
    const payload = wire('epistemic');
    nock(MOCK_BASE_URL).get('/definitions').query(true).reply(200, payload);
    const res = await definitionOps.list(http, { type: 'agent', status: 'published', include: ['epistemicNature'] });
    expect(res.definitions.map((d) => d.epistemicNature)).toEqual(payload.data.definitions.map((r) => r.epistemicNature));
  });

  it('keeps null (an agent whose YAML has no block)', async () => {
    nock(MOCK_BASE_URL).get('/definitions').query(true).reply(200, wire('epistemic-null'));
    const res = await definitionOps.list(http, { type: 'agent', include: ['epistemicNature'] });
    expect(res.definitions).toHaveLength(1);
    expect(res.definitions[0]!.epistemicNature).toBeNull();
  });

  it('a plain list has no field', async () => {
    nock(MOCK_BASE_URL).get('/definitions').query(true).reply(200, wire('plain'));
    const res = await definitionOps.list(http, { type: 'agent' });
    for (const d of res.definitions) expect(d).not.toHaveProperty('epistemicNature');
  });

  it('an unexpected string value still parses (the fields are strings, not enums)', async () => {
    const payload = wire('epistemic');
    payload.data.definitions[0]!.epistemicNature = { claim_type: 'a-kind-added-next-year', determinism: 'stochastic' };
    nock(MOCK_BASE_URL).get('/definitions').query(true).reply(200, payload);
    const res = await definitionOps.list(http, { include: ['epistemicNature'] });
    expect(res.definitions[0]!.epistemicNature).toEqual({ claim_type: 'a-kind-added-next-year', determinism: 'stochastic' });
  });

  it('include reaches the query string in repeat form, and is absent when not asked', async () => {
    const asked = nock(MOCK_BASE_URL)
      .get('/definitions')
      .query({ type: 'agent', limit: '200', include: 'epistemicNature' })
      .reply(200, wire('epistemic'));
    await definitionOps.list(http, { type: 'agent', limit: 200, include: ['epistemicNature'] });
    expect(asked.isDone()).toBe(true);

    const plain = nock(MOCK_BASE_URL)
      .get('/definitions')
      .query((q) => !('include' in q))
      .reply(200, wire('plain'));
    await definitionOps.list(http, { type: 'agent' });
    expect(plain.isDone()).toBe(true);
  });

  it.each([
    [['yaml']],
    [['epistemicNature', 'runtimeMd']],
    ['epistemicNature'],
  ])('refuses include %j before any request', async (include) => {
    const scope = nock(MOCK_BASE_URL).get('/definitions').query(true).reply(200, wire('plain'));
    await expect(definitionOps.list(http, { include: include as never })).rejects.toBeInstanceOf(ValidationError);
    expect(scope.isDone()).toBe(false);
    nock.cleanAll();
  });
});
