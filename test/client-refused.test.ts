/**
 * sdk-core 0.24.0 (registry-sdk 0.66.0): ClientRefusedError and MAX_TIMEOUT_MS are re-exported as
 * sdk-core's own values (one copy in the tree), and a path argument of '..' is refused before
 * anything is sent.
 */
import nock from 'nock';
import * as coreErrors from '@uluops/sdk-core/errors';
import * as coreConfig from '@uluops/sdk-core/config/constants';
// The published subpath entry (`@uluops/registry-sdk/errors` -> dist/errors/index.js), not errors.ts:
// index.ts keeps its own export list, which 0.66.0's first cut forgot (caught by core's Verdaccio rehearsal).
import * as errors from '../src/errors/index.js';
import * as config from '../src/config/index.js';
import { RegistryClient } from '../src/client.js';
import { MOCK_BASE_URL, TEST_API_KEY } from './setup.js';

describe('sdk-core 0.24.0 re-exports', () => {
  it('ClientRefusedError, its guard and MAX_TIMEOUT_MS are sdk-core\'s own', () => {
    expect(errors.ClientRefusedError).toBe(coreErrors.ClientRefusedError);
    expect(errors.isClientRefusedError).toBe(coreErrors.isClientRefusedError);
    expect(config.MAX_TIMEOUT_MS).toBe(coreConfig.MAX_TIMEOUT_MS);
    expect(config.MAX_TIMEOUT_MS).toBe(2 ** 31 - 1);
  });
});

describe('RegistryClient refuses a dot-segment path argument before sending', () => {
  afterEach(() => nock.cleanAll());

  it('languages.get("..") throws ClientRefusedError and sends nothing', async () => {
    const sent: string[] = [];
    const scope = nock(MOCK_BASE_URL).persist().get(/.*/).reply(200, { data: {} });
    scope.on('request', (req: { path: string }) => sent.push(req.path));
    const client = new RegistryClient({ apiKey: TEST_API_KEY, retries: 1 });
    const e = await client.languages.get('..').then(() => undefined, (x: unknown) => x);
    expect(errors.isClientRefusedError(e)).toBe(true);
    expect((e as errors.ValidationError).code).toBe('CLIENT_REFUSED');
    expect(sent).toEqual([]);
    await client.languages.get('adl').catch(() => undefined); // control: a sent request is seen
    expect(sent.length).toBe(1);
  });
});

describe("registry-sdk's own argument checks refuse as ClientRefusedError before sending", () => {
  afterEach(() => nock.cleanAll());
  const big = Array.from({ length: 101 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
  const cases: Array<[string, (c: RegistryClient) => Promise<unknown>, RegExp]> = [
    ['validators: definitions.get empty name', (c) => c.definitions.get('agent', ''), /name is required/i],
    ['definitions.list bad match', (c) => c.definitions.list({ match: 'nope' as never }), /match must be/],
    ['languages.get empty id', (c) => c.languages.get(''), /Language ID is required/],
    ['models.get empty provider', (c) => c.models.get('', 'x'), /Provider is required/],
    ['users.batch over 100', (c) => c.users.batch(big), /maximum 100/],
    ['analytics.compare one version', (c) => (c.analytics as unknown as { compare: (t: string, n: string, v: string[]) => Promise<unknown> }).compare('agent', 'x', ['1.0.0']), /2-5 versions/],
    ['versions.diff unknown diffContract (not UnsupportedDiffContractError)', (c) => c.versions.diff('agent', 'x', '1.0.0', '1.0.1', { diffContract: 'combined-v9', format: 'unified' } as never), /diffContract must be 'combined-v1'/],
    ['versions.diff combined-v1 without unified', (c) => c.versions.diff('agent', 'x', '1.0.0', '1.0.1', { diffContract: 'combined-v1', format: 'fields' } as never), /requires format=unified/],
  ];
  it.each(cases)('%s', async (_l, call, message) => {
    const sent: string[] = [];
    const scope = nock(MOCK_BASE_URL).persist().get(/.*/).reply(200, { data: {} }).post(/.*/).reply(200, { data: {} });
    scope.on('request', (req: { path: string }) => sent.push(req.path));
    const e = await call(new RegistryClient({ apiKey: TEST_API_KEY, retries: 1 })).then(() => undefined, (x: unknown) => x);
    expect(errors.isClientRefusedError(e)).toBe(true);
    expect(errors.isValidationError(e)).toBe(true);
    expect((e as errors.ValidationError).code).toBe('CLIENT_REFUSED');
    expect((e as Error).message).toMatch(message);
    expect(sent).toEqual([]);
  });
});
