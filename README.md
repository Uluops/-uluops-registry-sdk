**[UluOps](https://uluops.ai)** · The operations layer for agentic work

UluOps turns agent runs into tracked findings — scored, fingerprinted, and carried forward until they're resolved.

---

# @uluops/registry-sdk

[![npm version](https://img.shields.io/npm/v/@uluops/registry-sdk.svg)](https://www.npmjs.com/package/@uluops/registry-sdk)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/Node.js-20.3+-green.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-blue.svg)](https://www.typescriptlang.org/)

TypeScript SDK for the UluOps Registry API. Manage AI workflow definitions including agents, commands, workflows, and pipelines.

## Quick Start

> **Note:** Examples use TypeScript syntax. Run with [tsx](https://github.com/privatenumber/tsx) (`npx tsx script.ts`) or compile with `tsc` first. Node examples using `process.env` need `@types/node` when compiled with `tsc` (`npm install -D @types/node`). A running Registry API server is required — see [Environment Variables](#environment-variables) to configure the base URL.

### Node.js (Recommended)

Set your API key in the environment (or a `.env` file), then use `createClientFromEnvironment()` to auto-discover credentials:

```bash
export ULUOPS_API_KEY=ulr_your-api-key-here
```

```typescript
import { createClientFromEnvironment } from '@uluops/registry-sdk/config';

const client = createClientFromEnvironment();

// List agent definitions
const { definitions: agents } = await client.definitions.list({ type: 'agent' });

// Get a specific definition (latest published version; pass a version to pin one)
const def = await client.definitions.get('agent', 'code-validator');

// Create a new draft definition. `yaml` is a complete ADL document; this one is abbreviated,
// so check yours with client.validation.validate('agent', yaml) before creating.
const newDef = await client.definitions.create('agent', 'my-agent', {
  yaml: 'agent:\n  interface:\n    name: my-agent\n    version: 1.0.0',
});
```

### Browser / Explicit Config

The `RegistryClient` constructor is browser-safe and does not read environment variables. Pass a short-lived session token supplied at runtime by your backend; do not bundle a long-lived API key into browser code:

```typescript
import { RegistryClient } from '@uluops/registry-sdk';

function createBrowserClient(sessionToken: string): RegistryClient {
  return new RegistryClient({ sessionToken });
}
```

> **CORS:** browser calls to the registry API fail unless they go through a same-origin proxy on your backend; see [Browser Usage](#browser-usage).

> **Security:** Never hardcode API keys in source code. Use environment variables, secret managers, or server-side proxies to inject credentials at runtime.

**Next steps:** [Error Handling](#error-handling) (check `isClientRefusedError` first), [Definitions](#definitions-clientdefinitions), [Render](#render-clientrender), and [Environment Variables](#environment-variables).

## Table of Contents

- [Quick Start](#quick-start)
  - [Node.js (Recommended)](#nodejs-recommended)
  - [Browser / Explicit Config](#browser--explicit-config)
- [Features](#features)
- [Installation](#installation)
- [Authentication](#authentication)
  - [API Key Authentication (Recommended)](#api-key-authentication-recommended)
  - [Session-Based Authentication](#session-based-authentication)
  - [Validating Credentials](#validating-credentials)
  - [Credential Priority Chain](#credential-priority-chain)
- [TypeScript Support](#typescript-support)
  - [Package Exports](#package-exports)
- [API Compatibility](#api-compatibility)
- [API Reference](#api-reference)
  - [Client Configuration](#client-configuration)
  - [Security Events](#security-events)
  - [Client Instance Methods](#client-instance-methods)
  - [Definitions (client.definitions)](#definitions-clientdefinitions)
  - [Versions (client.versions)](#versions-clientversions)
  - [Validation (client.validation)](#validation-clientvalidation)
  - [Dependencies (client.dependencies)](#dependencies-clientdependencies)
  - [Forks (client.forks)](#forks-clientforks)
  - [Executions (client.executions)](#executions-clientexecutions)
  - [Stars (client.stars)](#stars-clientstars)
  - [Sprites (client.sprites)](#sprites-clientsprites)
  - [Translation (client.translation)](#translation-clienttranslation)
  - [Models (client.models)](#models-clientmodels)
  - [Languages (client.languages)](#languages-clientlanguages)
  - [Users (client.users)](#users-clientusers)
  - [Render (client.render)](#render-clientrender)
  - [Analytics (client.analytics)](#analytics-clientanalytics)
- [Environment Variables](#environment-variables)
- [Constants](#constants)
- [Error Handling](#error-handling)
  - [Error Classes](#error-classes)
  - [Basic Error Handling](#basic-error-handling)
  - [Lifecycle Recovery](#lifecycle-recovery)
  - [Automatic Retries](#automatic-retries)
  - [Recovery Patterns](#recovery-patterns)
- [Advanced Usage](#advanced-usage)
  - [Server-Side Normalization](#server-side-normalization)
  - [Auth Strategies](#auth-strategies)
  - [Delegation Root (remote MCP host)](#delegation-root-remote-mcp-host)
  - [Using the Low-Level HTTP Client](#using-the-low-level-http-client)
  - [Node.js Environment Discovery](#nodejs-environment-discovery)
  - [Browser Usage](#browser-usage)
- [License](#license)

## Features

- **Full API Coverage**: Access all registry endpoints across 14 operation domains
- **Browser Compatible**: Constructor is browser-safe — use in Next.js, React, or any browser bundler
- **Type-Safe**: Complete TypeScript definitions for API operations with Zod runtime validation
- **Authentication**: API key (preferred), JWT session, or a [delegation root](#delegation-root-remote-mcp-host) for the remote MCP host
- **Automatic Retries**: Exponential backoff for transient errors (502, 503, 504, 429, network failures)
- **Error Hierarchy**: Typed errors for precise error handling
- **Server-Side Normalization**: Request runtime-ready normalized definitions via `{ normalize: true }` — transforms computed server-side
- **Subpath Exports**: Import only what you need (`/types`, `/errors`, `/config`)

## Installation

> **Note:** This package is ESM-only. CJS environments (`require()`) are not supported.
> Ensure your project uses `"type": "module"` or an ESM-compatible bundler.

```bash
# npm
npm install @uluops/registry-sdk zod

# yarn
yarn add @uluops/registry-sdk zod

# pnpm
pnpm add @uluops/registry-sdk zod
```

**zod** `^4.6.7` is a **peer dependency** since 0.63.0. Your app supplies one zod, and this SDK validates responses with it, so the app holds exactly one copy. npm 7+ and pnpm 8+ install a missing peer automatically, but yarn classic only warns, so the commands above name `zod` explicitly. An app still on zod 3 gets an `ERESOLVE` peer conflict until it moves to zod 4.

**Requirements:**
- Node.js 20.3.0 or higher (server-side — matches `engines`; required by `@uluops/sdk-core`)
- Any modern browser with `fetch` support (client-side)
- TypeScript 5.0+ (for TypeScript users)

## Authentication

The SDK authenticates with an API key or a session, or, for the remote MCP host only, as a [delegation root](#delegation-root-remote-mcp-host).

### API Key Authentication (Recommended)

API keys provide persistent authentication without session management. Keys must start with the `ulr_` prefix.

**Node.js** — use environment discovery (reads `ULUOPS_API_KEY` from env, `.env` files, and `~/.uluops/credentials.json`):

```typescript
import { createClientFromEnvironment } from '@uluops/registry-sdk/config';

const client = createClientFromEnvironment();
console.log(client.isAuthenticated()); // true
console.log(client.getAuthType()); // 'api_key'
```

**Browser / Explicit** — pass the key directly (do not hardcode in source):

```typescript
import { RegistryClient } from '@uluops/registry-sdk';

const client = new RegistryClient({
  apiKey: process.env.ULUOPS_API_KEY,
  // Optional: point at a non-production registry (local dev, staging, a stub server).
  // baseUrl: 'http://localhost:3001/api/v1',
  // authBaseUrl: 'http://localhost:3100/api/v1', // where login()/refresh go (the ops API)
});
```

Create an API key in the UluOps dashboard at https://app.uluops.ai (Settings → API keys). `baseUrl` and `authBaseUrl` default to production (see [Environment Variables](#environment-variables) for the `NODE_ENV=development` defaults and the `ULUOPS_REGISTRY_URL` / `ULUOPS_AUTH_URL` overrides that `createClientFromEnvironment()` reads).

### Session-Based Authentication

For interactive applications, use `login()` to obtain a session token programmatically.

> **Note:** Constructing `new RegistryClient()` without credentials is valid — the client starts unauthenticated and becomes authenticated after `login()` succeeds. Until then requests carry no credentials: public reads work, calls that need them (such as writes) fail with `UnauthorizedError`, and private definitions are not visible.

```typescript
// Login with email/password — no API key required
const sessionClient = new RegistryClient();
const { sessionToken, expiresAt } = await sessionClient.login('user@example.com', 'password');
// The client is now authenticated — subsequent requests use the session token

// Or pass an existing token directly
const tokenClient = new RegistryClient({
  sessionToken: 'your-jwt-token',
});

// Clear the local session when done (does not revoke the token server-side)
sessionClient.clearLocalSession();
```

The auth URL (`authBaseUrl`) defaults to production (`https://api.uluops.ai/api/v1`), or to `http://localhost:3100/api/v1` when `NODE_ENV=development`.

### Validating Credentials

Use the config utilities to check credentials before constructing a client:

```typescript
import { isApiKey, validateCredentials, API_KEY_PREFIX } from '@uluops/registry-sdk/config';

const key = process.env.ULUOPS_API_KEY;

// Check that credentials are present (throws ValidationError if missing)
try {
  validateCredentials({ apiKey: key });
} catch (error) {
  console.error('No credentials found:', error.message);
  process.exit(1);
}

// Validate API key prefix format (returns boolean)
if (!isApiKey(key!)) {
  console.error(`Invalid API key format. Keys must start with '${API_KEY_PREFIX}'`);
  process.exit(1);
}
```

Running the remote MCP host? Its per-user delegation client is under [Delegation Root](#delegation-root-remote-mcp-host) in Advanced Usage.

### Credential Priority Chain

When using `createClientFromEnvironment()` (see [Node.js Environment Discovery](#nodejs-environment-discovery)), credentials are loaded in the following order:

1. **Explicit arguments**: `apiKey`, `sessionToken` passed to the function
2. **Environment variables**: `ULUOPS_API_KEY`, `ULUOPS_SESSION_TOKEN`
3. **Local `.env` file**: In the current working directory
4. **Global credentials**: `~/.uluops/credentials.json`

> **Note:** The `new RegistryClient()` constructor uses only the config you pass directly. It does not read environment variables or credential files — this keeps it browser-safe. Use `createClientFromEnvironment()` for automatic credential discovery in Node.js.

## TypeScript Support

The SDK is written in TypeScript with full type definitions. Import types directly:

```typescript
// Main client
import { RegistryClient, type RegistryClientConfig } from '@uluops/registry-sdk';

// Types only
import type {
  Definition,
  DefinitionType,
  DefinitionStatus,
  DefinitionRef,        // lightweight { type, name, version } reference, embedded in analytics/execution results
  ValidationFieldError,
  Model,
  ModelCost,            // pricing block, USD per million tokens; null = unpriced
  PublicUser,
} from '@uluops/registry-sdk';

// Errors only
import {
  RegistryApiError,
  ValidationError,
  NotFoundError,
  RateLimitError,
} from '@uluops/registry-sdk/errors';

// Config utilities
import { loadCredentials, DEFAULT_BASE_URL } from '@uluops/registry-sdk/config';
```

### Package Exports

| Export Path | Contents | Browser Safe* |
|------------|----------|:---:|
| `@uluops/registry-sdk` | Main `RegistryClient`, `RegistryHttpClient`, auth strategies | Yes |
| `@uluops/registry-sdk/types` | TypeScript types (PascalCase), Zod runtime schemas (`*Schema` suffix), enum arrays (SCREAMING_SNAKE) | Yes |
| `@uluops/registry-sdk/errors` | Error classes and utilities | Yes |
| `@uluops/registry-sdk/config` | Configuration loaders, `createClientFromEnvironment`, constants | No (Node.js) |
| `@uluops/registry-sdk/config/constants` | `SDK_VERSION`, `MAX_YAML_SIZE`, `ERROR_CODES`, `HTTP_STATUS`, `ENV_VARS`, etc. | Yes |

\* **Browser Safe** = no Node.js built-ins required (importable in any browser bundler). API calls from browsers require a server-side proxy — see [Browser Usage](#browser-usage).

## API Compatibility

This SDK targets the **UluOps Registry API v1** (`/api/v1`). The SDK version follows [semver](https://semver.org/):

- **Patch** (0.1.x): Bug fixes, no API changes
- **Minor** (0.x.0): New features, backward-compatible
- **Major** (x.0.0): Breaking changes (method signatures, removed endpoints)

**Note (pre-1.0):** While this project is pre-1.0, minor releases may include breaking changes when the impact is demonstrably contained — for example, when fields were typed but never populated by the live API (see v0.31.0 / R12 envelope rewrite). The CHANGELOG `### Changed` / `### Removed` sections always carry the exact migration steps. Post-1.0 we will follow strict semver.

The base URL defaults to `https://api.uluops.ai/api/v1/registry`.

## API Reference

### Client Configuration

```typescript
const client = new RegistryClient({
  // Authentication (choose one)
  apiKey: process.env.ULUOPS_API_KEY,  // API key (preferred)
  sessionToken: 'jwt-token',   // Existing session token
  email: 'user@example.com',   // Email for session auth (requires password)
  password: 'secret',          // Password for session auth (requires email)

  // Connection settings
  timeout: 30000,              // Request timeout in ms (default: 30000)
  retries: 3,                  // Total attempts per request, first try included (default: 3; 1 = no retry)
  orgSlug: 'my-org',           // Org for DEFINITION WRITES (sent as X-Org-Slug on those only — see below)
  debug: false,                // Enable debug logging

  // Acting for an end user (servers that call the registry on a user's behalf)
  forwardedFor: '203.0.113.9', // End user's IPv4, sent as X-Forwarded-For on every request (login too).
                               // Dotted quad only; anything else throws ClientRefusedError.
                               // A per-request X-Forwarded-For header is always refused.

  // Callbacks
  onTokenRefresh: (token) => { /* handle token refresh */ },
  onRateLimitApproaching: (info) => {  // info: RateLimitInfo (exported from the package root)
    console.warn(`Rate limit: ${info.remaining}/${info.limit} remaining, resets ${info.reset}`);
  },
  rateLimitThreshold: 0.1,  // Fire when <10% remaining (default)
  onRetry: ({ attempt, maxAttempts, error, delayMs }) => {
    console.warn(`Retry ${attempt}/${maxAttempts} after ${delayMs}ms: ${error.message}`);
  },
  onSecurityEvent: (event) => { /* route to telemetry — see "Security Events" */ },
});
```

### Security Events

Since `@uluops/sdk-core@0.14.0`, the client exposes a structured security-event channel. Pass `onSecurityEvent` to route the security-relevant events the client already observes to your telemetry sink. The handler is forwarded to the underlying sdk-core client; delivery is best-effort and fire-and-forget (a throwing handler is caught and logged, never propagated into request flow).

```typescript
import { RegistryClient, type SecurityEvent } from '@uluops/registry-sdk';

// Stands for your own telemetry sink.
declare const siem: { alert(name: string, fields: Record<string, unknown>): void };

const client = new RegistryClient({
  apiKey: process.env.ULUOPS_API_KEY,
  onSecurityEvent: (event: SecurityEvent) => {
    switch (event.type) {
      case 'auth_failure':           siem.alert('auth_rejected', { authType: event.authType, requestId: event.requestId }); break;
      case 'redirect_rejected':      siem.alert('redirect_blocked', { origin: event.baseUrl }); break;
      case 'token_refresh_failed':   siem.alert('session_refresh_failed', {}); break;
      case 'auth_strategy_replaced': siem.alert('credential_swapped', { from: event.previousType, to: event.newType }); break;
    }
  },
});
```

| Event `type` | Fires when |
|--------------|-----------|
| `auth_failure` | A sent credential is rejected with 401 (and not transparently refreshed) |
| `redirect_rejected` | The configured origin returns a 3xx the SDK refuses to follow |
| `token_refresh_failed` | A session token refresh (re-login) is rejected |
| `auth_strategy_replaced` | The live credential is swapped via `setAuthStrategy` |

The registry SDK runs a separate `authBaseUrl` (login/refresh delegates to the ops API), so a `redirect_rejected` on the credential-carrying login POST is reported against `authBaseUrl`. A blocked redirect throws **`RedirectError`** (re-exported from `@uluops/registry-sdk/errors`, non-retryable — catch it with `isRedirectError(e)` where you previously caught `NetworkError`). The `SecurityEvent` union and member types are exported from the package root.

### Client Instance Methods

| Method | Returns | Description |
|--------|---------|-------------|
| `isAuthenticated()` | `boolean` | Whether the client holds a credential to send: `true` for an API key or delegation client; for a session, once it has a token not past its known expiry. It does not ask the server, so a revoked key still reads `true` |
| `getAuthType()` | `'api_key' \| 'session' \| 'service_credential' \| null` | The authentication strategy in use (type exported as `ConcreteAuthType`). **An exhaustive `switch` needs a `'service_credential'` case** (a delegation client; new in 0.68.0) |
| `login(email, password)` | `Promise<LoginResult>` | Login with email/password via the ops API. Throws `ClientRefusedError` on an API-key or delegation client |
| `clearLocalSession()` | `void` | Clear the local session token (no server-side revocation) |
| `getHttpClient()` | `RegistryHttpClient` | Access the underlying HTTP client for custom requests |

---

### Definitions (`client.definitions`)

Manage AI workflow definitions (agents, commands, workflows, pipelines).

#### `list(query?)`

List definitions with optional filters.

| Parameter | Type | Description |
|-----------|------|-------------|
| `type` | `DefinitionType` | Filter by type ('agent', 'command', 'workflow', 'pipeline') |
| `status` | `DefinitionStatus` | Filter by status ('draft', 'published', 'deprecated', 'archived') |
| `domain` | `Domain` | Filter by domain |
| `authorId` | `string` | Filter by author user ID |
| `visibility` | `Visibility` | Filter by visibility |
| `search` | `string` | Keyword text search (legacy behavior when `match` is omitted) |
| `name` | `string` | Literal identifier, trimmed and lowercased, 1–100 printable ASCII characters before trimming; implies exact matching |
| `match` | `'exact' \| 'prefix' \| 'text'` | Explicit search mode; exact/prefix require `name`, text requires nonblank `search` |
| `tag` | `string \| string[]` | Independent OR-any tag filter; tags are not keyword searched |
| `isFork` | `boolean` | `true` = only forks, `false` = only originals |
| `authorshipType` | `AuthorshipType` | Filter by authorship ('human', 'agent', 'collaborative', 'automated') |
| `agentType` | `AgentType` | Filter by agent type |
| `tier` | `Tier` | Filter by **authorship provenance** (`'user'` community, `'org'` organization-endorsed, `'pro'` UluOps-curated). Not a subscription tier: `SubscriptionTier` also has `'pro'`, so `tier: 'pro'` type-checks but returns curated definitions, not paid-plan content |
| `sortBy` | `SortField` | Sort field — `'name'`, `'createdAt'`, `'updatedAt'`, `'executionCount'` (total runs), `'uniqueExecutionCount'` (distinct users) |
| `sortOrder` | `SortOrder` | 'asc' or 'desc' |
| `limit` | `number` | Max results (default: 50, max: 200) |
| `offset` | `number` | Pagination offset |
| `include` | `ListDefinitionsInclude[]` | Derived per-row fields, off by default. Only value: `'epistemicNature'` (needs a registry-api from 2026-12-08 or later). Any other value throws `ClientRefusedError` before a request. The accepted set is exported as `LIST_DEFINITIONS_INCLUDES`. |

```typescript
const agents = await client.definitions.list({
  type: 'agent',
  status: 'published',
  limit: 20,
});
```

**Search modes.** Use `{ name: 'code-validator' }` for exact identifier matching, or
`{ name: 'code-', match: 'prefix' }` for a literal prefix. Punctuation, quotes,
`%`, `_`, and backslashes are preserved as data. `name` cannot be combined with
`search` or `match: 'text'`. Explicit text search uses
`{ search: 'validation', match: 'text' }`; explicit text queries require 1–100 printable ASCII characters before trimming and cannot be blank.

Every operation with `name` or explicit `match` fetches `/capabilities` and requires
`contracts.definitionSearch` to advertise `name-v1`. Unsupported, missing or
malformed support throws `UnsupportedDefinitionSearchContractError` from
`@uluops/registry-sdk/errors` before the list request, with no fallback. Capability
authentication and transport errors remain intact. Legacy search does not negotiate.

<details><summary>How keyword search matches (server behaviour)</summary>

Keyword terms of at least three characters after sanitization use FULLTEXT over
`name`, `display_name`, and `description`. Short original searches fall back to
`name`/`display_name`; longer searches whose sanitized terms are shorter than
three characters fall back across those fields plus `description`. Tags remain
an independent OR-any filter. A row may include numeric `relevance` for actual
FULLTEXT matches; legacy and identifier results need not include a score.

</details>

**List items carry risk scalars**: each `DefinitionListItem`
includes `riskLevel`, `scanStatus`, and `deepStatus` — the safety verdict
denormalized to the list grain, so agents and tools can rank or warn during
discovery without a per-definition `get`. Gate on `isListVerdictTrustworthy(item)` before treating
`riskLevel: 'none'` as clean — an absent/null triple means *not yet scanned*
(pending), and `'none'` beside `scanStatus: 'failed'` means *could not
determine*, never clean.

```typescript
import { isListVerdictTrustworthy } from '@uluops/registry-sdk';

for (const item of agents.definitions) {
  if (!isListVerdictTrustworthy(item)) {
    console.warn(`${item.name}: scan pending/incomplete — verdict unknown`);
  } else if (item.riskLevel !== 'none') {
    console.warn(`${item.name}: ${item.riskLevel} risk signals — inspect riskProfile via get()`);
  }
}
```

**Verdict currency**: list items also carry
`analyzerStale: boolean | null` — whether the verdict predates the registry's
current analyzer (detector set), computed server-side at read time. `null` =
never scanned, `true` = stale (the registry already demotes such rows in
search ordering), `false` = current. **Informational only**: it is
deliberately not part of `isListVerdictTrustworthy` — a stale verdict is
still a real verdict. Surface it as a disclosure:

```typescript
if (item.analyzerStale) {
  console.info(`${item.name}: risk verdict predates the current analyzer — may be outdated`);
}
```

**Epistemic nature**: with `include: ['epistemicNature']`, each **agent** row carries
`epistemicNature: { verifiability?, determinism?, claim_type? } | null`, read by the registry from the
agent's YAML (`agent.interface.epistemic_nature`) at request time. That replaces a `get` per agent
when all you need is the nature. `null` means the YAML has no such block. A key appears only when
its YAML value is a string, and the values are plain strings, not an enum, so a value added later
does not fail the list. Without `include`, and on other row types, the field is absent. A registry
older than 2026-12-08 refuses the parameter with a 400.

```typescript
const { definitions } = await client.definitions.list({
  type: 'agent', status: 'published', limit: 200, include: ['epistemicNature'],
});
const checkable = definitions.filter((d) => d.epistemicNature?.verifiability === 'mechanically_checkable');
```

#### `get(type, name, version?, options?)`

Get a definition by type, name, and optional version. `name` is a bare name: it means the org that
first published it, even with `orgSlug` configured — see
[`orgSlug` scopes definition writes](#orgslug-scopes-definition-writes) for reading your own org's
copy of a name another org published first.

| Option | Type | Description |
|--------|------|-------------|
| `includeYaml` | `boolean` | Include raw YAML content in response |
| `includeRuntime` | `boolean` | Include rendered markdown in response |
| `includeRefs` | `boolean` | Include dependency references |
| `normalize` | `boolean` | Also return the runtime-ready `normalized` object, computed server-side (default `false`); see [Server-Side Normalization](#server-side-normalization) |

```typescript
// Get latest version
const def = await client.definitions.get('agent', 'code-validator');

// Get specific version
const def = await client.definitions.get('agent', 'code-validator', '1.11.1');

// Include YAML and rendered markdown
const full = await client.definitions.get('agent', 'code-validator', '1.11.1', {
  includeYaml: true,
  includeRuntime: true,
});
```

#### `create(type, name, body)`

Create a new draft definition.

```typescript
const def = await client.definitions.create('agent', 'my-agent', {
  yaml: `
agent:
  interface:
    name: my-agent
    version: 1.0.0
    description: My custom agent
  `,
  visibility: 'public',
});
```

#### `update(type, name, version, body)`

Update an existing draft definition.

```typescript
const def = await client.definitions.update('agent', 'my-agent', '1.0.0', {
  yaml: updatedYaml,
});
```

#### `delete(type, name, version)`

Delete a draft definition. Published definitions cannot be deleted.

```typescript
await client.definitions.delete('agent', 'my-agent', '1.0.0');
```

#### `publish(type, name, version)`

Publish a draft definition to make it available.

**Returns `PublishResult` (`{ definition, warnings }`)** — not a bare
`Definition`. `warnings` is always an array (possibly empty) of non-fatal notices: the
definition is published. Examples: a `recommends` reference that did not resolve, a command's
`UNRESOLVED_AGENT`, safety-scan failures. **A translation failure is not one of them**: since
registry-api 0.51.1 it refuses the publish with 422 (`UnprocessableError`). These notices are
not preview's `publish.warnings`, which are validation diagnostics.

```typescript
const result = await client.definitions.publish('agent', 'my-agent', '1.0.0');
console.log(result.definition.status); // 'published'
if (result.warnings.length > 0) {
  console.warn('Publish warnings:', result.warnings.map((w) => w.code));
}
```

#### `deprecate(type, name, version, body)`

Deprecate a published definition.

```typescript
const def = await client.definitions.deprecate('agent', 'my-agent', '1.0.0', {
  reason: 'Replaced by my-agent-v2',
  successor: 'my-agent-v2@1.0.0',
});
```

#### `archive(type, name, version)`

Archive a deprecated definition. This is a terminal state that removes the definition from discovery.

```typescript
await client.definitions.archive('agent', 'my-agent', '1.0.0');
```

#### Safety Analysis (`definition.riskProfile`)

Definitions may carry a `riskProfile` populated by the registry's safety scanner
at publish time. It is `undefined`/`null` when the version has not been scanned.
All safety types are exported from the package root and from
`@uluops/registry-sdk/types`.

> **Gate on `isVerdictTrustworthy(profile)` before trusting the verdict.** It
> returns `false` when the sync scan failed (`scanStatus: 'failed'`), the deep
> analysis errored (`deep.status: 'error'`), or there is no profile. In the first
> two cases `aggregateRiskLevel` still reads `'none'`, but that is a sentinel for
> "could not determine", not a clean verdict. `deep: null` (skipped or not yet
> run) stays trusted.

```typescript
import {
  isVerdictTrustworthy,
  type RiskProfile,
  type RiskLevel,
  type SafetySignal,
} from '@uluops/registry-sdk';

const def = await client.definitions.get('agent', 'my-agent', '1.0.0');

if (!isVerdictTrustworthy(def.riskProfile)) {
  // Never scanned, or the scan failed — the verdict cannot be trusted.
  console.warn('Safety verdict unavailable — definition not fully analyzed.');
} else if (def.riskProfile!.aggregateRiskLevel !== 'none') {
  for (const signal of def.riskProfile!.sync.signals) {
    console.warn(`[${signal.severity}] ${signal.title} — ${signal.detail}`);
  }
}
```

| `riskProfile` field | Type | Description |
|---------------------|------|-------------|
| `aggregateRiskLevel` | `RiskLevel` (`'none' \| 'medium' \| 'high'`) | Combined risk across sync + deep analysis. Read it only after `isVerdictTrustworthy` (above). |
| `scanStatus` | `'complete' \| 'failed'` (optional) | Sync scan outcome. Absent on legacy rows → treat as `'complete'`. When `'failed'`, the verdict could not be determined. |
| `scanFailedReason` | `'parse_error' \| 'timeout' \| 'internal'` (optional) | Present when `scanStatus === 'failed'`. |
| `sync` | `SyncScanResult` | Synchronous publish-time scan: `capabilities`, `signals[]`, `riskLevel` |
| `deep` | `DeepAnalysisResult \| null` | Background deep analysis (`findings[]`), `null` until it runs. `deep.status: 'error'` means the deep verdict could not be determined (empty `findings` is a sentinel, not clean); `deep.errorReason` names why, from a server-owned vocabulary that grows — treat it as display text. `deep.droppedFindings` (since 0.49.0), when present, counts agent findings the persisted vocabulary could not hold. |
| `lastUpdated` | `string` | ISO timestamp of the most recent scan |

Risk levels are `none`, `medium`, or `high` — there is deliberately no `low`
(a signal always means something). Risk reflects *evidence of misuse*, not
capability count or provenance.

**At the list grain** the verdict travels as `riskLevel`, `scanStatus` and `deepStatus` on each `DefinitionListItem`; see [`list(query?)`](#listquery) and gate with `isListVerdictTrustworthy(item)`.

---

### Versions (`client.versions`)

Manage definition version history.

#### `list(type, name, options?)`

List all versions of a definition. Each item carries per-version author identity:
`createdBy` (user ID), `createdByName` (resolved username, `null` for deleted users),
and `provenance` (the version's contributor record) — so the version history tells
the full authorship story even when different org members published different versions.
Items also carry `status` (`draft`/`published`/`deprecated`, registry API ≥0.54.0) —
which shows which version is live without a per-version lookup.

```typescript
const { versions } = await client.versions.list('agent', 'code-validator', {
  limit: 20,
  offset: 0,
});
for (const v of versions) {
  console.log(`${v.version} [${v.status ?? 'unknown'}] by ${v.createdByName ?? v.createdBy} (${v.changeType ?? 'initial'})`);
}
```

#### `diff(type, name, fromVersion, toVersion, options?)`

Compare two versions showing changes. The response shape depends on the `format` option:

For an applicable patch, see [combined unified version diffs](#combined-unified-version-diffs).

```typescript
// Section-level summary (default)
const summary = await client.versions.diff('agent', 'code-validator', '1.0.0', '2.0.0');
console.log(summary.sectionsAdded, summary.sectionsRemoved, summary.sectionsModified);

// Unified text diff
const unified = await client.versions.diff('agent', 'code-validator', '1.0.0', '2.0.0', {
  format: 'unified',
});
console.log(unified.unified); // string containing unified diff

// Field-level diff with suggested semver bump
const fields = await client.versions.diff('agent', 'code-validator', '1.0.0', '2.0.0', {
  format: 'fields',
});
console.log(fields.suggestedBump); // 'major' | 'minor' | 'patch'

// Full raw YAML
const full = await client.versions.diff('agent', 'code-validator', '1.0.0', '2.0.0', {
  full: true,
});
console.log(full.fromYaml, full.toYaml);
```

#### Combined unified version diffs

Select `diffContract: 'combined-v1'` with `format: 'unified'` to get an applicable
patch. Add `full: true` to also receive exact `sourceYaml` and `targetYaml` bytes.
The response discriminates on `diffContract`, `format`, and `full`. An unchanged
pair returns `unified: ''`. The SDK checks authenticated `/capabilities` on each
operation and refuses unsupported contracts; authentication errors remain intact.

```typescript
const result = await client.versions.diff('agent', 'example', '1.0.0', '2.0.0', {
  diffContract: 'combined-v1', format: 'unified', full: true,
});
// result.unified, result.sourceYaml, result.targetYaml
```

Omitting the selector preserves legacy behavior: `full: true` returns
`fromYaml`/`toYaml` and takes precedence over `format`. That default remains until
a future major release with at least 90 days notice.

---

### Validation (`client.validation`)

Validate definition YAML before creating.

#### `validate(type, yaml)`

Validate YAML against the schema.

```typescript
const result = await client.validation.validate('agent', yamlContent);
if (result.valid) {
  console.log('YAML is valid');
} else {
  console.log('Errors:', result.errors);
}
for (const w of result.warnings ?? []) console.log(`${w.code} ${w.path ?? '(document)'}: ${w.message}`);
console.log(result.closure); // agents: { mode: 'warn', demoted: 0 }
```

The result also keeps `warnings`, `schemaVersion`, `validatedAt` and, for agents,
`closure: { mode, demoted }`. Against a registry-api that serves the ADL v1.20 closure fields, agent diagnostics carry the factory's codes (`UNKNOWN_KEY`, `UNKNOWN_FAILURE_MODE`,
`UNRENDERED_KEY`, …) instead of a uniform `SCHEMA_ERROR`, a `path` that is a JSON pointer naming the
offending key, and `key` / `demotedFrom` where they apply. `/validate` runs the publish gate's
validation under the same closure mode, so its `valid` predicts that **one** of publish's checks.
Publish also refuses on blocking dependency references and on a translation failure; for the whole
decision, read preview's `publish.publishable` (below).

`code`, `severity` and `closure.mode` are open strings: the factory owns those vocabularies and a
release may add to them, so match the values you know and treat others as unknown rather than
exhaustively switching. `path` is optional: whole-document errors (`PAYLOAD_TOO_LARGE`,
`INVALID_ENCODING`) carry none.

---

### Dependencies (`client.dependencies`)

Query dependency relationships between definitions.

> Upgrading from before 0.31.0: `DependencyGraph` / `DependencyEdge` were replaced by `DependencyGraphResponse` and `DependentsResponse`; see the [CHANGELOG](./CHANGELOG.md#0310---2026-06-08) to migrate.

#### `get(type, name, version, options?)`

Get the dependency graph for a definition. Returns `DependencyGraphResponse`:
`{definition, graph: DependencyNode (recursive), flat: FlatDep[], totalCount, maxDepth}`.

```typescript
import type { DependencyNode } from '@uluops/registry-sdk';

const result = await client.dependencies.get('workflow', 'my-workflow', '1.0.0', {
  maxDepth: 3,
});

// result.graph is the root DependencyNode (recursive tree)
console.log('Root:', result.graph.name, result.graph.version);
console.log('Direct deps:', result.graph.dependencies.length);

// result.flat is a pre-flattened list with depth labels for table rendering
for (const dep of result.flat) {
  console.log(`  depth ${dep.depth}: ${dep.type}/${dep.name}@${dep.version}`);
}

console.log('Total transitive deps:', result.totalCount);
console.log('Max depth resolved:', result.maxDepth);

// Or walk the recursive tree directly:
function walk(node: DependencyNode, depth = 0) {
  const ctx = node.context ? `  [${node.context}]` : '';
  console.log('  '.repeat(depth) + `${node.type}/${node.name}@${node.version}${ctx}`);
  for (const child of node.dependencies) walk(child, depth + 1);
}
walk(result.graph);
```

#### `getDependents(type, name, version)`

Get definitions that depend on this one. Returns `DependentsResponse`:
`{definition, dependents: Dependent[], totalCount}`. Each `Dependent` carries a
`context` field describing how it references the target (e.g. `"invokes.agent"`,
`"phase validate"`, `"dependencies.requires"`).

```typescript
const result = await client.dependencies.getDependents('agent', 'code-validator', '1.0.0');

console.log(`${result.totalCount} dependents of`,
  `${result.definition.type}/${result.definition.name}@${result.definition.version}`);

for (const dep of result.dependents) {
  // dep.context describes how the dependent uses this definition
  console.log(`  ${dep.type}/${dep.name}@${dep.version}  ←  ${dep.context}`);
}
```

<a id="whose-definition-a-row-names"></a>
**Whose definition a row names.** Two orgs can hold one name, so every row of `get()` (the tree and `flat`) and
`getDependents()`, and every `definition` in [`forks.list()`](#listtype-name-version), also carries:

- `namespace`: `@org/name` of that definition, or `null` when the org could not be read.
- `claimed`: whether the bare `type/name@version` is known to mean this row. When `false`, passing `name` to another
  method can return a different org's definition; read the row through `RegistryHttpClient` with a
  [per-call org header](#orgslug-scopes-definition-writes) instead.

Both are `undefined` from a registry API older than 2026-12-23. That means unknown, so test `claimed === false`, not `!claimed`.

---

### Forks (`client.forks`)

Fork definitions to create derivatives.

#### `create(type, name, version, body)`

Fork a definition to a new name.

```typescript
const forked = await client.forks.create('agent', 'code-validator', '1.0.0', {
  name: 'my-code-validator',
});
```

#### `isForkable(type, name, version)`

Check if a definition can be forked.

```typescript
const check = await client.forks.isForkable('agent', 'code-validator', '1.0.0');
if (check.canFork) {
  console.log('Can fork!');
}
```

#### `getAncestry(type, name, version)`

Get the fork lineage for a definition. Returns `{ isFork, fork, source, sourceAvailable, chain, depth, root }` — if the definition is a fork, `fork` is the fork record and `source` is a slim summary of the **live** source definition.

On registry API ≥0.54.0 the response also carries the **full ancestry in one call**: `chain` (one entry per ancestor, immediate parent first, root last — each with the durable fork-record snapshot plus the live source summary when that ancestor still exists), `depth` (chain length), and `root` (the fork tree's origin, `null` if deleted).

`source` becomes `null` (and `sourceAvailable` becomes `false`) once the source is deleted. The origin is still readable from the durable snapshot on the fork record — `fork.sourceType` / `fork.sourceName` / `fork.sourceVersion` — captured at fork time and surviving source deletion (registry API ≥ V1 `2026-06-16`).

```typescript
const lineage = await client.forks.getAncestry('agent', 'my-validator', '1.0.0');
if (lineage.isFork) {
  if (lineage.sourceAvailable) {
    console.log('Forked from (live):', lineage.source?.name);
  } else {
    // Source deleted — origin still known from the durable snapshot.
    console.log('Forked from (origin):', `${lineage.fork?.sourceName}@${lineage.fork?.sourceVersion}`);
  }
  console.log('Forked at:', lineage.fork?.forkedAt);

  // Full ancestry in one call (API >=0.54.0):
  for (const hop of lineage.chain ?? []) {
    console.log(`  ancestor: ${hop.sourceName}@${hop.sourceVersion}${hop.sourceAvailable ? '' : ' (deleted)'}`);
  }
  console.log('Tree root:', lineage.root?.name ?? '(deleted)', 'depth:', lineage.depth);
}
```

#### `list(type, name, version)`

List all forks of a definition.

```typescript
const result = await client.forks.list('agent', 'code-validator', '1.0.0');
console.log(result.totalForks); // 2
result.forks.forEach(({ fork, definition }) => {
  // A fork often keeps its source's name; namespace says whose it is.
  console.log(definition?.namespace ?? definition?.name, fork.forkedAt);
});
```

`definition.claimed` says whether the bare name reaches the fork: see [whose definition a row names](#whose-definition-a-row-names).

---

### Executions (`client.executions`)

Record executions and query aggregated statistics.

#### `record(type, name, version, body)`

Record an execution of a definition — the write side that feeds execution
analytics. **Idempotent**: if `body.runId` is provided and already recorded, the
existing count is returned (`duplicate: true`) without double-counting.

| `body` field | Type | Description |
|--------------|------|-------------|
| `source` | `string` | Attribution label — `'cli'`, `'api'`, `'sdk'`, `'mcp'`, or any custom string |
| `runId` | `string?` | Optional idempotency key; repeat calls with the same `runId` are deduplicated |

```typescript
const result = await client.executions.record('agent', 'code-validator', '1.0.0', {
  source: 'sdk',
  runId: 'run-abc-123',
});
console.log(result.recorded, result.duplicate, result.executionCount);
```

Returns `RecordExecutionResult`: `{ recorded, duplicate, executionCount, definition }`.

#### `getStats(type, name, version, window?)`

Get aggregated execution statistics. No authentication required.

```typescript
const stats = await client.executions.getStats('agent', 'code-validator', '1.0.0', 60);
console.log(`Total executions: ${stats.totalCount}`);
console.log(`Recent executions: ${stats.recentCount}`);
console.log(`Window: ${stats.windowMinutes} minutes`);
```

---

### Stars (`client.stars`)

Star and unstar definitions. Stars are tracked per-user per-definition (not per-version). All operations are idempotent and require authentication.

#### `getStatus(type, name, version?)`

Check if the authenticated user has starred a definition.

```typescript
const status = await client.stars.getStatus('agent', 'code-validator');
console.log(status.starred); // true
console.log(status.starCount); // 42
```

#### `star(type, name, version?)`

Star a definition. No-op if already starred.

```typescript
const result = await client.stars.star('agent', 'code-validator');
console.log(result.starCount); // 43
```

#### `unstar(type, name, version?)`

Unstar a definition. No-op if not starred.

```typescript
const result = await client.stars.unstar('agent', 'code-validator');
console.log(result.starCount); // 42
```

---

### Sprites (`client.sprites`)

A published agent icon as an [agent-pane](https://www.npmjs.com/package/@uluops/agent-pane-theme) theme file. Only an agent has one. Both methods are reads: they work signed out for public agents, and neither sends `X-Org-Slug`. A bare name means the org that holds the name's claim (its first publisher, followed through a rehome); pass `org` (a slug, without `@`) to read another org's agent, which reaches the `@org/name` route. `org` is the way these reads name another org's agent, and stays so: once the SDK accepts qualified names (`@org/name`), one whose org disagrees with `org` will be refused.

**The registry judges the values.** Name, org, version and the batch size are sent as given, and a bad one comes back as a 400 `VALIDATION_ERROR` whose `details` name the field (`{ "items.1.name": ["must be lower-case letters, …"] }`); the SDK keeps no copy of those rules to drift. It refuses before sending only what the registry could not see: an option or item key other than those listed, inherited keys included (they would be dropped before the request, so a mistyped `orgSlug` would read the bare name's agent, which can be another org's); a value that is not a string; and, on the single read, what would change the path: an empty value, a `/`, a name of `.` or `..`, or an `@` in the name (the registry would split `x@1.0.0` into a version; pass `{ version }`, and `{ org }` for `@org/name`).

#### `theme(name, options?)`

One agent's theme file. `options.org` and `options.version` are optional. **`version` does not pin the file.** The registry binds an icon to the lineage, so the file's thinker, agent type and icon come from the lineage's published head whatever version is named (the registry's SP22): `{ version: '1.0.0' }` returns today's file, as long as 1.0.0 exists and you can see it. A version decides only which row must exist. `'latest'` asks for the public head (newest published, else newest deprecated, never archived), an omitted version for the head, which can be archived; the two answer differently only for an agent whose every version is archived (200 without a version, 404 with `'latest'`).

```typescript
const file = await client.sprites.theme('aristotle-analyst');
console.log(file.fileName);   // 'aristotle.theme.json'
console.log(file.binds);      // { profile: 'aristotle' }: the thinker's agents, where no file binds one by name
console.log(file.outranks);   // []: replaces no other agent's built-in look

const theirs = await client.sprites.theme('code-validator', { org: 'acme' }); // @acme/code-validator
```

`content` is the exact file text: write those bytes. `outranks` names the agents whose built-in pane look the file replaces beyond its own purpose, so warn on any non-empty list. It is the registry's estimate, in both directions: it is computed from the platform agents a signed-out visitor can see, so `[]` can still miss one that is private there; and it can overstate, since an agent already held in the folder by its own name-bound file keeps that look, and a pane already running keeps what it loaded until it restarts. `notes` names each colour the theme format could not draw. `binds` is what the pane matches; `icon.source` only says where the icon came from, so an agent's own file (`binds: { name }`) can carry a thinker's icon (`source: 'profile'`). Build a file name from the `theme_id` inside `content` and check it before writing; do not take `fileName` on trust. A thinker's `theme_id` can be `<key>.thinker` when a platform agent carries the thinker's name, and that can change as agents are published.

Refusals arrive as `RegistryApiError`: 400 `VALIDATION_ERROR` for a value the registry refuses, 404 (not found, or `NO_ICON` for an agent with only the plain body), 409 `AMBIGUOUS_NAME`, 422 `ICON_GRID`, 422 `THEME_INVALID` with `details.problems` and `details.notes`, and 500 `INTERNAL_ERROR` for an icon that cannot be made a file. A 200 whose shape drifted (no `outranks`) is a `ResponseValidationError`. Check `code` before the status: `NO_ICON` is a 404, and sdk-core's `NotFoundError` appends " not found" to its message.

#### `themes(items)`

Up to 100 agents (`MAX_THEME_BATCH`) in one request, each `{ name, org?, version? }` with the rules above. One result per item, in order; an item the registry refused (any of the refusals above) carries its error as data (`{ status, error: { code, message, details? } }`, not a thrown class) and does not fail the others. Its `message` and every string in `details` have control characters stripped and sensitive keys redacted, so they are safe to print. What fails the whole call: an item that is not an object or carries another key (`ClientRefusedError` before sending, naming `items[i]`); a value or batch size the registry refuses (its 400 names `items.N.field`; split a longer list yourself, as the registry takes 100); any other refusal of the whole request; and a response that drifted (`ResponseValidationError`, naming `results.i` and the field). An empty list answers `[]` with no request. It is a POST but a read, so it is retried as a GET is.

```typescript
const results = await client.sprites.themes([
  { name: 'aristotle-analyst' },
  { name: 'code-validator', org: 'acme' },
]);
for (const r of results) {
  if ('theme' in r) console.log(r.theme.fileName);
  else console.log(r.status, r.error.code); // e.g. 404 'NO_ICON'
}
```

---

### Translation (`client.translation`)

Manage definition translation between schema versions.

#### `getVersion()`

Get the current translator version.

```typescript
const version = await client.translation.getVersion();
console.log(`Translator: ${version.translatorVersion}`);
```

#### `retranslate(type, name, version, options?)`

Re-translate a definition with the latest translator. The result's `changed`
flag (registry API ≥0.54.0) distinguishes a correct no-op — work performed,
artifacts identical — from a retranslation that actually updated `runtimeMd`.

```typescript
const result = await client.translation.retranslate('agent', 'my-agent', '1.0.0', {
  createNewVersion: true,
});
if (!result.changed) {
  console.log('Already current — translator ran and produced identical artifacts.');
}
```

#### `upgradeDefinition(type, name, body)`

Upgrade a legacy definition without storage/translation metadata to a new major
version. The result contains `type`, `name`, `version`, `previousVersion`,
`translatorVersion` and `upgraded: true`; newer APIs also return `promptHash` and
`schemaVersion`. It does not contain a nested definition or a changes map.
With the upgraded Registry API, current-format agent drafts and already translated definitions refuse with HTTP 409
and `details.applicationState: "not_applied"`; use publish/retranslate as appropriate.
If `ResponseValidationError` occurs after the upgrade write, its details report
`applicationState: "unknown"`. Read the definition and list versions before retrying.

```typescript
const result = await client.translation.upgradeDefinition('agent', 'legacy-agent', {
  yaml: oldFormatYaml,
});
```

---

### Models (`client.models`)

Query the AI model catalog.

#### `list(query?)`

List available AI models.

```typescript
const result = await client.models.list({
  provider: 'anthropic',
  tier: 'premium',
});
for (const model of result.models) {
  // `limits.context` is the model's max context window (tokens). Optional:
  // treat a missing window or `0` as "unknown" — some synced rows have no limit.
  const window = model.limits?.context || undefined;
  console.log(`${model.provider}/${model.modelId}: ${model.displayName} (window: ${window ?? 'unknown'})`);
}
```

#### `get(provider, modelId)`

Get details for a specific model.

```typescript
const model = await client.models.get('anthropic', 'claude-opus-5-6');
const routed = await client.models.get('openrouter', 'anthropic/claude-sonnet-4'); // id contains '/'
console.log(model.capabilities);
// Sample values as the registry served them on 2026-12-31; read current ones from the response.
console.log(model.limits); // { context: 1000000, output: 128000 }
console.log(model.cost);   // { input: 4, output: 20, cacheRead: 0.2, ... } — USD per MILLION tokens
```

**Capabilities (`model.capabilities`)** — `vision`, `tools`, `streaming`, `reasoning`,
`structuredOutput`, `structuredOutputWithTools`; each optional, and the SDK never invents one: absent
means the response did not say. **`false` does not reliably mean "cannot"**: the registry serves
`reasoning` (and `vision`/`tools`) as `false` when its own record is missing or unparseable, so treat
`false` as "not known to", not "known not to". `reasoning` means the model *can* think before
answering (extended thinking) — whether a run does is the caller's choice. `extendedThinking` is a
deprecated alias of `reasoning`, filled from it on every model the SDK returns. The alias is **read-only**: filter
lists with `capability: 'reasoning'` — the registry ignores `capability: 'extendedThinking'` and
returns the unfiltered list. If you parse responses yourself with the exported `modelSchema` (from
`@uluops/registry-sdk/types`), apply `normalizeCapabilities(model.capabilities)` (from
`@uluops/registry-sdk`) to get the same alias.

**Ids containing `/`** (every OpenRouter slug) are fetched with the registry's query-string lookup
(`GET /models/lookup?provider=&modelId=`, registry API `2026-10-03`+). The path form cannot carry
them: the registry's edge decodes `%2F` before routing. Ids without `/` use the path form as before.
On a 404, `error.details.reason` says which kind: `'model'`, `'alias'` or `'route'` (the request
matched no endpoint, for example against an older registry without the lookup route).

**Pricing (`model.cost`)** — present on models from `list()`, `get()`, and
`resolveAlias()` (registry API `2026-07-26`+). Rates are USD per **million** tokens
(models.dev convention). `null` or absent means *unpriced* — the registry only emits
the block when both input and output rates exist; it never fabricates
`{input: 0, output: 0}`, so a cost of `0` never means "unknown". `sourceUpdatedAt` is
the models.dev per-model `last_updated` date (model-entry provenance, not a
cost-specific capture date) — treat rates without it as provenance-unknown.

```typescript
if (model.cost) {
  const usd = (inputTokens * model.cost.input + outputTokens * model.cost.output) / 1e6;
}
```

#### `listProviders()`

List all model providers.

```typescript
const providers = await client.models.listProviders();
```

#### `listAliases()`

List model aliases (e.g., 'latest', 'opus').

```typescript
const aliases = await client.models.listAliases();
```

#### `resolveAlias(alias)`

Resolve an alias to a concrete model.

```typescript
const resolution = await client.models.resolveAlias('opus');
console.log(`${resolution.alias} → ${resolution.target}`);
```

An alias containing `/` (e.g. `~anthropic/claude-fable-latest`) uses the query-string form,
`GET /models/resolve?alias=`.

---

### Languages (`client.languages`)

Access definition language schemas (ADL, CDL, WDL, PDL).

#### `list()`

List all definition languages with current version info.

```typescript
const result = await client.languages.list();
for (const lang of result.languages) {
  console.log(`${lang.abbreviation} v${lang.currentVersion}: ${lang.displayName}`);
}
```

#### `get(id)`

Get a definition language with its full JSON Schema.

```typescript
const adl = await client.languages.get('adl');
console.log(adl.schema.title);    // "Agent Definition Language (ADL) Schema"
console.log(adl.schema.version);  // the current ADL version, e.g. "1.21.0"
// adl.schema.content contains the full JSON Schema object
```

---

### Users (`client.users`)

Query public user profiles.

#### `get(id)`

Get a public user profile by ID.

```typescript
const user = await client.users.get('user-uuid');
console.log(user.username, user.name);
```

#### `batch(ids)`

Batch lookup multiple users (max 100).

```typescript
const users = await client.users.batch(['id1', 'id2', 'id3']);
console.log(users['id1']?.username);
// Unknown IDs return null — the key is present but the value is null
console.log(users['nonexistent-id']); // null
```

#### Batch user lookup metadata

`client.users.batch(ids)` returns the existing user map. Opt into omissions with
`client.users.batch(ids, { format: 'envelope' })`, which returns
`{ data, foundIds, missingIds }`. This format normalizes UUID inputs to lowercase,
deduplicates them in request order, and returns both ID arrays in that order with
canonical lowercase spelling. Unknown, deleted, and null profiles are missing.
The original 100-input limit applies before deduplication. Empty input returns an
empty result without HTTP. The existing API must return valid `found`/`notFound`
metadata; missing or inconsistent metadata raises `ResponseValidationError`
with `users.batch` context, without a fallback or retry under legacy semantics.

---

### Render (`client.render`)

Get rendered definition output.

#### `get(type, name, version, options?)`

Get the fully rendered/resolved definition. `render.get` accepts the literal `"latest"` and sends no version for it, so the registry reads the definition's head: the published head, else the newest deprecated or archived version. Other calls (`definitions.get`, `stars`, …) read the same head when you omit the argument and refuse `"latest"` with `ClientRefusedError`. The [sprite theme reads](#sprites-clientsprites) differ: they send `"latest"`, which the registry reads as the public head (never archived).

```typescript
// Get latest published version
const rendered = await client.render.get('agent', 'code-validator', 'latest');
console.log(rendered.markdown);

// Select the declared-only profile explicitly (registry on factory >= 0.81.0: only what the
// definition declares). Calls that omit it get the registry's stored profile, 'uluops-full'.
const core = await client.render.get('agent', 'code-validator', 'latest', {
  renderProfile: 'core',
});

// Get specific version
const specific = await client.render.get('agent', 'code-validator', '1.5.0');

// Multi-target render (for OpenCode, Codex, Gemini adapters)
const adapted = await client.render.get('agent', 'code-validator', 'latest', {
  target: 'opencode',    // Target harness format
  model: 'gpt-5.3',      // Model override for target envelope
});
```

`selectedModel`, when reported by the API, is the actual model value in the rendered
artifact envelope (including aliases). It is `null` when the artifact has no model
envelope and absent when an older API does not report selection. It does not assert
provider resolution or that the requested override was honored. `target`,
`renderProfile`, `promptHash` and adapter `warnings` retain their existing semantics.

The result also carries the renderer fields registry-api returns.
- `factoryVersion`: the factory version that produced the bytes.
- `renderStack`: `{ factory, nunjucks, yaml }`.
- On ADL renders, `resolvedProfile`, `scaffolding` and `declaredOutputShape`.

**Pin a `core` hash on `(definition version, renderStack)`**, never on `promptHash` alone:
a lockfile change in the factory's `nunjucks`/`yaml` moves bytes under an unchanged factory
version. `scaffolding: false` means the render is declared-only. Under it,
`declaredOutputShape: false` means the agent declares no output contract.

```typescript
// A render does not report its version, so resolve it first and render that exact version.
const { version } = await client.definitions.get('agent', 'code-validator');
const r = await client.render.get('agent', 'code-validator', version, { renderProfile: 'core' });
const pinKey = `${version}|${r.renderStack?.factory}|${r.renderStack?.nunjucks}|${r.renderStack?.yaml}`;
if (r.scaffolding === false && r.declaredOutputShape === false) {
  // free-form agent: supply your own output contract
}
```

<details><summary><b>ADL v1.20 closure fields</b> (<code>validation</code>, <code>closure</code>; absent from a registry-api that predates them)</summary>

- `validation`: the render's own validation, grouped by code, key, severity and demotion
  (`{ mode, schemaVersion, valid, demoted, groups[] }`, each group with at most ten `paths` and a
  full `count`). It never appears in `warnings`. On `/render` a stored agent re-renders under
  `legacy`, so `validation` is the registry's verdict on how it **reads this stored row**, not on
  whether the same YAML would publish today. `validation.valid: true` here is compatible with
  `/validate` returning `valid: false` for that YAML: `legacy` demotes some errors the fresh gate
  keeps (schema conditions the pre-v1.20 baseline did not raise, and failure-mode labels outside the
  taxonomy); rule-layer errors stay errors in both. Check `validation.mode` to tell which grammar you hold.
- `closure` (type `RenderClosure`): `{ mode, demoted, legacyWording }`. `legacyWording` is set (`unknown-keys` or
  `some-errors`) exactly when the render carries the legacy stamp. It says which **regime** a render
  ran in. To ask whether two renders are the same, compare `legacyWording` (the registry compares
  only this field; `mode` and `demoted` are reported, not compared). To ask whether the **bytes** are
  the same, compare `promptHash` under the same `renderStack`: equal `legacyWording` does not mean
  equal bytes, because the stamp's text carries counts.
- `/render` re-renders. Under `legacy`, a stored agent the current schema would reject renders
  stamped, and its `promptHash` differs from the stored `runtimeMd`'s. That is expected, not
  staleness. A definition read (`client.definitions.get…`) returns the stored render's `closure`
  (`null` for rows rendered before the closure fields existed).
- A `/render` that cannot render answers 422 with the same `validation` and `closure` objects in the
  error's `details.validation` and `details.closure`.

All string vocabularies in these objects are open strings, for the reason given under `validate`.

</details>

#### `preview(type, body)`

Preview render without saving.

> **Needs the `publisher` role** on a registry-api that serves the ADL v1.20 closure fields: preview
> resolves the caller's org (personal unless one is named), checks membership and answers 403 to a
> caller without `publisher`.

```typescript
const preview = await client.render.preview('agent', {
  yaml: rawYaml,
});
if (preview.publish && !preview.publish.publishable) {
  console.log(preview.publish.errors, preview.publish.dependencyBlockers);
}
```

Against a registry-api that serves the ADL v1.20 closure fields, preview also returns `publish`: what publishing
this YAML would decide — `publishable`, validation `errors`/`warnings`, `dependencyBlockers`/
`dependencyWarnings` and any `translationError` — plus, for agents, the `validation` and `closure` of
the verdict's publish-time translation. Those two describe **that** render, not the returned
`markdown`/`promptHash`: the preview render itself skips validation (so a draft with incomplete
fields renders) and carries no qualifier. They are absent when translation did not run or failed.

`publish.warnings` are validation diagnostics (an `UNRENDERED_KEY`, for example). They are not what
the real publish returns in `PublishResult.warnings`, which holds non-fatal notices such as an
unresolved `recommends` reference; the dependency side of that is previewed in
`dependencyWarnings`.

Each entry of `dependencyBlockers` / `dependencyWarnings` is a `DependencyFinding`: `code`
(`DEPENDENCY_UNRESOLVED`, `DEPENDENCY_NOT_PUBLISHED`, `DEPENDENCY_MALFORMED`,
`DEPENDENCY_LIMIT_EXCEEDED`), `reason`, `severity`, `dependencyClass` (`requires` blocks,
`recommends` warns), `ref` (`{ type, name, version }`, `null` when the reference could not be
parsed), `paths` (where the YAML names it), `context`, `target` (the referenced version's
`{ version, status }`, when found) and `message`.

### Analytics (`client.analytics`)

Definition effectiveness, health grades, lineage, evolution, and cross-version comparison. Health scores are **provisional** pending a 90-day calibration study.

#### `getEffectiveness(type, name, version?)`

Get effectiveness metrics: pass rate, scores, taxonomy distribution, health score, and composition lift.

Quality numbers are **voter-weighted** (registry-api >= 0.52): one actor, one vote — a single
account cannot dominate them with run volume. `metrics.provenance` reports who stands behind
them (`actorCount`/`voterCount`, a `provisional`/`established` confidence label, and the
`independent` vs `selfReported` split — **`provenance.independent` is the headline figure to
quote**; `selfReported` is the author rating their own definition). For **agents**, quality is
participation-based (snapshot scores across every run the agent appears in) and
`effectiveness.passRate` is `null` by design — a run-level gate result cannot be attributed to
one constituent. `uniqueUsers` is the all-time distinct-actor count; provenance counts are
windowed.

```typescript
const eff = await client.analytics.getEffectiveness('agent', 'code-validator');
console.log(eff.metrics.healthScore); // 67
console.log(eff.metrics.provenance?.independent?.runAvgScore); // 90.1 — the headline
console.log(eff.metrics.provenance?.confidence); // 'provisional' until 3+ qualifying actors
console.log(eff.metrics.effectiveness?.passRate); // null for agents (score-only quality)
console.log(eff.metrics.effectiveness?.resolutionRate); // 0–100, or null when no issue is mature yet
console.log(eff.metrics.effectiveness?.declinedRate); // wontfix share — reported, never scored
console.log(eff.metrics.compositionLift?.statistics?.estimand); // 'equal_weight_per_agent' — what ci95 is for

// Specific version
const v2 = await client.analytics.getEffectiveness('agent', 'code-validator', '2.0.0');
```

#### `getHealth(type, name, version?)`

Get health grade (A-F) and issue profile with failure domain distribution.

```typescript
const health = await client.analytics.getHealth('agent', 'code-validator');
console.log(health.grade); // 'B'
console.log(health.provisional); // true — weights unvalidated
console.log(health.caveats); // ['PROVISIONAL: ...']
```

#### `getEcosystemOverview()`

Get ecosystem-wide overview: definition counts, aggregate health, top performers, needs-attention list.

```typescript
const overview = await client.analytics.getEcosystemOverview();
console.log(overview.definitions.total); // 42
console.log(overview.effectiveness.topPerformers);
```

#### `getLineage(type, name)`

Get the lineage graph: versions and forks as a tree with per-node health scores.

```typescript
const lineage = await client.analytics.getLineage('agent', 'code-validator');
console.log(lineage.totalVersions); // 3
console.log(lineage.totalForks); // 1
```

#### `getEvolution(type, name)`

Get version-over-version metrics timeline with trend detection.

```typescript
const evo = await client.analytics.getEvolution('agent', 'code-validator');
console.log(evo.trend); // 'improving' | 'declining' | 'stable' | 'volatile' | 'insufficient_data'
console.log(evo.trendConfidence); // 'high'
```

`trend` is read off the slope's 95% confidence interval, not the point estimate: `volatile`
means the interval spans both dead-zone edges, so no direction is supported.

#### `getTranslation(type, name)`

Get versions grouped by translator version with aggregate metrics.

```typescript
const translation = await client.analytics.getTranslation('agent', 'code-validator');
for (const group of translation.groups) {
  const rate = group.aggregateMetrics.avgPassRate; // fraction 0–1, rounded to one decimal
  console.log(`${group.translatorVersion}: ${rate === null ? 'n/a' : `${Math.round(rate * 100)}%`}`);
}
```

#### `compare(type, name, versions)`

Compare effectiveness across 2-5 definition versions side-by-side.

```typescript
const cmp = await client.analytics.compare('agent', 'code-validator', ['1.0.0', '1.1.0', '1.2.0']);
for (const v of cmp.versions) {
  const pass = v.passRate === null ? 'n/a' : `${Math.round(v.passRate * 100)}%`; // passRate is 0–1
  console.log(`${v.version}: pass=${pass}, health=${v.healthScore}`);
}
```

#### `getDiffImpact(type, name, fromVersion, toVersion)`

Get structural diff combined with metric deltas between two versions. Deltas are observational, not causal.

```typescript
const impact = await client.analytics.getDiffImpact('agent', 'code-validator', '1.0.0', '1.1.0');
console.log(impact.deltas.passRateDelta); // 0.2 (fraction scale, rounded to one decimal: +20 points)
console.log(impact.caveats); // ['OBSERVATIONAL: ...']
```

#### Quality metric contracts (`qualityContract`)

Comparison and diff-impact accept an optional final `{ qualityContract: 'nullable-v1' }` argument. The SDK checks `/analytics/capabilities` before forwarding the selector and refuses unsupported servers with `UNSUPPORTED_CONTRACT`; it never falls back silently. Returned `qualityContract` must echo selection. Existing calls without options retain their wire behavior.

Nullable pass rates/deltas preserve missing gate evidence. Optional `metricBasis`, `denominator`, and `unit` describe run-weighted gate fractions (0–1), separate from score averages. For agents the gate rate is null; the denominator is zero. Tolerant response types also accept legacy numeric responses. Install this SDK before enabling the API opt-in; leave selection off when rolling back producers.

---

## Environment Variables

These variables are read by `createClientFromEnvironment()` and `loadConfig()` from the `/config` sub-path. The `new RegistryClient()` constructor does **not** read environment variables — pass config explicitly instead.

| Variable | Description | Default |
|----------|-------------|---------|
| `ULUOPS_API_KEY` | API key for authentication | - |
| `ULUOPS_SESSION_TOKEN` | JWT session token | - |
| `ULUOPS_EMAIL` | Email for session-based auth | - |
| `ULUOPS_PASSWORD` | Password for session-based auth | - |
| `ULUOPS_ORG_SLUG` | Org for definition writes (`X-Org-Slug` on those only, not on other POSTs such as star; see below). Empty means unset | - |
| `ULUOPS_REGISTRY_URL` | Registry API base URL (`baseUrl`) | `https://api.uluops.ai/api/v1/registry`; `http://localhost:3001/api/v1` when `NODE_ENV=development` |
| `ULUOPS_AUTH_URL` | Ops API base URL for `login()` / token refresh (`authBaseUrl`); the registry has no auth endpoints of its own | `https://api.uluops.ai/api/v1`; `http://localhost:3100/api/v1` when `NODE_ENV=development` |
| `ULUOPS_DEBUG` | Enable debug logging | `false` |

> The `/registry` segment belongs to the public URL, where the reverse proxy strips it. A registry API reached directly (a local server on port 3001) serves `/api/v1`.

> **`NODE_ENV=development` switches both defaults to localhost.** If your own app runs in development mode against the hosted registry, set `ULUOPS_REGISTRY_URL` and `ULUOPS_AUTH_URL` explicitly.

<a id="orgslug-scopes-definition-writes"></a>
**`orgSlug` scopes definition writes, not reads.** The client sends `X-Org-Slug`
on definition writes only — create, update, delete, publish, deprecate, archive, retranslate,
upgrade, and fork (where it names the org the fork goes into) — to tell the registry which org's
definition a name means. It never sends it on a read, nor on star/unstar, recording an execution,
validate, render preview, the users batch or the sprite themes batch: the registry treats a verified org header as a hard
scope on reads (and stars), so a client configured with an org could otherwise not read — or star —
another org's public definitions by name. Your own org's private definitions still appear in lists
and reads, because the registry checks your membership, not the header.

**A bare name means different rows for reads and writes when another org published it first.** A
read (and a star) of `x` means the org that first published `x`; a write of `x` means your
configured org's `x`. Until those coincide, read your org's copy through the exported
`RegistryHttpClient` with a per-call header (`http.request('GET', path, undefined, { headers:
{ 'X-Org-Slug': 'my-org' } })`). Qualified `@org/name` arguments to the `RegistryClient` methods
arrive with qualified addressing; passing one today raises a `ClientRefusedError`
that says so. The [sprite theme reads](#sprites-clientsprites) are the exception that
takes an org today, as a separate `org` option rather than in the name.

Create a `.env` file in your project:

```env
ULUOPS_API_KEY=ulr_your-api-key-here
```

## Constants

The `/config` sub-path exports constants for pre-flight checks, debugging, and defensive programming. For browser environments, use the `/config/constants` sub-path which has no Node.js dependencies:

```typescript
import {
  MAX_YAML_SIZE,
  MAX_THEME_BATCH,
  SDK_VERSION,
  USER_AGENT,
  HTTP_STATUS,
  ERROR_CODES,
  RETRYABLE_STATUS_CODES,
  ENV_VARS,
  CONFIG_PATHS,
  DEFAULT_BASE_URL,
  DEFAULT_TIMEOUT,
  DEFAULT_RETRY_COUNT,
  API_KEY_PREFIX,
} from '@uluops/registry-sdk/config';
import type { RegistryApiError } from '@uluops/registry-sdk/errors';

// Stand-ins for your own values: the YAML you are about to upload, and a caught API error.
declare const yamlBuffer: Uint8Array;
declare const error: RegistryApiError;

// Validate payload size before uploading
if (yamlBuffer.byteLength > MAX_YAML_SIZE) {
  throw new Error(`YAML exceeds ${MAX_YAML_SIZE} bytes`);
}

// Log the SDK version for debugging
console.log('SDK version:', SDK_VERSION);

// Check error codes programmatically
if (error.code === ERROR_CODES.NOT_FOUND) { /* ... */ }
```

The sub-path also exports Node.js-only helpers for credential discovery:

```typescript
import {
  createClientFromEnvironment,
  loadCredentials,
  loadConfig,
  loadStoredCredentials,
  loadEnvFiles,
  getGlobalConfigDir,
  getCredentialsPath,
  isApiKey,
  validateCredentials,
} from '@uluops/registry-sdk/config';
```

## Error Handling

The SDK provides a typed error hierarchy so you can catch and recover from specific failure modes.

### Error Classes

| Error | Status | When It Happens |
|-------|--------|-----------------|
| `ValidationError` | 400 | The API rejected the request: invalid params, missing fields |
| `ClientRefusedError` | 400 (not sent) | **Test `isClientRefusedError` before `ValidationError`**: it is a `ValidationError` subclass (code `CLIENT_REFUSED`, no `requestId`) for input this SDK refused before sending anything. Triggers are listed [below the table](#client-side-refusals). Since 0.66.0 |
| `UnauthorizedError` | 401 | No credentials, expired token, invalid API key |
| `ForbiddenError` | 403 | Valid credentials but insufficient permissions or subscription tier |
| `NotFoundError` | 404 | Definition, model, or user doesn't exist |
| `ConflictError` | 409 | Name collision, publishing already-published definition |
| `PayloadTooLargeError` | 413 | The server rejected the request body as too large. YAML over 150KB never gets this far: the SDK refuses it first with `ClientRefusedError` |
| `UnprocessableError` | 422 | Valid YAML syntax but invalid semantics (missing refs, cycles) |
| `RateLimitError` | 429 | Too many requests (100 executions/min per definition) |
| `ServiceUnavailableError` | 502, 503, 504 | Server temporarily down or overloaded; keeps the server's `details` |
| `NetworkError` | - | DNS failure, connection refused, network unreachable (auto-retried) |
| `TimeoutError` | - | Request exceeded timeout (default: 30s) |
| `ResponseValidationError` | 0 | API response did not match the SDK's expected Zod schema (contract drift). The message names the first drifted path; every issue is on `.zodError`. Non-retryable. |
| `UnsupportedDefinitionSearchContractError` | 0 | `list()` with `name` or `match`, and `/capabilities` does not advertise `definitionSearch: name-v1`; the list request is not sent |
| `UnsupportedDiffContractError` | 0 | `versions.diff()` with a `diffContract` that `/capabilities` does not advertise, or a response that does not carry it; no legacy fallback |
| `UnsupportedQualityContractError` | 0 | An analytics call with `qualityContract: 'nullable-v1'` that `/analytics/capabilities` does not advertise, or a response that does not echo it |

<a id="client-side-refusals"></a>**Client-side refusals.** `ClientRefusedError` covers:
- any argument check this SDK makes: type, name, version, reference, UUID, YAML size (150KB), limit/offset, `include`, `match`, `diffContract`, `compare()` outside 2-5 versions, over 100 user ids;
- a path segment of `.` or `..`;
- a malformed base URL, timeout or API key at construction;
- `RegistryClient.forDelegation` refusals (missing or malformed `baseUrl`, `serviceCredential`, `accessToken`, `forwardedFor` or `orgSlug`, or an unknown option), and the constructor given `serviceCredential` / `accessToken`;
- `login()` on an API-key or delegation client.

The SDK pins an exact `@uluops/sdk-core` version (see `package.json`). HTTP 400, 404, 409 and 422 errors retain the
server's structured `code` and `details`, including upgrade refusal metadata.
`isInvalidTransitionError(error)` exposes `details.allowedTransitions`; `isDeleteBlockedError(error)` exposes blocker presence and a recovery action without revealing hidden references. A response-schema failure after a write may mean the write committed: read the current state before retrying.

All API errors extend `RegistryApiError` and include:
- `statusCode` — the HTTP status the server returned; `0` for network, timeout, response-validation and unsupported-contract errors; `400` for `ClientRefusedError` even though nothing was sent (check `isClientRefusedError` before attributing a 400 to the server)
- `code` — Machine-readable error code (e.g., `'NOT_FOUND'`, `'RATE_LIMIT_EXCEEDED'`). The server's code is passed through; where a response carries none, the SDK uses its own `ERROR_CODES` value (`'RATE_LIMITED'` for a 429)
- `message` — Human-readable description
- `details` — Optional structured metadata
- `requestId` — Server request ID for support/debugging

### Basic Error Handling

```typescript
import {
  RegistryApiError,
  NotFoundError,
  ValidationError,
  isRegistryApiError,
} from '@uluops/registry-sdk/errors';

try {
  const def = await client.definitions.get('agent', 'my-agent', '1.0.0');
} catch (error) {
  if (error instanceof NotFoundError) {
    console.log('Definition not found');
  } else if (error instanceof ValidationError) {
    console.log('Bad request:', error.details);
  } else if (isRegistryApiError(error)) {
    console.log(`API error [${error.code}]: ${error.message}`);
  } else {
    throw error; // Unexpected non-API error
  }
}
```

### Lifecycle Recovery

Import the typed guards when a definition cannot move to the requested status or be deleted:

```typescript
import { RegistryClient } from '@uluops/registry-sdk';
import { isInvalidTransitionError, isDeleteBlockedError } from '@uluops/registry-sdk/errors';

async function recoverLifecycle(client: RegistryClient): Promise<void> {
  try {
    await client.definitions.archive('agent', 'my-agent', '1.0.0');
  } catch (error) {
    if (!isInvalidTransitionError(error)) throw error;
    console.log('Allowed next statuses:', error.details.allowedTransitions);
  }

  try {
    await client.definitions.delete('agent', 'my-agent', '1.0.0');
  } catch (error) {
    if (!isDeleteBlockedError(error)) throw error;
    console.log(error.details.recoveryAction);
    console.log(error.details.blockingResources.present); // true; no hidden identities or counts
  }
}
```

### Automatic Retries

The SDK automatically retries GET requests on transient errors (502, 503, 504, 429, and `NetworkError`: DNS failures, connection resets, ECONNREFUSED) with exponential backoff and jitter. Idempotent mutations (publish, deprecate, archive, record execution, star/unstar) are also retried automatically, and so is `sprites.themes`, a POST that only reads. Non-idempotent mutations (create, update, delete) are **not** retried by default to prevent duplicate side effects.

```typescript
const client = new RegistryClient({
  apiKey: process.env.ULUOPS_API_KEY,
  retries: 3,        // Total attempts, first try included (default: 3; 1 = no retry)
  timeout: 30000,    // Request timeout in ms (default: 30000)
});
```

**A server can opt a failure out of retry.** When the error's `details.retryable === false`, `isRetryable()` returns `false` and the SDK does not retry, whatever the status code. Your own retry logic gets the same answer from `error.isRetryable()`. `ServiceUnavailableError` (502/503/504) keeps the server's `details`, so such a refusal (e.g. `{ retryable: false, reason: 'busy' }`) reaches your code.

### Recovery Patterns

#### Handling Authentication Failures

```typescript
import { RegistryClient } from '@uluops/registry-sdk';
import { UnauthorizedError, ForbiddenError } from '@uluops/registry-sdk/errors';

// Stand-ins: your client and definition YAML, and however your app obtains a fresh session token.
declare const client: RegistryClient;
declare const yaml: string;
declare function refreshMyToken(): Promise<string>;

try {
  await client.definitions.create('agent', 'my-agent', { yaml });
} catch (error) {
  if (error instanceof UnauthorizedError) {
    // Token expired or invalid — re-authenticate
    const newToken = await refreshMyToken();
    const retryClient = new RegistryClient({ sessionToken: newToken });
    await retryClient.definitions.create('agent', 'my-agent', { yaml });
  } else if (error instanceof ForbiddenError) {
    // Valid auth but wrong role/tier. Branch on error.code / error.details,
    // not on the message:
    if (error.code === 'TIER_REQUIRED') {
      const details = error.details as { required?: string; upgradeUrl?: string } | undefined;
      console.error(`Requires ${details?.required ?? 'a higher'} tier`, details?.upgradeUrl ?? '');
    } else {
      const details = error.details as { required_role?: string } | undefined;
      console.error(`Requires role: ${details?.required_role ?? 'elevated permissions'}`);
    }
  }
}
```

#### Rate Limit Backoff

The SDK auto-retries on 429 with exponential backoff, but if all retries are exhausted:

```typescript
import { RateLimitError } from '@uluops/registry-sdk/errors';

try {
  await client.executions.record('agent', 'my-agent', '1.0.0', { source: 'cli' });
} catch (error) {
  if (error instanceof RateLimitError) {
    const waitMs = (error.retryAfter ?? 60) * 1000;
    console.log(`Rate limited. Waiting ${waitMs / 1000}s...`);
    await new Promise((r) => setTimeout(r, waitMs));
    await client.executions.record('agent', 'my-agent', '1.0.0', { source: 'cli' });
  }
}
```

#### Handling YAML Validation Errors

Check the SDK's own refusal first: oversize YAML (over 150KB) is refused before sending, as
`ClientRefusedError`, which is also a `ValidationError`.

```typescript
import { isClientRefusedError, ValidationError, UnprocessableError } from '@uluops/registry-sdk/errors';

try {
  await client.definitions.create('agent', 'my-agent', { yaml: rawYaml });
} catch (error) {
  if (isClientRefusedError(error)) {
    // Refused locally, nothing sent: YAML over 150KB, bad name or version, …
    console.error('Refused before sending:', error.message, error.details);
  } else if (error instanceof ValidationError) {
    // Malformed request (e.g., missing required fields in body)
    console.error('Request validation failed:', error.details);
  } else if (error instanceof UnprocessableError) {
    // YAML parses but is semantically invalid (bad refs, missing interface, cycles)
    console.error('YAML semantic errors:', error.details);
  }
}
```

#### Conflict Resolution

Conflicts arise from name collisions or state transitions:

```typescript
import { ConflictError } from '@uluops/registry-sdk/errors';

try {
  await client.definitions.create('agent', 'my-agent', { yaml });
} catch (error) {
  if (error instanceof ConflictError) {
    // Name already taken — try updating instead, or choose a different name
    console.log('Definition already exists, updating...');
    await client.definitions.update('agent', 'my-agent', '1.0.0', { yaml });
  }
}
```

#### Network Resilience

The SDK already retries transient failures ([Automatic Retries](#automatic-retries)). Retry `NetworkError`, `TimeoutError` and `ServiceUnavailableError` yourself only beyond that budget, or for a non-idempotent call you know is safe to repeat.

#### Logging All Errors with Request ID

For production debugging, log the `requestId` so support can trace the request server-side:

```typescript
import { isRegistryApiError, isClientRefusedError } from '@uluops/registry-sdk/errors';

try {
  await client.definitions.publish('agent', 'my-agent', '1.0.0');
} catch (error) {
  if (isRegistryApiError(error)) {
    console.error(JSON.stringify({
      level: 'error',
      code: error.code,
      // A ClientRefusedError carries 400 but was never sent: don't count it as a server 400.
      status: isClientRefusedError(error) ? 'not-sent' : error.statusCode,
      message: error.message,
      requestId: error.requestId,
      details: error.details,
    }));
  }
}
```

## Advanced Usage

### Server-Side Normalization

UDL definition languages (CDL, WDL, PDL) use an ergonomic authoring format that differs from the runtime structure executors expect. Pass `normalize: true` to get the runtime-ready shape computed server-side:

```typescript
const def = await client.definitions.get('command', 'code-validate', '1.0.0', {
  normalize: true,
});

// def.normalized contains the runtime-ready definition object
// def.normalizationError is set if normalization failed (def.normalized will be null)
```

The `normalized` field is Zod-validated as part of the standard response schema. Normalization defaults to `false` — existing consumers are unaffected.

> **Migration from v0.25.0:** The `@uluops/registry-sdk/normalization` subpath has been removed. Normalization now lives server-side in the API (powered by `@uluops/definition-factory`). For offline normalization, import directly from `@uluops/definition-factory`.
>
> **See also:** [ADR-003](https://github.com/Uluops/-uluops-registry-sdk/blob/main/docs/adr/ADR-003-definition-normalization.md) for design rationale and migration history.

### Auth Strategies

The SDK exports `ApiKeyAuth`, `JwtSessionAuth`, and `createAuthStrategy` for advanced composition. Most users should use `RegistryClient` directly — these are for cases where you need to manage auth independently of the client (e.g., sharing a token across multiple SDK instances or implementing custom refresh logic).

```typescript
import { ApiKeyAuth, JwtSessionAuth, createAuthStrategy } from '@uluops/registry-sdk';

// Auto-detect from config
const auth = createAuthStrategy({ apiKey: process.env.ULUOPS_API_KEY });

// Or construct directly
const apiAuth = new ApiKeyAuth(process.env.ULUOPS_API_KEY!);
```

### Delegation Root (remote MCP host)

For the remote MCP host only: it calls the registry for one user with its `ulsvc_` service credential and that
user's `uloa_` access token. Build one client per call.

```typescript
import { RegistryClient } from '@uluops/registry-sdk';

const client = RegistryClient.forDelegation({
  baseUrl: 'http://127.0.0.1:3001/api/v1',                  // required; also used as the auth base URL
  serviceCredential: process.env.MCP_SERVICE_CREDENTIAL!,   // Authorization: Bearer ulsvc_…
  accessToken: userAccessToken,                             // X-Ulu-Access-Token (uloa_…)
  forwardedFor: '203.0.113.9',                              // optional: X-Forwarded-For
  orgSlug: 'acme',                                          // optional: X-Org-Slug on definition writes only
});
client.getAuthType(); // 'service_credential'
```

- **A 401 may be the user's token, not your credential.** The `auth_failure` security event carries
  `accessTokenSent: true` on a delegation client.
- **`orgSlug`** follows the rule for every client: definition writes only, never reads, so public definitions stay
  visible. Omitted, a write goes unqualified and the registry resolves the org. A present but empty or non-string
  value (`''`, `null`) throws rather than meaning "no org".
- **Credential format.** Both values are the prefix followed by at least 16 base64url characters; anything else
  throws `ClientRefusedError`, which names the field and never echoes the value. `baseUrl` is not required to be
  loopback; that is the host's deployment rule.
- **Accepted options:** `baseUrl`, `serviceCredential`, `accessToken`, `forwardedFor`, `orgSlug`, `timeout`,
  `retries`, `debug`, `onSecurityEvent` (see `RegistryDelegationOptions`). Anything else throws, as does a
  caller-supplied `X-Ulu-Access-Token` header.
- **Fixed credentials.** The public constructor refuses `serviceCredential` and `accessToken`, and `login()` refuses
  on a delegation client. Construction does no I/O.

### Using the Low-Level HTTP Client

Access the HTTP client from an existing `RegistryClient` via `getHttpClient()`, or construct one directly:

```typescript
import { RegistryClient, RegistryHttpClient } from '@uluops/registry-sdk';

// Replace with the response shape of the endpoint you call.
type MyType = { id: string };

// From an existing client (preserves auth config)
declare const client: RegistryClient;
const shared = client.getHttpClient();
const fromClient = await shared.get<MyType>('/custom/endpoint');

// Or construct directly
const http = new RegistryHttpClient({
  apiKey: process.env.ULUOPS_API_KEY,
});

// Make raw requests
const data = await http.get<MyType>('/custom/endpoint', { param: 'value' });
const result = await http.post<MyType>('/custom/endpoint', { body: 'data' });
```

### Node.js Environment Discovery

`createClientFromEnvironment()` (see [Quick Start](#nodejs-recommended)) reads environment variables, `.env` files and
`~/.uluops/credentials.json`. Every `RegistryClientConfig` field you pass reaches the client: credentials, URLs,
`timeout`, `retries` and `debug` are resolved (your value first, then the environment); `orgSlug` falls back to
`ULUOPS_ORG_SLUG` (an empty value counts as unset); everything else (callbacks, `forwardedFor`) is passed through
unchanged. With no credentials found, it logs a warning naming where to create a key.

You can also load config manually:

```typescript
import { loadCredentials, loadConfig } from '@uluops/registry-sdk/config';

// Load from environment and config files
const credentials = loadCredentials();
console.log(credentials.apiKey);

// Load full config
const config = loadConfig();
console.log(config.apiKey);
```

> **Note:** The `/config` sub-path uses Node.js built-ins (`node:fs`, `node:path`, `node:os`) and cannot be imported in browser environments.

### Browser Usage

The main entry point (`@uluops/registry-sdk`) uses `fetch` and no Node.js built-ins. Construct the client with a short-lived session token from your backend, as in the [Quick Start](#browser--explicit-config).

**Type-only imports** are also browser-safe:

```typescript
import type { Model, ModelAlias, Provider } from '@uluops/registry-sdk/types';
```

**Do not import** `@uluops/registry-sdk/config` in browser code — it uses `node:fs` for reading credential files and `.env` loading.

> **CORS:** the Registry API does not serve CORS headers by default. Browser requests to the API will fail with opaque CORS errors unless you proxy them through your own backend. Recommended patterns:
>
> - **Next.js API routes** — `app/api/registry/route.ts` proxies to the Registry API server-side
> - **Express/Fastify middleware** — forward `/api/registry/*` to the upstream API
> - **Reverse proxy** (nginx/Caddy) — add `Access-Control-Allow-Origin` at the edge
>
> Do not configure the API to return `Access-Control-Allow-Origin: *` with authenticated requests — this exposes API keys to any origin. Use an allowlist or proxy instead.

## License

MIT License - see [LICENSE](./LICENSE) for details.
