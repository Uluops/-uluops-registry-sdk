/**
 * createClientFromEnvironment: the no-credentials warning and an empty ULUOPS_ORG_SLUG (consumer-validate
 * run #17). HOME points at an empty temp dir so no real ~/.uluops/credentials.json is read.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import nock from 'nock';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClientFromEnvironment } from '../src/config/loaders.js';
import { MOCK_BASE_URL, TEST_API_KEY } from './setup.js';

const AUTH = 'https://auth.test.uluops.ai/api/v1';

beforeEach(() => {
  vi.stubEnv('HOME', mkdtempSync(join(tmpdir(), 'reg-sdk-home-')));
  for (const k of ['ULUOPS_API_KEY', 'ULUOPS_SESSION_TOKEN', 'ULUOPS_EMAIL', 'ULUOPS_PASSWORD', 'ULUOPS_ORG_SLUG']) vi.stubEnv(k, '');
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); nock.cleanAll(); });

describe('createClientFromEnvironment: no credentials', () => {
  it('warns once, naming where it looked and the dashboard URL', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const client = createClientFromEnvironment({ baseUrl: MOCK_BASE_URL, authBaseUrl: AUTH });
    expect(client.isAuthenticated()).toBe(false);
    const text = JSON.stringify(warn.mock.calls);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(text).toContain('https://app.uluops.ai');
    expect(text).toContain('ULUOPS_API_KEY');
  });

  // consumer-validate run #47 (dx-validator): the warning said every request "will fail with
  // UnauthorizedError", but public reads succeed unauthenticated. It must say what actually fails.
  it('says requests are unauthenticated, not that every request fails', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    createClientFromEnvironment({ baseUrl: MOCK_BASE_URL, authBaseUrl: AUTH });
    const text = JSON.stringify(warn.mock.calls);
    expect(text).toContain('unauthenticated');
    expect(text).toContain('public reads');
    expect(text).not.toContain('Requests will fail');
  });

  // An anonymous read of a private definition is answered 404, not 401: the registry treats a
  // definition the caller cannot see as absent.
  it('says private definitions read as not found, not that private reads are unauthorized', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    createClientFromEnvironment({ baseUrl: MOCK_BASE_URL, authBaseUrl: AUTH });
    const text = JSON.stringify(warn.mock.calls);
    expect(text).toContain('writes fail with UnauthorizedError');
    expect(text).toContain('private definitions are not visible and read as not found');
    expect(text).not.toContain('private reads fail');
  });

  it('control: with an API key there is no warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    createClientFromEnvironment({ baseUrl: MOCK_BASE_URL, authBaseUrl: AUTH, apiKey: TEST_API_KEY });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('createClientFromEnvironment: ULUOPS_ORG_SLUG', () => {
  const write = async () => {
    const seen: Array<Record<string, unknown>> = [];
    nock(MOCK_BASE_URL).post(/.*/).reply(function () { seen.push(this.req.headers as Record<string, unknown>); return [201, { data: {} }]; });
    const client = createClientFromEnvironment({ baseUrl: MOCK_BASE_URL, authBaseUrl: AUTH, apiKey: TEST_API_KEY });
    await client.definitions.create('agent', 'a', { yaml: 'x: 1\n' }).catch(() => undefined);
    return seen[0]!;
  };

  it('a set value reaches definition writes as X-Org-Slug', async () => {
    vi.stubEnv('ULUOPS_ORG_SLUG', 'acme');
    expect((await write())['x-org-slug']).toBe('acme');
  });

  it('an empty value counts as unset: no X-Org-Slug', async () => {
    vi.stubEnv('ULUOPS_ORG_SLUG', '');
    expect(await write()).not.toHaveProperty('x-org-slug');
  });
});
