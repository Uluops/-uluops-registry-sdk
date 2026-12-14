/**
 * mcp-uluops-ai P1a-0-1 (spec §6.2): `forwardedFor` on `RegistryClient`.
 *
 * sdk-core 0.24.0 owns the mechanism (validation, the X-Forwarded-For default header, the refusal of a
 * per-request one on all four fetch paths; its test/forwarded-for.test.ts). registry-sdk copies its
 * config field by field into three constructors (RegistryClient → RegistryHttpClient → sdk-core, the
 * login's temporary client, and createClientFromEnvironment), so each hop is a place the field can be
 * dropped. Each test below goes through one hop and asserts on the request nock sees.
 */
import { describe, it, expect, vi } from 'vitest';
import nock from 'nock';
import { isClientRefusedError } from '@uluops/sdk-core';
import { RegistryClient } from '../src/client.js';
import { createClientFromEnvironment } from '../src/config/loaders.js';
import { MOCK_BASE_URL, TEST_API_KEY } from './setup.js';
import { createMockDefinition } from './contract-helpers.js';

const IP = '203.0.113.9';
const AUTH_BASE_URL = 'https://auth.test.uluops.ai/api/v1';
const languages = { data: { languages: [], total: 0 } };

describe('RegistryClient forwardedFor (P1a-0-1)', () => {
  it('sends the configured address as X-Forwarded-For on a read', async () => {
    const scope = nock(MOCK_BASE_URL).get('/languages').matchHeader('x-forwarded-for', IP).reply(200, languages);
    await new RegistryClient({ baseUrl: MOCK_BASE_URL, apiKey: TEST_API_KEY, forwardedFor: IP }).languages.list();
    expect(scope.isDone()).toBe(true);
  });

  it('sends it on a definition write, beside X-Org-Slug', async () => {
    const scope = nock(MOCK_BASE_URL)
      .post('/definitions/agent/a1@1.0.0/publish')
      .matchHeader('x-forwarded-for', IP)
      .matchHeader('x-org-slug', 'ulu-labs')
      .reply(200, { data: createMockDefinition({ name: 'a1', version: '1.0.0', status: 'published' }) });
    const client = new RegistryClient({ baseUrl: MOCK_BASE_URL, apiKey: TEST_API_KEY, orgSlug: 'ulu-labs', forwardedFor: IP });
    await client.definitions.publish('agent', 'a1', '1.0.0');
    expect(scope.isDone()).toBe(true);
  });

  it('sends no X-Forwarded-For without the field', async () => {
    const scope = nock(MOCK_BASE_URL, { badheaders: ['x-forwarded-for'] }).get('/languages').reply(200, languages);
    await new RegistryClient({ baseUrl: MOCK_BASE_URL, apiKey: TEST_API_KEY }).languages.list();
    expect(scope.isDone()).toBe(true);
  });

  it.each(['2001:db8::1', 'not-an-ip', '203.0.113.9, 10.0.0.1', '', '256.1.1.1'])(
    'refuses %j at construction with a ClientRefusedError',
    (v) => {
      let caught: unknown;
      try {
        new RegistryClient({ baseUrl: MOCK_BASE_URL, apiKey: TEST_API_KEY, forwardedFor: v });
      } catch (e) {
        caught = e;
      }
      expect(isClientRefusedError(caught)).toBe(true);
      expect((caught as Error).message).toBe('Invalid forwardedFor: must be a dotted-quad IPv4 address');
    },
  );

  it('sends it on login (the temporary client) and on requests after it', async () => {
    const login = nock(AUTH_BASE_URL)
      .post('/auth/login')
      .matchHeader('x-forwarded-for', IP)
      .reply(200, { data: { sessionToken: 'new-session-token', expiresAt: '2026-12-31T00:00:00Z' } });
    const after = nock(MOCK_BASE_URL).get('/languages').matchHeader('x-forwarded-for', IP).reply(200, languages);
    const client = new RegistryClient({ baseUrl: MOCK_BASE_URL, authBaseUrl: AUTH_BASE_URL, forwardedFor: IP });
    await client.login('user@test.com', 'password123');
    await client.languages.list();
    expect(login.isDone()).toBe(true);
    expect(after.isDone()).toBe(true);
  });
});

describe('createClientFromEnvironment passes every unresolved field through', () => {
  it('forwardedFor', async () => {
    const scope = nock(MOCK_BASE_URL).get('/languages').matchHeader('x-forwarded-for', IP).reply(200, languages);
    await createClientFromEnvironment({ baseUrl: MOCK_BASE_URL, apiKey: TEST_API_KEY, forwardedFor: IP }).languages.list();
    expect(scope.isDone()).toBe(true);
  });

  // Dropped until 0.67.0 (the fields were copied one by one).
  it('onRetry', async () => {
    const onRetry = vi.fn();
    nock(MOCK_BASE_URL).get('/languages').reply(503, {}).get('/languages').reply(200, languages);
    await createClientFromEnvironment({ baseUrl: MOCK_BASE_URL, apiKey: TEST_API_KEY, retries: 2, onRetry }).languages.list();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('onSecurityEvent', async () => {
    const onSecurityEvent = vi.fn();
    nock(MOCK_BASE_URL).get('/languages').reply(401, { error: { code: 'UNAUTHORIZED', message: 'bad key' } });
    await expect(
      createClientFromEnvironment({ baseUrl: MOCK_BASE_URL, apiKey: TEST_API_KEY, retries: 0, onSecurityEvent }).languages.list(),
    ).rejects.toThrow();
    await new Promise((r) => setImmediate(r));
    expect(onSecurityEvent.mock.calls.map(([e]) => (e as { type: string }).type)).toContain('auth_failure');
  });

  it('onRateLimitApproaching and rateLimitThreshold', async () => {
    const onRateLimitApproaching = vi.fn();
    nock(MOCK_BASE_URL)
      .get('/languages')
      .reply(200, languages, { 'X-RateLimit-Limit': '100', 'X-RateLimit-Remaining': '40', 'X-RateLimit-Reset': '1767225600' });
    await createClientFromEnvironment({
      baseUrl: MOCK_BASE_URL, apiKey: TEST_API_KEY, onRateLimitApproaching, rateLimitThreshold: 0.5,
    }).languages.list();
    expect(onRateLimitApproaching).toHaveBeenCalledTimes(1);
  });
});
