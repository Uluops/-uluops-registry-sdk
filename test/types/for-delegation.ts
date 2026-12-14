/**
 * Compile-only guard for mcp-uluops-ai P1b-1 (R7-H2), checked by `npm run typecheck:types`, never
 * run by vitest: `forDelegation` without `baseUrl` fails to type-check, and the public config does
 * not take the delegation pair.
 */
import { RegistryClient, type RegistryClientConfig } from '../../src/index.js';

const SVC = 'ulsvc_test-service_cred_0123456789';
const UAT = 'uloa_test-access_tok_0123456789';

export const ok = RegistryClient.forDelegation({ baseUrl: 'http://127.0.0.1:3001/api/v1/registry', serviceCredential: SVC, accessToken: UAT, orgSlug: 'acme' });

// @ts-expect-error baseUrl is required on a delegation root
export const noBaseUrl = RegistryClient.forDelegation({ serviceCredential: SVC, accessToken: UAT });

// @ts-expect-error the public config does not take the service credential
export const publicCfg: RegistryClientConfig = { serviceCredential: SVC };
