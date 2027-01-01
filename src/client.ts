/**
 * Main Registry Client for the Registry SDK
 *
 * Provides a high-level interface to the UluOps Registry API for managing
 * AI workflow definitions (agents, commands, workflows, pipelines).
 *
 * @example
 * ```typescript
 * // Node.js — auto-discover credentials from env / .env / ~/.uluops/credentials.json
 * import { createClientFromEnvironment } from '@uluops/registry-sdk/config';
 * const client = createClientFromEnvironment();
 *
 * // List definitions
 * const result = await client.definitions.list({ type: 'agent' });
 *
 * // Get a specific definition
 * const def = await client.definitions.get('agent', 'my-agent', '1.0.0');
 *
 * // Create a new definition
 * const newDef = await client.definitions.create('agent', 'my-agent', {
 *   yaml: '...',
 *   visibility: 'private',
 * });
 * ```
 */

import { RegistryHttpClient } from './http/http-client.js';
import type { SecurityEventHandler, ConcreteAuthType } from '@uluops/sdk-core/http';
import { ClientRefusedError } from '@uluops/sdk-core/errors';
import { validateShortString } from './config/validators.js';
import { JwtSessionAuth } from './http/auth-strategy.js';
import * as definitionsOps from './operations/definitions.js';
import * as versionsOps from './operations/versions.js';
import * as validationOps from './operations/validation.js';
import * as dependenciesOps from './operations/dependencies.js';
import * as forksOps from './operations/forks.js';
import * as executionsOps from './operations/executions.js';
import * as translationOps from './operations/translation.js';
import * as modelsOps from './operations/models.js';
import * as usersOps from './operations/users.js';
import * as renderOps from './operations/render.js';
import * as analyticsOps from './operations/analytics.js';
import * as starsOps from './operations/stars.js';
import * as spritesOps from './operations/sprites.js';
import type { PaneThemeFile, PaneThemeItem, PaneThemeOptions, PaneThemeResult } from './types/sprites.js';
import * as languagesOps from './operations/languages.js';

import type {
  Definition,
  ListDefinitionsQuery,
  GetDefinitionOptions,
  CreateDefinitionBody,
  UpdateDefinitionBody,
  DeprecateDefinitionBody,
  PublishResult,
} from './types/definitions.js';
import type { VersionDiff, VersionDiffSummary, VersionFieldDiff, VersionUnifiedDiff, VersionCombinedDiff, VersionDiffOptions, VersionDiffResult } from './types/versions.js';
import type { VersionsListResponse } from './operations/versions.js';
import type {
  DependencyGraphResponse,
  DependentsResponse,
  GetDependenciesOptions,
} from './types/dependencies.js';
import type {
  ForkDefinitionBody,
  ForkResponse,
  ForkableCheck,
  ForkLineage,
  CheckForkableOptions,
} from './types/forks.js';
import type {
  Model,
  ListModelsQuery,
  AliasResolution,
} from './types/models.js';
import type { PublicUser, BatchUserResponse, BatchUserEnvelope, BatchUserOptions } from './types/users.js';
import type { LanguageWithSchema } from './types/languages.js';
import type { LanguagesListResponse } from './operations/languages.js';
import type {
  DefinitionEffectiveness,
  DefinitionHealth,
  EcosystemOverview,
  LineageResult,
  EvolutionResult,
  TranslationAnalyticsResult,
  CompareResult,
  QualityOptions,
  DiffImpactResult,
} from './types/analytics.js';
import type {
  ValidationResult,
  RenderResult,
  RenderPreviewBody,
  RecordExecutionBody,
  RecordExecutionResult,
  ExecutionStats,
  StarResult,
  TranslatorVersion,
  RetranslateOptions,
  UpgradeDefinitionBody,
  UpgradeResult,
  LoginResult,
} from './types/responses.js';
import type { DefinitionType } from './types/enums.js';
import type { DefinitionListResponse } from './operations/definitions.js';
import type { RetranslateResult } from './operations/translation.js';
import type { GetLineageOptions } from './operations/analytics.js';
import type { ForkListResponse } from './operations/forks.js';
import type {
  ModelsListResponse,
  ProvidersListResponse,
  AliasesListResponse,
} from './operations/models.js';

/**
 * Client configuration options
 */
export interface RegistryClientConfig {
  /** API key for authentication (preferred) */
  apiKey?: string;
  /** Email for session-based auth */
  email?: string;
  /** Password for session-based auth */
  password?: string;
  /** Session token from ops-uluops-api */
  sessionToken?: string;
  /**
   * Org slug — sent as `X-Org-Slug` on DEFINITION WRITES only (create, update,
   * delete, publish, deprecate, archive, retranslate, upgrade, fork target),
   * where it qualifies which org's row a name means. Reads, stars and other
   * actions never carry it (the registry would scope them to this org; spec
   * I-3). Until 0.57.0 it was sent on every request.
   */
  orgSlug?: string;
  /** Base URL for the registry API */
  baseUrl?: string;
  /** Base URL for the ops API (login/refresh) — defaults to https://api.uluops.ai/api/v1, or localhost:3100 in development */
  authBaseUrl?: string;
  /** Request timeout in milliseconds (default: 30000) */
  timeout?: number;
  /** Total attempts per request for transient errors, first try included (default: 3; 1 = no retry) */
  retries?: number;
  /** Enable debug logging */
  debug?: boolean;
  /** Callback when token is refreshed */
  onTokenRefresh?: (token: string) => void;
  /** Called when rate limit remaining drops below threshold (default: 10%) */
  onRateLimitApproaching?: (info: import('@uluops/sdk-core').RateLimitInfo) => void;
  /** Ratio of remaining/limit that triggers the callback (default: 0.1) */
  rateLimitThreshold?: number;
  /** Called before each retry attempt with attempt info and backoff delay */
  onRetry?: (info: { attempt: number; maxAttempts: number; error: Error; delayMs: number }) => void;
  /**
   * Called when a security-relevant event occurs — a rejected credential, a
   * blocked upstream redirect, a failed token refresh, or a credential swap.
   * Structured, routable telemetry (see `SecurityEvent`). Forwarded to sdk-core.
   */
  onSecurityEvent?: SecurityEventHandler;
  /**
   * The end user's IPv4 address, sent as `X-Forwarded-For` on every request
   * (login included). For a server acting for a user (mcp-uluops-ai spec §6.2).
   * Dotted quad only: anything else throws `ClientRefusedError` at construction.
   * A per-request `X-Forwarded-For` header is always refused (sdk-core 0.24.0).
   */
  forwardedFor?: string;
}

/**
 * Options for {@link RegistryClient.forDelegation}: the remote MCP host calling the registry for
 * one user.
 */
export interface RegistryDelegationOptions {
  /**
   * Required: the registry API base URL (the host's deployment calls it over loopback; the SDK does not
   * enforce that). Also used as the auth base URL, so no production URL is configured.
   */
  baseUrl: string;
  /** The host's `ulsvc_` service credential, sent as `Authorization: Bearer`. */
  serviceCredential: string;
  /** The user's `uloa_` access token, sent as `X-Ulu-Access-Token`. */
  accessToken: string;
  /** The user's IPv4 address (dotted quad only), sent as `X-Forwarded-For`. */
  forwardedFor?: string;
  /**
   * The per-call org, sent as `X-Org-Slug` on definition writes only, as on any client: a fixed
   * org header on reads would hide public definitions. Omit it for no org; `''` or `null` throws.
   */
  orgSlug?: string;
  /** Request timeout in ms. */
  timeout?: number;
  /** Total attempts per request, first try included (1 = no retry). */
  retries?: number;
  /** Enable debug logging. */
  debug?: boolean;
  /** Security telemetry; a 401 here carries `accessTokenSent: true`. */
  onSecurityEvent?: SecurityEventHandler;
}

const DELEGATION_OPTION_KEYS: ReadonlySet<string> = new Set([
  'baseUrl', 'serviceCredential', 'accessToken', 'forwardedFor', 'orgSlug', 'timeout', 'retries', 'debug', 'onSecurityEvent',
]);

/**
 * The delegation pair for the {@link RegistryClient} being constructed by `forDelegation`, set only
 * for the synchronous span of that one `new`. The public constructor refuses the pair otherwise.
 */
let pendingDelegation: { serviceCredential: string; accessToken: string } | null = null;

/**
 * Main client for the UluOps Registry API
 */
export class RegistryClient {
  private readonly http: RegistryHttpClient;
  private readonly configTimeout?: number;
  private readonly configOnTokenRefresh?: (token: string) => void;
  private readonly configOnSecurityEvent?: SecurityEventHandler;
  private readonly configForwardedFor?: string;

  /**
   * Definition operations (CRUD, publish, deprecate)
   */
  readonly definitions: {
    /**
     * List definitions with optional filters and pagination.
     *
     * `tier` filters on authorship provenance (`user`/`org`/`pro`), not on subscription.
     * `name`/`match` need the server's `name-v1` search contract.
     *
     * @example
     * ```ts
     * const { definitions, total } = await client.definitions.list({ type: 'agent', status: 'published', limit: 20 });
     * const exact = await client.definitions.list({ name: 'code-validator' });
     * const prefix = await client.definitions.list({ name: 'code-', match: 'prefix' });
     * ```
     */
    list: (query?: ListDefinitionsQuery) => Promise<DefinitionListResponse>;
    /** Get a single definition by type and name. Omit version for latest published. */
    get: (type: DefinitionType, name: string, version?: string, options?: GetDefinitionOptions) => Promise<Definition>;
    /** Create a new draft definition from YAML. */
    create: (type: DefinitionType, name: string, body: CreateDefinitionBody) => Promise<Definition>;
    /** Update a draft definition. */
    update: (type: DefinitionType, name: string, version: string, body: UpdateDefinitionBody) => Promise<Definition>;
    /** Delete a draft definition. */
    delete: (type: DefinitionType, name: string, version: string) => Promise<void>;
    /**
     * Publish a draft, making it discoverable.
     *
     * Returns `{ definition, warnings }`; `warnings` are non-fatal notices (see
     * `PublishWarning`). A translation failure refuses the publish with 422 — it is
     * not a warning (registry-api 0.51.1+).
     */
    publish: (type: DefinitionType, name: string, version: string) => Promise<PublishResult>;
    /** Deprecate a published definition with reason and optional replacement. */
    deprecate: (type: DefinitionType, name: string, version: string, body: DeprecateDefinitionBody) => Promise<Definition>;
    /** Archive a deprecated definition. Terminal state — removes from discovery. */
    archive: (type: DefinitionType, name: string, version: string) => Promise<Definition>;
  };

  /**
   * Version operations (list, diff)
   */
  readonly versions: {
    /** List all versions of a definition with optional pagination. */
    list: (type: DefinitionType, name: string, options?: { limit?: number; offset?: number }) => Promise<VersionsListResponse>;
    /**
     * Compare two versions. Returns summary by default; pass full=true for raw YAML or format for fields/unified.
     *
     * @example
     * ```ts
     * const summary = await client.versions.diff('agent', 'code-validator', '1.0.0', '2.0.0');
     * const { suggestedBump } = await client.versions.diff('agent', 'code-validator', '1.0.0', '2.0.0', { format: 'fields' });
     * const patch = await client.versions.diff('agent', 'code-validator', '1.0.0', '2.0.0', { diffContract: 'combined-v1', format: 'unified' });
     * ```
     */
    diff: {
      (type: DefinitionType, name: string, from: string, to: string, options: { diffContract: 'combined-v1'; format: 'unified'; full: true }): Promise<Extract<VersionCombinedDiff, { full: true }>>;
      (type: DefinitionType, name: string, from: string, to: string, options: { diffContract: 'combined-v1'; format: 'unified'; full?: false }): Promise<Extract<VersionCombinedDiff, { full: false }>>;
      (type: DefinitionType, name: string, from: string, to: string, options: { full: true; format?: VersionDiffOptions['format']; diffContract?: never }): Promise<VersionDiff>;
      (type: DefinitionType, name: string, from: string, to: string, options: { format: 'fields'; full?: false; diffContract?: never }): Promise<VersionFieldDiff>;
      (type: DefinitionType, name: string, from: string, to: string, options: { format: 'unified'; full?: false; diffContract?: never }): Promise<VersionUnifiedDiff>;
      (type: DefinitionType, name: string, from: string, to: string, options?: { format?: 'sections'; full?: false; diffContract?: never }): Promise<VersionDiffSummary>;
      (type: DefinitionType, name: string, from: string, to: string, options?: VersionDiffOptions): Promise<VersionDiffResult>;
    };
  };

  /**
   * Validation operations
   */
  readonly validation: {
    /** Validate YAML content without storing. Returns errors/warnings if any. */
    validate: (type: DefinitionType, yaml: string) => Promise<ValidationResult>;
  };

  /**
   * Dependency operations
   */
  readonly dependencies: {
    /** Get the dependency graph for a definition version. */
    get: (type: DefinitionType, name: string, version: string, options?: GetDependenciesOptions) => Promise<DependencyGraphResponse>;
    /** Get definitions that depend on this definition version. */
    getDependents: (type: DefinitionType, name: string, version: string) => Promise<DependentsResponse>;
  };

  /**
   * Fork operations
   */
  readonly forks: {
    /** Fork a definition to create a new one under your ownership. */
    create: (type: DefinitionType, name: string, version: string, body: ForkDefinitionBody) => Promise<ForkResponse>;
    /** Check if a definition can be forked. */
    isForkable: (type: DefinitionType, name: string, version: string, options?: CheckForkableOptions) => Promise<ForkableCheck>;
    /** Get the fork ancestry chain of a definition. */
    getAncestry: (type: DefinitionType, name: string, version: string) => Promise<ForkLineage>;
    /** List all forks derived from a definition. */
    list: (type: DefinitionType, name: string, version: string) => Promise<ForkListResponse>;
  };

  /**
   * Execution statistics operations
   */
  readonly executions: {
    /** Record an execution of a definition. Idempotent if runId already recorded. */
    record: (type: DefinitionType, name: string, version: string, body: RecordExecutionBody) => Promise<RecordExecutionResult>;
    /** Get execution statistics for a definition. @param window - Time window in minutes (1-43200, default 60). */
    getStats: (type: DefinitionType, name: string, version: string, window?: number) => Promise<ExecutionStats>;
  };

  /**
   * Star operations (per-user per-definition, idempotent)
   */
  readonly stars: {
    /** Check if the authenticated user has starred a definition. */
    getStatus: (type: DefinitionType, name: string, version?: string) => Promise<StarResult>;
    /** Star a definition. Idempotent — no-op if already starred. */
    star: (type: DefinitionType, name: string, version?: string) => Promise<StarResult>;
    /** Unstar a definition. Idempotent — no-op if not starred. */
    unstar: (type: DefinitionType, name: string, version?: string) => Promise<StarResult>;
  };

  /**
   * Pane theme reads: a published agent icon as an agent-pane theme file. Reads only; neither
   * sends `X-Org-Slug`.
   */
  readonly sprites: {
    /**
     * One agent's theme file. `org` reads that org's agent (`@org/name`); without it the bare
     * name means the org that first published it.
     */
    theme: (name: string, options?: PaneThemeOptions) => Promise<PaneThemeFile>;
    /** Up to 100 agents' theme files in one request; one result per item, in order. */
    themes: (items: readonly PaneThemeItem[]) => Promise<PaneThemeResult[]>;
  };

  /**
   * Translation operations
   */
  readonly translation: {
    /** Get the current translator version. */
    getVersion: () => Promise<TranslatorVersion>;
    /**
     * Retranslate a definition using the latest translator.
     * Returns a narrow retranslation summary (NOT a full Definition) — the API
     * response only includes type/name/version/translator metadata + changes.
     */
    retranslate: (type: DefinitionType, name: string, version: string, options?: RetranslateOptions) => Promise<RetranslateResult>;
    /** Upgrade a legacy definition to the dual-storage format. */
    upgradeDefinition: (type: DefinitionType, name: string, body: UpgradeDefinitionBody) => Promise<UpgradeResult>;
  };

  /**
   * Model catalog operations
   */
  readonly models: {
    /** List models with optional filters (provider, capability). */
    list: (query?: ListModelsQuery) => Promise<ModelsListResponse>;
    /** Get a specific model by provider and model ID. */
    get: (provider: string, modelId: string) => Promise<Model>;
    /** List all model providers. */
    listProviders: (options?: { limit?: number; offset?: number }) => Promise<ProvidersListResponse>;
    /** List all model aliases. */
    listAliases: () => Promise<AliasesListResponse>;
    /** Resolve a model alias (e.g., 'sonnet') to its target provider and model. */
    resolveAlias: (alias: string) => Promise<AliasResolution>;
  };

  /**
   * User operations (read-only)
   */
  readonly users: {
    /** Get public user information by UUID. */
    get: (id: string) => Promise<PublicUser>;
    /** Batch lookup public user information (max 100 IDs). */
    batch: {
      (ids: string[], options: { format: 'envelope' }): Promise<BatchUserEnvelope>;
      (ids: string[], options?: { format?: 'map' }): Promise<BatchUserResponse>;
      (ids: string[], options: BatchUserOptions): Promise<BatchUserResponse | BatchUserEnvelope>;
    };
  };

  /**
   * Render operations
   */
  readonly render: {
    /** Get the rendered markdown for a stored definition version. */
    get: (type: DefinitionType, name: string, version: string, options?: renderOps.RenderGetOptions) => Promise<RenderResult>;
    /** Preview render YAML without storing. */
    preview: (type: DefinitionType, body: RenderPreviewBody) => Promise<RenderResult>;
  };

  /**
   * Analytics operations (effectiveness, health, lineage, evolution)
   *
   * Health scores are provisional pending 90-day calibration study.
   */
  readonly analytics: {
    /** Get effectiveness metrics (pass rate, scores, taxonomy breakdown). */
    getEffectiveness: (type: DefinitionType, name: string, version?: string) => Promise<DefinitionEffectiveness>;
    /** Get health grade (A-F) and issue profile. Provisional pending calibration. */
    getHealth: (type: DefinitionType, name: string, version?: string) => Promise<DefinitionHealth>;
    /** Get ecosystem-wide overview: counts, aggregate health, top performers. */
    getEcosystemOverview: () => Promise<EcosystemOverview>;
    /** Get lineage graph: versions and forks as a tree. */
    getLineage: (type: DefinitionType, name: string, options?: GetLineageOptions) => Promise<LineageResult>;
    /** Get version-over-version metrics with trend detection. */
    getEvolution: (type: DefinitionType, name: string) => Promise<EvolutionResult>;
    /** Get versions grouped by translator version with aggregate metrics. */
    getTranslation: (type: DefinitionType, name: string) => Promise<TranslationAnalyticsResult>;
    /**
     * Compare effectiveness across 2-5 versions side-by-side. `passRate` is a fraction (0–1).
     *
     * @example
     * ```ts
     * const cmp = await client.analytics.compare('agent', 'code-validator', ['1.0.0', '1.1.0']);
     * for (const v of cmp.versions) console.log(v.version, v.passRate === null ? 'n/a' : `${Math.round(v.passRate * 100)}%`);
     * ```
     */
    compare: (type: DefinitionType, name: string, versions: string[], options?: QualityOptions) => Promise<CompareResult>;
    /** Get structural diff combined with metric deltas between two versions. */
    getDiffImpact: (type: DefinitionType, name: string, fromVersion: string, toVersion: string, options?: QualityOptions) => Promise<DiffImpactResult>;
  };

  /**
   * Definition language operations (read-only)
   */
  readonly languages: {
    /** List all definition languages (ADL, CDL, WDL, PDL). */
    list: () => Promise<LanguagesListResponse>;
    /** Get a definition language with its current JSON Schema. */
    get: (id: string) => Promise<LanguageWithSchema>;
  };

  constructor(config: RegistryClientConfig = {}) {
    const delegation = pendingDelegation;
    pendingDelegation = null;
    if (delegation === null) {
      const keys = (['serviceCredential', 'accessToken'] as const).filter(
        (k) => (config as Record<string, unknown>)[k] !== undefined
      );
      if (keys.length > 0) {
        throw new ClientRefusedError(
          `${keys.join(' and ')} cannot be passed to the RegistryClient constructor; use RegistryClient.forDelegation()`,
          { field: keys[0] }
        );
      }
    }
    this.delegationRoot = delegation !== null;
    this.configTimeout = config.timeout;
    this.configOnTokenRefresh = config.onTokenRefresh;
    this.configOnSecurityEvent = config.onSecurityEvent;
    this.configForwardedFor = config.forwardedFor;
    this.http = this.createHttpClient(config, delegation);
    this.definitions = this.bindDefinitions();
    this.versions = this.bindVersions();
    this.validation = this.bindValidation();
    this.dependencies = this.bindDependencies();
    this.forks = this.bindForks();
    this.executions = this.bindExecutions();
    this.stars = this.bindStars();
    this.sprites = this.bindSprites();
    this.translation = this.bindTranslation();
    this.models = this.bindModels();
    this.users = this.bindUsers();
    this.render = this.bindRender();
    this.analytics = this.bindAnalytics();
    this.languages = this.bindLanguages();
  }

  /**
   * A root client for the remote MCP host acting for one user. Every request carries `Authorization: Bearer ulsvc_…`, `X-Ulu-Access-Token`
   * and, when given, `X-Forwarded-For`, to `baseUrl`. `orgSlug`, when given, is sent as
   * `X-Org-Slug` on definition writes only; reads never carry it.
   *
   * `baseUrl` is required and is also the auth base URL, so no production URL is
   * configured on the root. Options are read once and only the allowlisted ones are used; any
   * other option throws. `login()` refuses on the root. Build one root per call: roots share no
   * state. A 401 may be the user's token: the `auth_failure` event carries `accessTokenSent: true`.
   *
   * @param options - See {@link RegistryDelegationOptions}. Credentials are the prefix plus at
   *   least 16 base64url characters.
   * @returns A client whose credentials are fixed.
   * @example
   * ```ts
   * const client = RegistryClient.forDelegation({
   *   baseUrl: 'http://127.0.0.1:3001/api/v1',
   *   serviceCredential: process.env.MCP_SERVICE_CREDENTIAL!,
   *   accessToken: userAccessToken,
   *   orgSlug: 'acme', // definition writes only
   * });
   * await client.definitions.list({ type: 'agent' });
   * ```
   * @throws {ClientRefusedError} On a missing or malformed `baseUrl`, `serviceCredential`,
   *   `accessToken`, `forwardedFor` or `orgSlug`, or an option outside
   *   {@link RegistryDelegationOptions}.
   */
  static forDelegation(options: RegistryDelegationOptions): RegistryClient {
    // Design record: mcp-uluops-ai spec §6.2 (R1, R19, M4 org on writes only, R7-H2 baseUrl
    // required, R13 forwardedFor); checklist P1b-1..3; reviews tracker -uluops-sdk-core #15, #17.
    if (options === null || typeof options !== 'object') {
      throw new ClientRefusedError('forDelegation requires an options object');
    }
    // One read of the caller's object (no getter or Proxy trap runs after validation).
    const o: Record<string, unknown> = { ...options };
    const unknown = Object.keys(o).filter((k) => !DELEGATION_OPTION_KEYS.has(k));
    if (unknown.length > 0) {
      throw new ClientRefusedError(
        `forDelegation does not accept ${unknown.join(', ')}; a delegation root carries only the service credential, the user's access token, forwardedFor and orgSlug`,
        { field: unknown[0] }
      );
    }
    if (typeof o.baseUrl !== 'string' || o.baseUrl === '') {
      throw new ClientRefusedError('forDelegation requires baseUrl: a delegation root has no default API URL', { field: 'baseUrl' });
    }
    if (typeof o.serviceCredential !== 'string') {
      throw new ClientRefusedError('forDelegation requires serviceCredential', { field: 'serviceCredential' });
    }
    if (typeof o.accessToken !== 'string') {
      throw new ClientRefusedError('forDelegation requires accessToken', { field: 'accessToken' });
    }
    // Present means validated, even when falsy (review p1b-r1): the per-call org decides which
    // org a definition write lands in, and RegistryHttpClient checks and sends it only when truthy,
    // so '' or null would otherwise send the write with no org (the user's default) unrefused.
    if (o.orgSlug !== undefined) validateShortString(o.orgSlug as string, 'orgSlug');
    const config: RegistryClientConfig = {
      baseUrl: o.baseUrl,
      authBaseUrl: o.baseUrl,
      forwardedFor: o.forwardedFor as string | undefined,
      orgSlug: o.orgSlug as string | undefined,
      timeout: o.timeout as number | undefined,
      retries: o.retries as number | undefined,
      debug: o.debug as boolean | undefined,
      onSecurityEvent: o.onSecurityEvent as SecurityEventHandler | undefined,
    };
    pendingDelegation = { serviceCredential: o.serviceCredential, accessToken: o.accessToken };
    try {
      return new RegistryClient(config);
    } finally {
      pendingDelegation = null;
    }
  }

  /** True on a {@link forDelegation} root, whose credentials are fixed. */
  private readonly delegationRoot: boolean;

  // ============================================
  // SESSION MANAGEMENT
  // ============================================

  /**
   * Login with email and password via the ops-uluops-api.
   * The registry API has no auth endpoints — login is delegated to the ops API.
   *
   * @param email - User email address
   * @param password - User password
   * @returns Session token and optional ISO 8601 expiry timestamp
   * @throws {ClientRefusedError} On an API-key client (use session-based auth instead) or a
   *   {@link RegistryClient.forDelegation} client (its credentials are fixed). Nothing is sent.
   * @throws {UnauthorizedError} If credentials are invalid
   * @remarks After login, the client stores only the token — not the password. If the token expires
   * and automatic refresh fails, you must call `login()` again. Long-running processes should
   * catch auth errors and re-authenticate.
   */
  async login(email: string, password: string): Promise<LoginResult> {
    if (this.delegationRoot) {
      throw new ClientRefusedError(
        'login() is not available on a delegation root: its service credential and access token are fixed (build a new root per user)'
      );
    }
    if (this.getAuthType() === 'api_key') {
      throw new ClientRefusedError(
        'Cannot call login() on an API-key-authenticated client. Use session-based auth instead.'
      );
    }

    // Create a temporary HTTP client with the provided credentials to perform
    // the login call against the ops API (authBaseUrl).
    const tempHttp = new RegistryHttpClient({
      authBaseUrl: this.http.getAuthBaseUrl(),
      timeout: this.configTimeout,
      email,
      password,
      // Carry the security-event handler so a redirect on this credential-carrying
      // login POST (or an auth failure) is still observable.
      onSecurityEvent: this.configOnSecurityEvent,
      // The login is a request this client makes for the same user.
      forwardedFor: this.configForwardedFor,
    });
    const tempStrategy = tempHttp.getAuthStrategy();
    if (tempStrategy instanceof JwtSessionAuth) {
      const token = await tempStrategy.login();
      const expiresAt = tempStrategy.getExpiresAt()?.toISOString();

      // Install session auth on the main client so subsequent requests
      // are authenticated (matches OpsClient.login() behaviour).
      // Password omitted — token is already obtained; no re-login needed.
      // NOTE: If the token expires and automatic refresh fails, the client
      // cannot re-authenticate. Long-running processes must catch auth errors
      // and call login() again.
      this.http.setAuthStrategy(
        new JwtSessionAuth(
          this.http.createFetchClient(),
          { email, password: '' },
          this.configOnTokenRefresh,
          token,
        )
      );

      return { sessionToken: token, expiresAt };
    }

    // Unreachable: the API-key guard above catches the only non-session path,
    // and the temp HTTP client always creates JwtSessionAuth when given email/password.
    // Retained as a defensive safety net.
    throw new Error('Cannot login: no session auth strategy available');
  }

  /**
   * Clear the local session token. Does not invalidate the token server-side —
   * the registry API has no server-side logout endpoint. The token remains valid
   * until it expires naturally.
   *
   * For server-side session revocation, use the ops-sdk's `logout()` method
   * which calls `/auth/logout-all`.
   *
   * No-ops silently if the client is not using session-based auth.
   */
  clearLocalSession(): void {
    const authStrategy = this.http.getAuthStrategy();
    if (authStrategy instanceof JwtSessionAuth) {
      authStrategy.clearSession();
    }
  }

  /**
   * @deprecated Use {@link clearLocalSession} instead. `logout()` implied server-side
   * session invalidation, but this method only clears the local token.
   */
  logout(): void {
    this.clearLocalSession();
  }

  private createHttpClient(
    config: RegistryClientConfig,
    delegation: { serviceCredential: string; accessToken: string } | null,
  ): RegistryHttpClient {
    return new RegistryHttpClient({
      ...(delegation ?? {}),
      baseUrl: config.baseUrl,
      authBaseUrl: config.authBaseUrl,
      timeout: config.timeout,
      retries: config.retries,
      debug: config.debug,
      apiKey: config.apiKey,
      email: config.email,
      password: config.password,
      sessionToken: config.sessionToken,
      orgSlug: config.orgSlug,
      onTokenRefresh: config.onTokenRefresh,
      onRateLimitApproaching: config.onRateLimitApproaching,
      rateLimitThreshold: config.rateLimitThreshold,
      onRetry: config.onRetry,
      onSecurityEvent: config.onSecurityEvent,
      forwardedFor: config.forwardedFor,
    });
  }

  private bindDefinitions(): RegistryClient['definitions'] {
    return {
      list: (query) => definitionsOps.list(this.http, query),
      get: (type, name, version, options) => definitionsOps.get(this.http, type, name, version, options),
      create: (type, name, body) => definitionsOps.create(this.http, type, name, body),
      update: (type, name, version, body) => definitionsOps.update(this.http, type, name, version, body),
      delete: (type, name, version) => definitionsOps.remove(this.http, type, name, version),
      publish: (type, name, version) => definitionsOps.publish(this.http, type, name, version),
      deprecate: (type, name, version, body) => definitionsOps.deprecate(this.http, type, name, version, body),
      /**
       * Archive a deprecated definition.
       * This is a terminal state that removes the definition from discovery.
       */
      archive: (type, name, version) => definitionsOps.archive(this.http, type, name, version),
    };
  }

  private bindVersions(): RegistryClient['versions'] {
    return {
      list: (type, name, options) => versionsOps.list(this.http, type, name, options),
      // SAFETY: versionsOps.diff has matching overloads — the implementation signature
      // returns the union, but callers see the narrowed overload signatures from the
      // RegistryClient['versions']['diff'] type.
      diff: ((type: DefinitionType, name: string, from: string, to: string, options?: VersionDiffOptions) =>
        versionsOps.diff(this.http, type, name, from, to, options)) as RegistryClient['versions']['diff'],
    };
  }

  private bindValidation(): RegistryClient['validation'] {
    return {
      validate: (type, yaml) => validationOps.validate(this.http, type, yaml),
    };
  }

  private bindDependencies(): RegistryClient['dependencies'] {
    return {
      get: (type, name, version, options) => dependenciesOps.get(this.http, type, name, version, options),
      getDependents: (type, name, version) => dependenciesOps.getDependents(this.http, type, name, version),
    };
  }

  private bindForks(): RegistryClient['forks'] {
    return {
      create: (type, name, version, body) => forksOps.create(this.http, type, name, version, body),
      isForkable: (type, name, version, options) => forksOps.isForkable(this.http, type, name, version, options),
      getAncestry: (type, name, version) => forksOps.getAncestry(this.http, type, name, version),
      list: (type, name, version) => forksOps.list(this.http, type, name, version),
    };
  }

  private bindExecutions(): RegistryClient['executions'] {
    return {
      record: (type, name, version, body) => executionsOps.record(this.http, type, name, version, body),
      getStats: (type, name, version, window) => executionsOps.getStats(this.http, type, name, version, window),
    };
  }

  private bindStars(): RegistryClient['stars'] {
    return {
      getStatus: (type, name, version) => starsOps.getStatus(this.http, type, name, version),
      star: (type, name, version) => starsOps.star(this.http, type, name, version),
      unstar: (type, name, version) => starsOps.unstar(this.http, type, name, version),
    };
  }

  private bindSprites(): RegistryClient['sprites'] {
    return {
      theme: (name, options) => spritesOps.theme(this.http, name, options),
      themes: (items) => spritesOps.themes(this.http, items),
    };
  }

  private bindTranslation(): RegistryClient['translation'] {
    return {
      getVersion: () => translationOps.getVersion(this.http),
      retranslate: (type, name, version, options) => translationOps.retranslate(this.http, type, name, version, options),
      upgradeDefinition: (type, name, body) => translationOps.upgradeDefinition(this.http, type, name, body),
    };
  }

  private bindModels(): RegistryClient['models'] {
    return {
      list: (query) => modelsOps.list(this.http, query),
      get: (provider, modelId) => modelsOps.get(this.http, provider, modelId),
      listProviders: (options?: { limit?: number; offset?: number }) => modelsOps.listProviders(this.http, options),
      listAliases: () => modelsOps.listAliases(this.http),
      resolveAlias: (alias) => modelsOps.resolveAlias(this.http, alias),
    };
  }

  private bindUsers(): RegistryClient['users'] {
    const http = this.http;
    function batch(ids: string[], options: { format: 'envelope' }): Promise<BatchUserEnvelope>;
    function batch(ids: string[], options?: { format?: 'map' }): Promise<BatchUserResponse>;
    function batch(ids: string[], options: BatchUserOptions): Promise<BatchUserResponse | BatchUserEnvelope>;
    function batch(ids: string[], options?: BatchUserOptions): Promise<BatchUserResponse | BatchUserEnvelope> {
      return usersOps.batch(http, ids, options ?? {});
    }
    return {
      get: (id) => usersOps.get(this.http, id),
      batch,
    };
  }

  private bindRender(): RegistryClient['render'] {
    return {
      get: (type, name, version, options?) => renderOps.get(this.http, type, name, version, options),
      preview: (type, body) => renderOps.preview(this.http, type, body),
    };
  }

  private bindAnalytics(): RegistryClient['analytics'] {
    return {
      getEffectiveness: (type, name, version) => analyticsOps.getEffectiveness(this.http, type, name, version),
      getHealth: (type, name, version) => analyticsOps.getHealth(this.http, type, name, version),
      getEcosystemOverview: () => analyticsOps.getEcosystemOverview(this.http),
      getLineage: (type, name, options) => analyticsOps.getLineage(this.http, type, name, options),
      getEvolution: (type, name) => analyticsOps.getEvolution(this.http, type, name),
      getTranslation: (type, name) => analyticsOps.getTranslation(this.http, type, name),
      compare: (type, name, versions, options) => analyticsOps.compare(this.http, type, name, versions, options),
      getDiffImpact: (type, name, fromVersion, toVersion, options) => analyticsOps.getDiffImpact(this.http, type, name, fromVersion, toVersion, options),
    };
  }

  private bindLanguages(): RegistryClient['languages'] {
    return {
      list: () => languagesOps.list(this.http),
      get: (id) => languagesOps.get(this.http, id),
    };
  }

  /**
   * Get the underlying HTTP client for advanced use cases such as
   * making requests to custom endpoints not covered by the operation namespaces.
   *
   * @returns The {@link RegistryHttpClient} instance used by this client
   * @example
   * ```typescript
   * const http = client.getHttpClient();
   * const data = await http.get<MyType>('/custom/endpoint');
   * ```
   */
  getHttpClient(): RegistryHttpClient {
    return this.http;
  }

  /**
   * Check if the client is authenticated
   * @returns true if credentials are configured, false otherwise
   */
  isAuthenticated(): boolean {
    const strategy = this.http.getAuthStrategy();
    return strategy !== null && strategy.isAuthenticated();
  }

  /**
   * Get the authentication type being used
   * @returns 'api_key', 'session', 'service_credential' (a {@link forDelegation} root), or null
   */
  getAuthType(): ConcreteAuthType | null {
    const strategy = this.http.getAuthStrategy();
    return strategy ? strategy.getType() : null;
  }
}
