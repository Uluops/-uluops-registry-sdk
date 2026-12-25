/**
 * Whose definition a fork or dependency row names: `namespace` and `claimed` (registry API, 2026-12-22 and 2026-12-23).
 * The response schemas strip undeclared keys, so an undeclared field is lost silently. These assert the surviving VALUE.
 */
import { describe, expect, it, beforeAll, afterEach } from 'vitest';
import nock from 'nock';
import { RegistryHttpClient } from '../src/http/http-client.js';
import * as dependencyOps from '../src/operations/dependencies.js';
import * as forkOps from '../src/operations/forks.js';

const BASE = 'https://registry.test/api/v1';
const ID = (n: number) => `00000000-0000-4000-a000-${String(n).padStart(12, '0')}`;
const theirs = { namespace: '@acme/code-validator', claimed: false };
const ours = { namespace: '@ulu-labs/code-validator', claimed: true };
const row = (n: number) => ({ id: ID(n), type: 'agent', name: 'code-validator', version: '1.0.0' });
const definition = { type: 'agent', name: 'code-validator', version: '1.0.0' };

let http: RegistryHttpClient;
beforeAll(() => { http = new RegistryHttpClient({ baseUrl: BASE, apiKey: 'ulr_test_key_1234567890abcdef' }); });
afterEach(() => { nock.cleanAll(); });

const answer = (path: string, data: unknown) => nock(BASE).get(`/definitions/agent/code-validator@1.0.0/${path}`).reply(200, { data });
const forkRow = (owner: object) => ({
  fork: { id: ID(10), definitionId: ID(1), sourceDefinitionId: null, forkedAt: '2026-01-01T00:00:00Z' },
  definition: { ...row(1), authorId: ID(2), orgId: ID(3), ...owner },
});

describe('owner address on fork and dependency rows', () => {
  it('forks.list keeps both fields', async () => {
    answer('forks', { forks: [forkRow(theirs)], totalForks: 1 });
    const { forks } = await forkOps.list(http, 'agent', 'code-validator', '1.0.0');
    expect(forks[0]?.definition).toMatchObject(theirs);
  });

  it('dependencies.get keeps them on the root, a nested node and the flat rows', async () => {
    answer('dependencies', {
      definition, totalCount: 1, maxDepth: 1,
      graph: { ...row(1), ...ours, dependencies: [{ ...row(2), ...theirs, dependencies: [] }] },
      flat: [{ ...row(2), ...theirs, depth: 1 }],
    });
    const { graph, flat } = await dependencyOps.get(http, 'agent', 'code-validator', '1.0.0');
    expect(graph).toMatchObject(ours);
    expect(graph.dependencies[0]).toMatchObject(theirs);
    expect(flat[0]).toMatchObject(theirs);
  });

  it('dependencies.getDependents keeps both fields', async () => {
    answer('dependents', { definition, totalCount: 1, dependents: [{ ...row(2), ...theirs, context: 'invokes.agent' }] });
    const { dependents } = await dependencyOps.getDependents(http, 'agent', 'code-validator', '1.0.0');
    expect(dependents[0]).toMatchObject(theirs);
  });

  it('a null namespace (the org slug could not be read) is kept as null', async () => {
    answer('forks', { forks: [forkRow({ namespace: null, claimed: false })], totalForks: 1 });
    const { forks } = await forkOps.list(http, 'agent', 'code-validator', '1.0.0');
    expect(forks[0]?.definition).toMatchObject({ namespace: null, claimed: false });
  });

  it('an older API that sends neither still parses, and claimed is undefined, not false', async () => {
    answer('forks', { forks: [forkRow({})], totalForks: 1 });
    const { forks } = await forkOps.list(http, 'agent', 'code-validator', '1.0.0');
    expect(forks).toHaveLength(1);
    expect(forks[0]?.definition?.name).toBe('code-validator');
    expect(forks[0]?.definition?.claimed).toBeUndefined();
  });
});
