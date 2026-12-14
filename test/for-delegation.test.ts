/**
 * mcp-uluops-ai P1b-1..P1b-3 (spec §6.2, R1, R19, M4, R7-H2): `RegistryClient.forDelegation`.
 *
 * sdk-core 0.25.0 owns the credential mechanism. This file proves the registry surface: the root
 * sends both delegation headers to baseUrl; `orgSlug` reaches definition writes only (M4), never
 * reads; roots are independent (P1b-2); construction does no I/O (P1b-3); the public constructor
 * cannot build a delegation client; and the options boundary is read once.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import nock from 'nock';
import { ClientRefusedError, isClientRefusedError, UnauthorizedError, type SecurityEvent } from '@uluops/sdk-core';
import { RegistryClient, type RegistryDelegationOptions } from '../src/client.js';
import { RegistryHttpClient } from '../src/http/http-client.js';

const HOST = 'http://127.0.0.1:3001';
const BASE = `${HOST}/api/v1/registry`;
const SVC = 'ulsvc_test-service_cred_0123456789';
const UAT = 'uloa_test-access_tok_0123456789';
const UAT2 = 'uloa_second-user_tok_0123456789';
const IP = '203.0.113.9';
const opts = (over: Partial<RegistryDelegationOptions> = {}): RegistryDelegationOptions =>
  ({ baseUrl: BASE, serviceCredential: SVC, accessToken: UAT, forwardedFor: IP, ...over });
const yaml = 'name: a\n';

/** Records every request nock answers, with method, path and headers. */
function recorder(host = HOST) {
  const sent: Array<{ method: string; path: string; headers: Record<string, unknown> }> = [];
  const scope = nock(host).persist()
    .get(/.*/).reply(200, { data: [], total: 0 })
    .post(/.*/).reply(201, { data: {} })
    .delete(/.*/).reply(200, { data: {} });
  scope.on('request', (req: { method: string; path: string; headers: Record<string, unknown> }) =>
    sent.push({ method: req.method, path: req.path, headers: req.headers }));
  return { sent, done: () => nock.cleanAll() };
}

const httpOf = (c: RegistryClient): RegistryHttpClient => (c as unknown as { http: RegistryHttpClient }).http;

afterEach(() => { vi.restoreAllMocks(); nock.cleanAll(); });

describe('RegistryClient.forDelegation (P1b-1): headers and baseUrl', () => {
  it('a read sends the service credential, the access token and X-Forwarded-For, to baseUrl', async () => {
    const r = recorder();
    await RegistryClient.forDelegation(opts()).definitions.list().catch(() => undefined);
    expect(r.sent).toHaveLength(1);
    expect(r.sent[0]!.path).toBe('/api/v1/registry/definitions');
    const h = r.sent[0]!.headers;
    expect(h['authorization']).toBe(`Bearer ${SVC}`);
    expect(h['x-ulu-access-token']).toBe(UAT);
    expect(h['x-forwarded-for']).toBe(IP);
    r.done();
  });

  it('reports its auth type as service_credential', () => {
    expect(RegistryClient.forDelegation(opts()).getAuthType()).toBe('service_credential');
  });

  it('configures no production URL: the auth base URL is baseUrl too', () => {
    expect(httpOf(RegistryClient.forDelegation(opts())).getAuthBaseUrl()).toBe(BASE);
  });

  it.each([['missing', undefined], ['empty', ''], ['not a string', 7]])('NC: baseUrl %s throws ClientRefusedError', (_l, v) => {
    const call = () => RegistryClient.forDelegation({ ...opts(), baseUrl: v as unknown as string });
    expect(call).toThrow(ClientRefusedError);
    expect(call).toThrow(/requires baseUrl/);
  });

  it.each(['serviceCredential', 'accessToken'] as const)('NC: %s missing throws ClientRefusedError', (key) => {
    const o = { ...opts() } as Record<string, unknown>;
    delete o[key];
    expect(() => RegistryClient.forDelegation(o as unknown as RegistryDelegationOptions)).toThrow(ClientRefusedError);
  });

  it.each([
    ['apiKey', { apiKey: 'ulr_test_key_1234567890' }],
    ['authBaseUrl', { authBaseUrl: 'https://api.uluops.ai/api/v1' }],
    ['sessionToken', { sessionToken: 'x' }],
  ])('NC: an option outside RegistryDelegationOptions (%s) is refused', (_l, extra) => {
    const call = () => RegistryClient.forDelegation({ ...opts(), ...extra } as RegistryDelegationOptions);
    expect(call).toThrow(ClientRefusedError);
    expect(call).toThrow(/does not accept/);
  });

  it.each([
    ['an API key as serviceCredential', { serviceCredential: 'ulr_test_key_1234567890' }],
    ['a refresh token as accessToken', { accessToken: 'ulor_x_0123456789abcdef' }],
    ['an IPv6 forwardedFor', { forwardedFor: '::1' }],
  ])('NC: %s is refused as ClientRefusedError', (_l, bad) => {
    let caught: unknown;
    try { RegistryClient.forDelegation(opts(bad)); } catch (e) { caught = e; }
    expect(isClientRefusedError(caught)).toBe(true);
  });

  it('NC: a caller-supplied X-Ulu-Access-Token, any case, is refused on request and requestRaw; nothing sent', async () => {
    const http = httpOf(RegistryClient.forDelegation(opts()));
    const r = recorder();
    for (const name of ['X-Ulu-Access-Token', 'x-ulu-access-token', 'X-ULU-access-Token']) {
      const h = { [name]: 'uloa_smuggled_0123456789abcdef' };
      await expect(http.request('GET', '/definitions', undefined, { headers: h })).rejects.toThrow(ClientRefusedError);
      await expect(http.requestRaw('GET', '/definitions', undefined, { headers: h })).rejects.toThrow(ClientRefusedError);
    }
    expect(r.sent).toEqual([]);
    r.done();
  });
});

describe('RegistryClient.forDelegation (P1b-1): orgSlug on writes only (M4)', () => {
  it('with orgSlug: create carries X-Org-Slug and the delegation headers; list carries the delegation headers and no org', async () => {
    const client = RegistryClient.forDelegation(opts({ orgSlug: 'acme' }));
    const r = recorder();
    await client.definitions.create('agent', 'a', { yaml }).catch(() => undefined);
    await client.definitions.list().catch(() => undefined);
    const [create, list] = r.sent;
    expect(create!.method).toBe('POST');
    expect(create!.headers['x-org-slug']).toBe('acme');
    expect(create!.headers['x-ulu-access-token']).toBe(UAT);
    expect(create!.headers['authorization']).toBe(`Bearer ${SVC}`);
    expect(list!.method).toBe('GET');
    expect(list!.headers).not.toHaveProperty('x-org-slug');
    expect(list!.headers['x-ulu-access-token']).toBe(UAT);
    r.done();
  });

  it('without orgSlug: create carries no org', async () => {
    const r = recorder();
    await RegistryClient.forDelegation(opts()).definitions.create('agent', 'a', { yaml }).catch(() => undefined);
    expect(r.sent[0]!.method).toBe('POST');
    expect(r.sent[0]!.headers).not.toHaveProperty('x-org-slug');
    expect(r.sent[0]!.headers['x-ulu-access-token']).toBe(UAT);
    r.done();
  });

  it('NC: a stubbed always-org variant fails the list assertion', async () => {
    const client = RegistryClient.forDelegation(opts({ orgSlug: 'acme' }));
    const http = httpOf(client);
    const orig = http.request.bind(http);
    // the variant: org on every request, as registry-sdk did through 0.56.x
    vi.spyOn(http, 'request').mockImplementation(((m: never, e: never, d: never, o: { headers?: Record<string, string> } = {}) =>
      orig(m, e, d, { ...o, headers: { ...o.headers, 'X-Org-Slug': 'acme' } } as never)) as never);
    const r = recorder();
    await client.definitions.list().catch(() => undefined);
    expect(r.sent[0]!.headers['x-org-slug']).toBe('acme'); // the list assertion above would fail on this variant
    r.done();
  });

  it('NC: an invalid orgSlug is refused at construction', () => {
    expect(() => RegistryClient.forDelegation(opts({ orgSlug: 'a\r\nX-Injected: 1' }))).toThrow();
  });
});

describe('RegistryClient.forDelegation (P1b-2): no shared state between delegation clients', () => {
  it('two clients carry their own users, strategies and rate-limit state', async () => {
    const a = RegistryClient.forDelegation(opts());
    const b = RegistryClient.forDelegation(opts({ accessToken: UAT2 }));
    expect(httpOf(a)).not.toBe(httpOf(b));
    expect(httpOf(a).getAuthStrategy()).not.toBe(httpOf(b).getAuthStrategy());
    nock(HOST).get('/api/v1/registry/definitions').reply(200, { data: [], total: 0 }, { 'x-ratelimit-limit': '100', 'x-ratelimit-remaining': '3', 'x-ratelimit-reset': '9999999999' });
    const r = recorder();
    await a.definitions.list().catch(() => undefined);
    await b.definitions.list().catch(() => undefined);
    expect(httpOf(a).getRateLimitInfo()?.remaining).toBe(3);
    expect(httpOf(b).getRateLimitInfo()?.remaining).not.toBe(3);
    expect(r.sent.map((s) => s.headers['x-ulu-access-token'])).toEqual([UAT2]);
    r.done();
  });

  it('NC: a stubbed variant that caches one client per credential shares state across users, and the test detects it', () => {
    const cache = new Map<string, RegistryClient>();
    const cachedFactory = (o: RegistryDelegationOptions) => {
      const hit = cache.get(o.serviceCredential);
      if (hit) return hit;
      const c = RegistryClient.forDelegation(o);
      cache.set(o.serviceCredential, c);
      return c;
    };
    const a = cachedFactory(opts());
    const b = cachedFactory(opts({ accessToken: UAT2 }));
    // the independence assertion from the test above fails on this variant
    expect(httpOf(a)).toBe(httpOf(b));
  });
});

describe('RegistryClient.forDelegation (P1b-3): construction does no I/O', () => {
  it('1,000 constructions with fetch mocked to throw make no calls', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => { throw new Error('no I/O allowed'); });
    for (let i = 0; i < 1000; i++) RegistryClient.forDelegation(opts({ orgSlug: i % 2 ? 'acme' : undefined }));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('NC: a stubbed constructor that pre-warms with a fetch fails the test', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => { throw new Error('no I/O allowed'); });
    const prewarming = (o: RegistryDelegationOptions) => {
      const c = RegistryClient.forDelegation(o);
      try { void fetch(`${o.baseUrl}/health`); } catch { /* the mock throws */ }
      return c;
    };
    prewarming(opts());
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

describe('RegistryClient.forDelegation: fixed credentials and the public constructor', () => {
  it.each(['serviceCredential', 'accessToken'])('NC: the public constructor refuses %s and names forDelegation', (key) => {
    const call = () => new RegistryClient({ baseUrl: BASE, [key]: key === 'accessToken' ? UAT : SVC } as never);
    expect(call).toThrow(ClientRefusedError);
    expect(call).toThrow(/use RegistryClient\.forDelegation/);
  });

  it('NC: login() on a delegation root rejects and sends nothing', async () => {
    const client = RegistryClient.forDelegation(opts());
    const r = recorder();
    await expect(client.login('a@b.com', 'pw')).rejects.toThrow(/not available on a delegation root/);
    expect(r.sent).toEqual([]);
    expect(client.getAuthType()).toBe('service_credential');
    r.done();
  });

  it('the construction slot is reset after a construction that throws inside it', () => {
    expect(() => RegistryClient.forDelegation(opts({ serviceCredential: 'ulsvc_short' }))).toThrow(ClientRefusedError);
    expect(() => new RegistryClient({ baseUrl: BASE, serviceCredential: SVC } as never)).toThrow(/use RegistryClient\.forDelegation/);
  });

  it('a baseUrl getter is read once: a second read returning undefined cannot send to the production default', async () => {
    let reads = 0;
    const o = { ...opts() } as Record<string, unknown>;
    Object.defineProperty(o, 'baseUrl', { enumerable: true, get: () => (++reads === 1 ? BASE : undefined) });
    const r = recorder();
    await RegistryClient.forDelegation(o as unknown as RegistryDelegationOptions).definitions.list().catch(() => undefined);
    expect(reads).toBe(1);
    expect(r.sent).toHaveLength(1);
    r.done();
  });

  it('a 401 surfaces as UnauthorizedError with no retry, and auth_failure says the token was sent', async () => {
    const events: SecurityEvent[] = [];
    let calls = 0;
    nock(HOST).persist().get('/api/v1/registry/definitions').reply(() => { calls++; return [401, { error: { message: 'token expired' } }]; });
    const err = await RegistryClient.forDelegation(opts({ retries: 3, onSecurityEvent: (e) => events.push(e) })).definitions.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UnauthorizedError);
    expect(calls).toBe(1);
    expect(events[0]).toMatchObject({ type: 'auth_failure', authType: 'service_credential', accessTokenSent: true });
  });
});
