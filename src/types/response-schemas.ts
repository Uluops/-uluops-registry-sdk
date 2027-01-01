/**
 * Zod Response Validation Schemas
 *
 * Runtime validation for API responses. All schemas validate the inner
 * payload after the HttpClient auto-unwraps the { data: T } envelope.
 *
 * ## Design Decision: Strict Schema Coupling (ADR-002)
 *
 * This SDK intentionally couples response schemas tightly to the API contract.
 * If the API removes a required field or changes a type, operations throw
 * `ResponseValidationError` rather than returning silently corrupted data.
 *
 * This is a deliberate trade-off:
 * - **Chosen**: Fail-fast on contract drift. Consumers get clear errors.
 * - **Rejected**: Lenient/partial parsing (graceful degradation). Would let
 *   consumers operate on incomplete data without realizing the contract broke.
 * - **Mitigated by**: Default `.strip()` behavior — new fields added by the
 *   API are silently dropped, so additive API changes never cause failures.
 *   Only breaking changes (removed/retyped fields) trigger validation errors.
 * - **Operational constraint**: SDK and API versions should advance together.
 *   While pre-1.0, breaking changes may occur in minor releases. Post-1.0,
 *   this will be enforced by semver (API breaking changes require a major bump).
 *
 * See: ADR-002-strict-response-validation.md
 *
 * ## Conventions (matching ops-sdk):
 * - .nullable() = DB allows NULL, field always present
 * - .optional() = API sometimes omits the field
 * - .nullable().optional() = nullable when present, sometimes omitted
 * - No .nullish() in response schemas (API never sends undefined)
 * - Default .strip() behavior (unknown fields silently dropped)
 */

import { z } from 'zod';
import {
  DEFINITION_TYPES,
  DEFINITION_STATUSES,
  DOMAINS,
  AGENT_TYPES,
  TIERS,
  SUBSCRIPTION_TIERS,
  VISIBILITIES,
  MODEL_TIERS,
  MODEL_STATUSES,
  CHANGE_TYPES,
} from './enums.js';
import type { DefinitionType } from './enums.js';
import { definitionSchema, provenanceSchema, renderClosureSchema } from './schemas.js';

// ============================================================================
// Shared Primitives
// ============================================================================

/** Accepts ISO 8601 with offset or bare YYYY-MM-DD date strings. */
export const DateTimeStringSchema = z.string()
  .datetime({ offset: true })
  .or(z.string().regex(/^\d{4}-\d{2}-\d{2}/));

export const NullableDateTimeSchema = DateTimeStringSchema.nullable();

// Enum schemas for response validation
const definitionTypeResponseSchema = z.enum(DEFINITION_TYPES);
const definitionStatusResponseSchema = z.enum(DEFINITION_STATUSES);
const domainResponseSchema = z.enum(DOMAINS);
const agentTypeResponseSchema = z.enum(AGENT_TYPES);
const tierResponseSchema = z.enum(TIERS);
const subscriptionTierResponseSchema = z.enum(SUBSCRIPTION_TIERS);
const visibilityResponseSchema = z.enum(VISIBILITIES);
const modelTierResponseSchema = z.enum(MODEL_TIERS);
const modelStatusResponseSchema = z.enum(MODEL_STATUSES);
const changeTypeResponseSchema = z.enum(CHANGE_TYPES);

// ============================================================================
// Phase 1: Simple Response Schemas
// ============================================================================

/**
 * One validation diagnostic: POST /validate's `errors[]`/`warnings[]` and preview's
 * `data.publish.errors[]`/`warnings[]` (registry-api `ValidationDiagnostic`).
 *
 * - `path` is optional because the server omits it on whole-document errors (`PAYLOAD_TOO_LARGE`,
 *   `INVALID_ENCODING`). Until 0.64.0 it was required, so such a response threw
 *   `ResponseValidationError` instead of returning the server's answer.
 * - `code`, `severity`, `source` and `demotedFrom` are validated as strings, not enums (S1 C27,
 *   V50). For agents `code` is the factory's `DiagnosticCode` (registry-api ADL v1.20 P0c), a set
 *   each factory release may extend.
 */
const validationDiagnosticSchema = z.object({
  path: z.string().optional(),
  message: z.string(),
  code: z.string().optional(),
  severity: z.string().optional(),
  suggestion: z.string().optional(),
  line: z.number().int().optional(),
  column: z.number().int().optional(),
  source: z.string().optional(),
  key: z.string().optional(),
  demotedFrom: z.string().optional(),
});

/** POST /validate/{type}. `closure` is ADL only (registry-api ADL v1.20 P0c). */
export const validationResultSchema = z.object({
  valid: z.boolean(),
  errors: z.array(validationDiagnosticSchema).optional(),
  warnings: z.array(validationDiagnosticSchema).optional(),
  schemaVersion: z.string().optional(),
  validatedAt: z.string().optional(),
  closure: z.object({ mode: z.string(), demoted: z.number().int() }).optional(),
});

/** Target adapter warning */
const targetWarningSchema = z.object({
  field: z.string(),
  reason: z.string(),
  level: z.enum(['info', 'warn', 'error']),
});

/**
 * One group of a render's diagnostics (registry-api `RenderValidationGroup`, S1 L-12): grouped by
 * `(code, key, severity, demotedFrom)`, with at most ten `paths` (`pathsTruncated` says more
 * exist; `count` is the full number). Open strings as on {@link validationDiagnosticSchema}.
 */
export const renderValidationGroupSchema = z.object({
  code: z.string(),
  severity: z.string(),
  key: z.string().nullable(),
  count: z.number().int(),
  paths: z.array(z.string()),
  pathsTruncated: z.boolean(),
  message: z.string(),
  suggestion: z.string().optional(),
  demotedFrom: z.string().optional(),
});

/**
 * `data.validation` on GET /render and preview (ADL): validation, grouped. On `/render` of a stored
 * agent it runs under `legacy` (S1 SV-5′): how the registry reads that row, not whether its YAML
 * would publish today. On preview it is the publish verdict's, run under the fresh mode. `mode`
 * tells the two apart.
 */
export const renderValidationSchema = z.object({
  mode: z.string(),
  schemaVersion: z.string(),
  valid: z.boolean(),
  demoted: z.number().int(),
  groups: z.array(renderValidationGroupSchema),
});

/**
 * One dependency finding in preview's `data.publish` (registry-api `DependencyFinding`). The
 * registry owns these vocabularies and closes them on its side; the SDK validates shape only, for
 * the reason {@link validationDiagnosticSchema} does — an added value must not make a preview throw.
 */
const dependencyFindingSchema = z.object({
  code: z.string(),
  reason: z.string(),
  severity: z.string(),
  dependencyClass: z.string(),
  ref: z.object({ type: z.string(), name: z.string(), version: z.string() }).nullable(),
  paths: z.array(z.string()),
  context: z.string().nullable(),
  target: z.object({ version: z.string(), status: z.string() }).optional(),
  message: z.string(),
});

/** Preview's `data.publish`: what publishing this YAML would decide (registry-api S1-V14). */
export const previewPublishSchema = z.object({
  publishable: z.boolean(),
  parseError: z.string().optional(),
  errors: z.array(validationDiagnosticSchema),
  warnings: z.array(validationDiagnosticSchema),
  dependencyBlockers: z.array(dependencyFindingSchema),
  dependencyWarnings: z.array(dependencyFindingSchema),
  translationError: z.string().optional(),
});

/** GET /definitions/{type}/{name}/{version}/render, POST /render/{type}/preview */
export const renderResultSchema = z.object({
  markdown: z.string(),
  promptHash: z.string().nullable().optional(),
  variables: z.array(z.string()).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  target: z.string().optional(),
  renderProfile: z.enum(['core', 'uluops-full']).optional(),
  selectedModel: z.string().nullable().optional(),
  warnings: z.array(targetWarningSchema).optional(),
  // Spec 25 (registry-api >= 1bc0e82): which renderer produced these bytes, and the factory's
  // render facts. Before this release z.object() stripped all of them silently (tracker 5de033b4).
  normalizedYaml: z.string().optional(),
  factoryVersion: z.string().optional(),
  renderStack: z.object({ factory: z.string(), nunjucks: z.string(), yaml: z.string() }).optional(),
  resolvedProfile: z.enum(['core', 'uluops-full', 'custom']).optional(),
  scaffolding: z.boolean().optional(),
  declaredOutputShape: z.boolean().optional(),
  // ADL v1.20 P0c (registry-api): the render's grouped validation, its closure qualifier, and on
  // preview the publish verdict. Stripped by z.object() before 0.64.0.
  validation: renderValidationSchema.optional(),
  closure: renderClosureSchema.optional(),
  publish: previewPublishSchema.optional(),
});

/** Non-fatal warning emitted during a publish operation. */
export const publishWarningSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.record(z.string(), z.unknown()).optional(),
});

/**
 * POST /definitions/{type}/{name}/{version}/publish response envelope.
 *
 * `warnings` is omitted from the wire when empty (preserves the pre-0.49.3
 * contract for the happy path) — the SDK normalizes that into an empty array
 * so consumers always see a stable shape.
 */
export const publishResponseSchema = z.object({
  data: definitionSchema,
  warnings: z.array(publishWarningSchema).optional(),
});

/** GET /definitions/translation/version */
export const translatorVersionSchema = z.object({
  translatorVersion: z.string(),
  releaseDate: z.string().optional(),
  schema: z.string().optional(),
});

/**
 * POST /definitions/:type/:name/retranslate
 *
 * The API returns a narrow retranslation summary, NOT a full Definition.
 * Earlier versions of this SDK parsed the response with `definitionSchema`,
 * which raised ZodError on every retranslate call because the actual payload
 * lacks id/status/hash/displayName/... Surfaced by live MCP smoke test
 * on 2026-06-01.
 */
export const retranslateResultSchema = z.object({
  type: z.string(),
  name: z.string(),
  version: z.string(),
  translatorVersion: z.string(),
  previousTranslatorVersion: z.string().nullable().optional(),
  changes: z.unknown().optional(),
  /**
   * RG16 (API ≥0.54.0): whether the retranslation produced different
   * artifacts. Work is always performed; false = a correct no-op. .optional()
   * tolerates older APIs that omit the key.
   */
  changed: z.boolean().optional(),
});

/** GET /definitions/{type}/{name}/{version}/forkable */
export const forkableCheckSchema = z.object({
  canFork: z.boolean(),
  reason: z.string().optional(),
  requiresSubscription: z.boolean().optional(),
});

/** GET /users/{id} */
export const publicUserSchema = z.object({
  id: z.string(),
  username: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
  bio: z.string().nullable().optional(),
  websiteUrl: z.string().nullable().optional(),
  avatar: z.string().nullable().optional(),
  avatarMimeType: z.string().nullable().optional(),
});

/** POST /models/sync */
export const modelSyncResultSchema = z.object({
  message: z.string().optional(),
  providersAdded: z.number().int().nonnegative(),
  providersUpdated: z.number().int().nonnegative(),
  modelsAdded: z.number().int().nonnegative(),
  modelsUpdated: z.number().int().nonnegative(),
  duration: z.union([z.string(), z.number()]).optional(),
});

/** Provider entity */
export const providerSchema = z.object({
  id: z.string(),
  name: z.string(),
  logoUrl: z.string().optional(),
  docUrl: z.string().optional(),
  apiUrl: z.string().optional(),
  status: z.enum(['active', 'inactive', 'deprecated']),
});

/** GET /models/providers */
export const providersListResponseSchema = z.object({
  providers: z.array(providerSchema),
  /** RG9 (API ≥0.55.0): total is the WHOLE catalog, not the page. */
  total: z.number().int().nonnegative(),
  // RG9: named or .strip() drops them (ADR-002). Optional — older APIs omit.
  limit: z.number().int().positive().optional(),
  offset: z.number().int().nonnegative().optional(),
});

// ============================================================================
// Phase 2: List & Composite Response Schemas
// ============================================================================

/** Lightweight definition for list responses */
export const definitionListItemSchema = z.object({
  relevance: z.number().optional(),
  id: z.guid(),
  type: definitionTypeResponseSchema,
  name: z.string(),
  version: z.string(),
  status: definitionStatusResponseSchema,
  displayName: z.string(),
  description: z.string(),
  domain: domainResponseSchema,
  agentType: agentTypeResponseSchema.nullable().optional(),
  authorId: z.string(),
  orgId: z.string().nullable().optional(),
  /** `@org/name` — which org's row this is. Lists mix orgs since 0.57.0 (no org header on reads), so this is how rows of one name are told apart. Was stripped by this schema until 0.57.0. */
  namespace: z.string().nullable().optional(),
  tier: tierResponseSchema,
  minSubscription: subscriptionTierResponseSchema.nullable().optional(),
  proRestricted: z.boolean().optional(),
  visibility: visibilityResponseSchema,
  createdAt: DateTimeStringSchema,
  updatedAt: DateTimeStringSchema,
  publishedAt: NullableDateTimeSchema.optional(),
  executionCount: z.number().int().nonnegative(),
  uniqueExecutionCount: z.number().int().nonnegative(),
  forkCount: z.number().int().nonnegative(),
  starCount: z.number().int().nonnegative(),
  authorshipType: z.enum(['human', 'agent', 'collaborative', 'automated']).nullable().optional(),
  // Risk scalars at the list grain (registry-api risk-verdict list projection,
  // 2026-07-12) — denormalized from the version's risk_profile. Declared here
  // deliberately: the default .strip() behavior (ADR-002) silently drops any
  // field the API adds until the schema names it, so this IS the gate that
  // lets CLI/MCP see list-level risk. P6 rule applies at this grain: an
  // absent/null triple means pending (never clean), and riskLevel 'none'
  // beside scanStatus 'failed' is a sentinel — gate on
  // isListVerdictTrustworthy before rendering a verdict.
  riskLevel: z.enum(['none', 'medium', 'high']).nullable().optional(),
  scanStatus: z.enum(['complete', 'failed']).nullable().optional(),
  deepStatus: z.enum(['analyzed', 'error']).nullable().optional(),
  // Verdict currency (registry-api 2026-07-18): server-computed against the
  // registry's current analyzer version at read time. null = never scanned,
  // true = verdict predates the current detector set (demoted server-side in
  // search), false = current. Informational only — NOT part of
  // isListVerdictTrustworthy. Named here for the same .strip() reason as the
  // triple above: without this line the field is silently dropped.
  analyzerStale: z.boolean().nullable().optional(),
  // Epistemic nature (registry-api 2026-12-08, V1 shape 2026-12-08): present only on agent rows of a
  // list requested with `include: ['epistemicNature']`, derived from the row's YAML at read time;
  // null = the YAML has no block (or it does not parse). The three fields are plain strings, NOT
  // enums: one unexpected value would otherwise fail the whole list parse. Named here for the same
  // .strip() reason as the fields above; 0.64.5 and earlier drop it.
  epistemicNature: z.object({
    verifiability: z.string().optional(),
    determinism: z.string().optional(),
    claim_type: z.string().optional(),
  }).nullable().optional(),
});

/** GET /definitions */
export const definitionListResponseSchema = z.object({
  definitions: z.array(definitionListItemSchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
  hasMore: z.boolean().optional(),
});

/** Version list item */
export const versionListItemSchema = z.object({
  id: z.guid(),
  version: z.string(),
  hash: z.string(),
  promptHash: z.string().nullable().optional(),
  createdAt: DateTimeStringSchema,
  createdBy: z.string(),
  // Per-version authorship (API 2026-07-22): resolved creator username and
  // the version's provenance record. Must be named here or the default
  // .strip() behavior silently drops them (ADR-002).
  createdByName: z.string().nullable().optional(),
  provenance: provenanceSchema.nullish(),
  changeType: changeTypeResponseSchema.nullable().optional(),
  changeSummary: z.string().nullable().optional(),
  /**
   * RG8 (API ≥0.54.0): per-version lifecycle status (draft/published/
   * deprecated) — the tool always promised it; the rows finally carry it.
   * Must be named here or .strip() drops it (ADR-002, again).
   */
  status: z.string().optional(),
});

/** GET /definitions/{type}/{name}/versions */
export const versionsListResponseSchema = z.object({
  versions: z.array(versionListItemSchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});

/**
 * Model capabilities — all fields optional for upstream-synced models.
 *
 * `reasoning` is the name the registry serves. Until 0.61.0 only `extendedThinking` was declared
 * here, so the default strip (ADR-002) dropped `reasoning` and every consumer read
 * `extendedThinking: undefined` (thinking-capability-restore spec §2.2). Both are declared now and
 * the operations fill each from the other AFTER parsing (`normalizeCapabilities`). This schema
 * deliberately stays a plain `ZodObject` — a `.transform` would turn a public export into a
 * `ZodPipe` and remove `.shape`/`.extend`/`.pick` for every consumer (spec OD-11).
 */
export const modelCapabilitiesSchema = z.object({
  vision: z.boolean().optional(),
  tools: z.boolean().optional(),
  streaming: z.boolean().optional(),
  reasoning: z.boolean().optional(),
  extendedThinking: z.boolean().optional(),
  structuredOutput: z.boolean().optional(),
  structuredOutputWithTools: z.boolean().optional(),
});

/**
 * Model pricing block (USD per MILLION tokens). LOAD-BEARING for costUsd:
 * this SDK strips undeclared response fields (ADR-002, parseResponse →
 * safeParse → result.data), so WITHOUT this schema entry the registry can
 * emit cost and every consumer still reads undefined — TypeScript never
 * notices (costusd-pricing-population spec v0.6.0, run #63). Nullable:
 * null = unpriced; the registry never emits {input:0,output:0}.
 */
export const modelCostSchema = z.object({
  input: z.number(),
  output: z.number(),
  cacheRead: z.number().optional(),
  cacheWrite: z.number().optional(),
  sourceUpdatedAt: z.string().optional(),
});

/** Model entity — many fields optional for upstream-synced models */
export const modelSchema = z.object({
  provider: z.string(),
  modelId: z.string(),
  displayName: z.string().optional(),
  description: z.string().optional(),
  providerModelId: z.string().optional(),
  capabilities: modelCapabilitiesSchema,
  limits: z.object({ context: z.number(), output: z.number() }).optional(),
  cost: modelCostSchema.nullable().optional(),
  tier: modelTierResponseSchema,
  status: modelStatusResponseSchema,
  regions: z.array(z.string()).nullable().optional(),
  releaseDate: z.string().nullable().optional(),
  deprecationDate: z.string().nullable().optional(),
  successor: z.string().nullable().optional(),
  createdAt: DateTimeStringSchema.optional(),
  updatedAt: DateTimeStringSchema.optional(),
});

/** Model alias */
export const modelAliasSchema = z.object({
  alias: z.string(),
  provider: z.string(),
  modelId: z.string(),
  description: z.string().optional(),
  scope: z.enum(['global', 'user', 'team']).optional(),
  deprecated: z.boolean().optional(),
  createdAt: DateTimeStringSchema.optional(),
  updatedAt: DateTimeStringSchema.optional(),
});

/** GET /models */
export const modelsListResponseSchema = z.object({
  models: z.array(modelSchema),
  aliases: z.array(modelAliasSchema),
  total: z.number().int().nonnegative(),
});

/** GET /models/aliases */
export const aliasesListResponseSchema = z.object({
  aliases: z.array(modelAliasSchema),
  total: z.number().int().nonnegative(),
});

/** GET /models/resolve/{alias} */
export const aliasResolutionSchema = z.object({
  alias: z.string(),
  target: z.string(),
  model: modelSchema.nullable().optional(),
});

/**
 * Fork record schema — matches the DB fork record shape returned by the API.
 * Used by fork creation, list-forks, and lineage responses.
 *
 * `sourceType`/`sourceName`/`sourceVersion` are the durable source-identity snapshot
 * (API ≥ V1 2026-06-16). They survive source deletion, so a fork's origin is readable
 * even when `sourceDefinitionId` is null. Declared `.nullish()` (optional + nullable),
 * NOT `.nullable()`: an API older than 2026-06-16 omits the keys entirely, and bare
 * `.nullable()` would reject the absent key and throw on every parse (new-SDK/old-API).
 */
export const forkSchema = z.object({
  id: z.guid(),
  definitionId: z.guid(),
  sourceDefinitionId: z.guid().nullable(),
  sourceType: z.string().nullish(),
  sourceName: z.string().nullish(),
  sourceVersion: z.string().nullish(),
  forkedAt: z.string(),
});

/**
 * Whose definition a fork or dependency row names. Optional because APIs before 2026-12-22 (dependencies) and
 * 2026-12-23 (forks) do not send them. Mirrors `OwnerAddress` in uluops-registry-api/src/utils/owner-address.ts.
 */
const ownerAddressFields = {
  namespace: z.string().nullable().optional(),
  claimed: z.boolean().optional(),
};

/**
 * Slim summary of a forked or source definition.
 * The API intentionally returns a 6-field summary on fork endpoints rather than
 * the full DefinitionListItem — this schema mirrors that contract.
 */
export const forkSummarySchema = z.object({
  id: z.guid(),
  type: z.string(),
  name: z.string(),
  version: z.string(),
  authorId: z.guid(),
  orgId: z.string().nullable(),
});

/** POST /definitions/{type}/{name}/{version}/fork */
export const forkResponseSchema = z.object({
  definition: definitionSchema,
  fork: forkSchema,
  source: forkSummarySchema,
  warnings: z.array(z.string()).optional(),
});

/** GET /definitions/{type}/{name}/{version}/lineage (forks) */
/**
 * One hop of the RG18 ancestry chain (API ≥0.54.0).
 * - sourceType/sourceName/sourceVersion: durable fork-record snapshot —
 *   survives source deletion; null only on pre-snapshot legacy rows.
 * - source: live summary of that ancestor, null when deleted.
 * - sourceAvailable: convenience flag — source !== null.
 */
export const forkLineageHopSchema = z.object({
  sourceType: z.string().nullable(),
  sourceName: z.string().nullable(),
  sourceVersion: z.string().nullable(),
  source: forkSummarySchema.nullable(),
  sourceAvailable: z.boolean(),
});

export const forkLineageSchema = z.object({
  isFork: z.boolean(),
  fork: forkSchema.nullable(),
  source: forkSummarySchema.nullable(),
  // True when the live source still exists; false when deleted (origin then readable
  // from fork.source*). Always a boolean from the API (never null); .optional() so the
  // SDK tolerates APIs older than 2026-06-16 that omit the key.
  sourceAvailable: z.boolean().optional(),
  // RG18 (API ≥0.54.0): full ancestry in one call — immediate parent first,
  // root last. .optional() tolerates older APIs.
  chain: z.array(forkLineageHopSchema).optional(),
  depth: z.number().int().nonnegative().optional(),
  root: forkSummarySchema.nullable().optional(),
});

/** GET /definitions/{type}/{name}/{version}/forks */
export const forkListResponseSchema = z.object({
  forks: z.array(z.object({
    fork: forkSchema,
    // Only this route addresses its rows; fork creation and lineage send the bare summary.
    definition: forkSummarySchema.extend(ownerAddressFields).nullable(),
  })),
  totalForks: z.number().int().nonnegative(),
});

// ─────────────────────────────────────────────────────────────────
// Dependency graph schemas (live-tests T2 §3.5 — R12)
//
// Before R12: a single `dependencyGraphSchema` with optional nodes/edges/
// cycleDetected/cycles fields that bore no relation to the API response.
// Server returned `{ definition, graph: DependencyNode, flat, totalCount,
// maxDepth }` for deps and `{ definition, dependents, totalCount }` for
// dependents — both got parsed as `{}` because every field was optional.
// Callers received a degenerate object the type system happily accepted.
//
// After R12: two distinct envelope schemas matching the actual API shape,
// with a recursive node schema for the nested dependency tree.
// ─────────────────────────────────────────────────────────────────

// Defensive string-length ceilings on dependency graph fields (post-impl r2,
// CWE-20). The registry-api server-side DB column sizes:
//   definitions.name      VARCHAR(100)
//   definition_versions.semver VARCHAR(20)
// `context` is a free-form ref-context label ("invokes.agent", "phase validate",
// "dependencies.requires") with no enforced server limit — bound it
// generously here so a malicious server can't blow up consumer memory.
// A compliant server is never affected; oversized payloads convert from
// silent memory pressure into a loud ZodError at parse time.
const MAX_DEFINITION_NAME = 100;
const MAX_DEFINITION_VERSION = 20;
const MAX_CONTEXT_LABEL = 255;

/**
 * Recursive shape for the dependency graph node. Local to the schema module —
 * the public type alias lives in types/dependencies.ts (as `DependencyNode`)
 * and is exported there.
 *
 * NOTE: `DependencyNodeShape` and the `z.object({...})` body inside the
 * `z.lazy()` below MUST stay in sync. The `z.ZodType<DependencyNodeShape>`
 * annotation on the schema export catches *missing* fields in the z.object
 * at compile time (the bound forces the schema's output type to match).
 * But adding a field to `DependencyNodeShape` without updating the inner
 * z.object will not error — strip-mode would silently drop the field at
 * parse time. Same risk applies inversely: adding an OPTIONAL field to the
 * shape but not to the z.object compiles fine but silently drops. When
 * adding fields (required OR optional), edit BOTH places.
 */
type DependencyNodeShape = {
  id: string;
  type: DefinitionType;
  name: string;
  version: string;
  context?: string;
  /** `@org/name` of the definition this row names; null when the org's slug could not be read. Absent on older APIs. */
  namespace?: string | null;
  /** Whether the bare `type/name@version` is known to mean this row. When false, a by-name read can return another org's definition. Absent on older APIs: unknown, not false. */
  claimed?: boolean;
  dependencies: DependencyNodeShape[];
};

/**
 * A node in the dependency graph — recursively contains its own dependencies.
 * Mirrors `DependencyNode` in uluops-registry-api/services/dependency/index.ts.
 * See `DependencyNodeShape` above for the dual-definition sync note.
 */
export const dependencyNodeSchema: z.ZodType<DependencyNodeShape> = z.lazy(() =>
  z.object({
    id: z.guid(),
    type: definitionTypeResponseSchema,
    name: z.string().max(MAX_DEFINITION_NAME),
    version: z.string().max(MAX_DEFINITION_VERSION),
    context: z.string().max(MAX_CONTEXT_LABEL).optional(),
    ...ownerAddressFields,
    dependencies: z.array(dependencyNodeSchema),
  })
);

/** A flat row in the dependency graph's pre-flattened view. */
export const flatDepSchema = z.object({
  id: z.guid(),
  type: definitionTypeResponseSchema,
  name: z.string().max(MAX_DEFINITION_NAME),
  version: z.string().max(MAX_DEFINITION_VERSION),
  depth: z.number().int().nonnegative(),
  ...ownerAddressFields,
});

/**
 * A single dependent — a definition that references this one.
 * Mirrors `Dependent` in uluops-registry-api/services/dependency/index.ts.
 */
export const dependentSchema = z.object({
  id: z.guid(),
  type: definitionTypeResponseSchema,
  name: z.string().max(MAX_DEFINITION_NAME),
  version: z.string().max(MAX_DEFINITION_VERSION),
  context: z.string().max(MAX_CONTEXT_LABEL),
  ...ownerAddressFields,
});

/**
 * Strict {type, name, version} envelope header used by both dependency
 * response shapes. NOT to be confused with `definitionRefSchema` later in
 * this file — that one uses `z.string()` for type (no enum validation) and
 * has `version` optional, both intentional for analytics endpoints that
 * serve cross-version data. The dependency envelopes need the enum
 * constraint AND a required version.
 */
const dependencyEnvelopeDefinitionSchema = z.object({
  type: definitionTypeResponseSchema,
  name: z.string().max(MAX_DEFINITION_NAME),
  version: z.string().max(MAX_DEFINITION_VERSION),
});

/** Envelope returned by GET /definitions/{type}/{name}/{version}/dependents. */
export const dependentsResponseSchema = z.object({
  definition: dependencyEnvelopeDefinitionSchema,
  dependents: z.array(dependentSchema),
  totalCount: z.number().int().nonnegative(),
});

/** Envelope returned by GET /definitions/{type}/{name}/{version}/dependencies. */
export const dependencyGraphResponseSchema = z.object({
  definition: dependencyEnvelopeDefinitionSchema,
  graph: dependencyNodeSchema,
  flat: z.array(flatDepSchema),
  totalCount: z.number().int().nonnegative(),
  maxDepth: z.number().int().nonnegative(),
});

/** POST /definitions/{type}/{name}/upgrade */
export const upgradeResultSchema = z.object({
  type: definitionTypeResponseSchema,
  name: z.string().min(1),
  version: z.string(),
  previousVersion: z.string(),
  translatorVersion: z.string(),
  upgraded: z.literal(true),
  promptHash: z.string().optional(),
  schemaVersion: z.string().optional(),
});

/** POST /users/batch */
export const batchUserResponseSchema = z.record(z.string(), publicUserSchema.nullable());

/** Existing producer metadata is required for the opted-in contract. */
export const batchUserEnvelopeSchema = z.object({
  data: batchUserResponseSchema,
  found: z.number().int().nonnegative(),
  notFound: z.array(z.string()),
});

// ============================================================================
// Phase 3: Analytics Response Schemas
// ============================================================================

/** Failure domain distribution — shared across analytics types */
export const failureDomainDistributionSchema = z.object({
  STR: z.number(),
  SEM: z.number(),
  PRA: z.number(),
  EPI: z.number(),
});

/** Health factor — shared across effectiveness and health */
export const healthFactorSchema = z.object({
  factor: z.string(),
  score: z.number(),
  weight: z.number(),
  status: z.enum(['excellent', 'good', 'needs_attention', 'critical']),
  detail: z.string(),
  raw: z.object({
    value: z.number(),
    threshold: z.number(),
  }).optional(),
});

/** Definition reference — shared across analytics types. Version is optional for cross-version analytics. */
export const definitionRefSchema = z.object({
  type: z.string(),
  name: z.string(),
  version: z.string().optional(),
});

/** Effectiveness metrics */
const effectivenessMetricsSchema = z.object({
  // NULL for agents (D11: participation-based, score-only quality)
  passRate: z.number().nullable(),
  runAvgScore: z.number(),
  scoreStdDev: z.number().nullable(),
  issueYield: z.number(),
  // All three dispositions are NULL when no issue is mature (@uluops/analytics 0.11.0 —
  // "found nothing" no longer scores 100/100). Until 0.53.0 the two below were z.number(),
  // and registry-api coerced null→0 on the wire solely to satisfy this schema.
  falsePositiveRate: z.number().nullable(),
  resolutionRate: z.number().nullable(),
  /** wontfix share of mature issues — reported, never scored. Optional: absent from registry-api < 4652861. */
  declinedRate: z.number().nullable().optional(),
  regressionRate: z.number().nullable(),
  avgResolutionTimeHours: z.number().nullable(),
  failureDomainDistribution: failureDomainDistributionSchema,
  epistemicDensity: z.number(),
});

/** Constituent agent metrics for composition lift */
const constituentAgentMetricsSchema = z.object({
  type: z.string(),
  name: z.string(),
  independentAvgScore: z.number().nullable(),
  independentRunCount: z.number().int().nonnegative(),
});

/** Lift statistics */
const liftStatisticsSchema = z.object({
  // Which quantity the interval is for. Only 'equal_weight_per_agent' is emitted today
  // (analytics 0.12.0 D1-A). Deliberately z.string(), not z.enum: a second estimand would
  // otherwise be a ZodError in every pinned consumer — the exact break `trend: volatile`
  // caused (tracker a6adcb00). Optional: absent from registry-api < 4652861.
  estimand: z.string().optional(),
  standardError: z.number(),
  /** Welch–Satterthwaite df over k+1 components. Optional: absent from registry-api < 4652861. */
  degreesOfFreedom: z.number().optional(),
  ci95: z.tuple([z.number(), z.number()]),
  significant: z.boolean(),
  sampleSizes: z.object({
    pipeline: z.number().int().nonnegative(),
    independent: z.number().int().nonnegative(),
  }),
});

/** Composition lift result */
const compositionLiftResultSchema = z.object({
  compositionLift: z.number().nullable(),
  pipelineAvgScore: z.number().nullable(),
  independentMeanScore: z.number().nullable(),
  constituentAgents: z.array(constituentAgentMetricsSchema),
  statistics: liftStatisticsSchema.nullable(),
  caveats: z.array(z.string()),
  confidence: z.enum(['provisional', 'established']).optional(),
});

/** One side of the self/independent split (provenance-aware quality analytics). */
const qualitySegmentSchema = z.object({
  runAvgScore: z.number().nullable(),
  passRate: z.number().nullable(),
  voterCount: z.number().int().nonnegative(),
  actorCount: z.number().int().nonnegative().optional(),
});

/**
 * Provenance of the headline quality numbers. Optional throughout for
 * compatibility with registry-api < 0.52 (default .strip() would otherwise
 * silently drop it — this schema is what lets it THROUGH).
 */
const qualityProvenanceSchema = z.object({
  actorCount: z.number().int().nonnegative(),
  voterCount: z.number().int().nonnegative(),
  confidence: z.enum(['provisional', 'established']),
  minActorRuns: z.number().int().positive(),
  independent: qualitySegmentSchema.optional(),
  selfReported: qualitySegmentSchema.optional(),
});

/** GET /analytics/definitions/{type}/{name}/effectiveness */
export const definitionEffectivenessSchema = z.object({
  definition: definitionRefSchema,
  period: z.object({
    start: z.string(),
    end: z.string(),
  }),
  metrics: z.object({
    executionCount: z.number().int().nonnegative(),
    uniqueProjects: z.number().int().nonnegative(),
    uniqueUsers: z.number().int().nonnegative(),
    provenance: qualityProvenanceSchema.optional(),
    effectiveness: effectivenessMetricsSchema.nullable(),
    healthScore: z.number().nullable(),
    factorCompleteness: z.number(),
    healthFactors: z.array(healthFactorSchema),
    compositionLift: compositionLiftResultSchema.nullable().optional(),
  }),
  stale: z.boolean(),
});

/** GET /analytics/definitions/{type}/{name}/health */
export const definitionHealthSchema = z.object({
  definition: definitionRefSchema,
  healthScore: z.number().nullable(),
  grade: z.string().nullable(),
  provisional: z.boolean(),
  caveats: z.array(z.string()),
  issueProfile: z.object({
    failureDomainDistribution: failureDomainDistributionSchema,
    epistemicDensity: z.number(),
    dominantDomain: z.string(),
    interpretation: z.string(),
  }).nullable(),
  factors: z.array(healthFactorSchema),
  stale: z.boolean(),
});

/** GET /analytics/ecosystem/overview */
export const ecosystemOverviewSchema = z.object({
  definitions: z.object({
    total: z.number().int().nonnegative(),
    // SAFETY: The API returns { agent: N, command: N, workflow: N, pipeline: N } but
    // z.record validates values only (not keys). The narrowing cast is safe because:
    // 1. Extra keys are harmless (Partial makes all optional)
    // 2. The API contract guarantees only these four definition types exist
    byType: z.record(z.string(), z.number()).transform(v => v as Partial<Record<'agent' | 'command' | 'workflow' | 'pipeline', number>>),
  }),
  execution: z.object({
    totalRuns: z.number().nullable(),
    uniqueProjects: z.number().nullable(),
  }),
  effectiveness: z.object({
    avgHealthScore: z.number().nullable(),
    ecosystemTaxonomy: z.object({
      totalIssues: z.number().int().nonnegative(),
      failureDomainDistribution: failureDomainDistributionSchema,
      avgEpistemicDensity: z.number(),
    }).nullable(),
    topPerformers: z.array(z.object({
      type: z.string(),
      name: z.string(),
      healthScore: z.number(),
      epistemicDensity: z.number(),
      confidence: z.enum(['provisional', 'established']).optional(),
      weightsProvisional: z.boolean().optional(),
    })),
    needsAttention: z.array(z.object({
      type: z.string(),
      name: z.string(),
      healthScore: z.number(),
      reason: z.string(),
      confidence: z.enum(['provisional', 'established']).optional(),
      weightsProvisional: z.boolean().optional(),
    })),
  }),
  stale: z.boolean(),
});

/** Lineage node — recursive via z.lazy() */
import type { LineageNode } from './analytics.js';

export const lineageNodeSchema: z.ZodType<LineageNode> = z.lazy(() => z.object({
  type: z.string(),
  name: z.string(),
  version: z.string(),
  authorId: z.string(),
  relationship: z.enum(['root', 'version', 'fork']),
  healthScore: z.number().nullable(),
  translatorVersion: z.string().nullable(),
  status: z.string(),
  createdAt: z.string().nullable(),
  versions: z.array(lineageNodeSchema),
  forks: z.array(lineageNodeSchema),
}));

/** Lineage statistics */
const lineageStatisticsSchema = z.object({
  totalExecutions: z.number().int().nonnegative(),
  activeVariants: z.number().int().nonnegative(),
  mostForked: z.object({
    name: z.string(),
    version: z.string(),
    forkCount: z.number().int().nonnegative(),
  }).nullable(),
  mostExecuted: z.object({
    name: z.string(),
    version: z.string(),
    executionCount: z.number().int().nonnegative(),
  }).nullable(),
  highestEffectiveness: z.object({
    name: z.string(),
    version: z.string(),
    healthScore: z.number(),
  }).nullable(),
});

/** GET /analytics/definitions/{type}/{name}/lineage */
export const lineageResultSchema = z.object({
  root: lineageNodeSchema,
  totalVersions: z.number().int().nonnegative(),
  totalForks: z.number().int().nonnegative(),
  statistics: lineageStatisticsSchema,
  stale: z.boolean(),
});

/** Evolution data point */
const evolutionPointSchema = z.object({
  version: z.string(),
  publishedAt: z.string().nullable(),
  translatorVersion: z.string().nullable(),
  changeSummary: z.string().nullable(),
  metrics: z.object({
    passRate: z.number().nullable(),
    runAvgScore: z.number().nullable(),
    runCount: z.number().int().nonnegative(),
    healthScore: z.number().nullable(),
  }).nullable(),
});

/** Overall trend */
const overallTrendSchema = z.object({
  trajectory: z.enum(['consistent_improvement', 'consistent_decline', 'stable', 'volatile', 'insufficient_data']),
  passRateChange: z.string().nullable(),
  runAvgScoreChange: z.string().nullable(),
  epistemicDensityChange: z.string().nullable(),
});

/** GET /analytics/definitions/{type}/{name}/evolution */
export const evolutionResultSchema = z.object({
  definition: definitionRefSchema,
  versions: z.array(evolutionPointSchema),
  // 'volatile' = the slope CI spans both dead-zone edges (analytics 0.11.0 D5-C). It was
  // legal on `overallTrend.trajectory` and missing here, so registry-api mapped it to
  // 'stable' on the wire (its 1179752) until this schema learned it.
  trend: z.enum(['improving', 'declining', 'stable', 'volatile', 'insufficient_data']),
  trendConfidence: z.enum(['low', 'medium', 'high']).nullable(),
  overallTrend: overallTrendSchema,
  provenance: qualityProvenanceSchema.optional(),
  stale: z.boolean(),
});

/** Translator group metrics */
const translatorGroupMetricsSchema = z.object({
  translatorVersion: z.string(),
  isCurrent: z.boolean(),
  versions: z.array(z.string()),
  aggregateMetrics: z.object({
    totalRuns: z.number().int().nonnegative(),
    avgPassRate: z.number().nullable(),
    runAvgScore: z.number().nullable(),
  }),
});

/** Projected improvement */
const projectedImprovementSchema = z.object({
  passRateDelta: z.number(),
  runAvgScoreDelta: z.number(),
});

/** GET /analytics/definitions/{type}/{name}/translation */
export const translationAnalyticsResultSchema = z.object({
  definition: definitionRefSchema,
  currentTranslatorVersion: z.string(),
  groups: z.array(translatorGroupMetricsSchema),
  upgradeAvailable: z.boolean(),
  projectedImprovement: projectedImprovementSchema.nullable(),
  recommendation: z.string().nullable(),
  provenance: qualityProvenanceSchema.optional(),
  stale: z.boolean(),
});

/** Version comparison entry */
const qualityMetadataShape = {
  metricBasis: z.literal('run-weighted').optional(),
  denominator: z.number().int().nonnegative().optional(),
  unit: z.literal('fraction').optional(),
};

const versionComparisonEntrySchema = z.object({
  ...qualityMetadataShape,
  version: z.string(),
  passRate: z.number().nullable(),
  runAvgScore: z.number().nullable(),
  runCount: z.number().int().nonnegative(),
  healthScore: z.number().nullable(),
  translatorVersion: z.string().nullable(),
  failureDomainDistribution: failureDomainDistributionSchema.nullable(),
  epistemicDensity: z.number().nullable(),
});

/** GET /analytics/definitions/{type}/{name}/effectiveness/compare */
export const compareResultSchema = z.object({
  qualityContract: z.literal('nullable-v1').optional(),
  definition: definitionRefSchema,
  versions: z.array(versionComparisonEntrySchema),
  provenance: qualityProvenanceSchema.optional(),
  stale: z.boolean(),
});

/** Categorized change */
const categorizedChangeSchema = z.object({
  category: z.enum(['scoring', 'criteria', 'output', 'metadata', 'behavior', 'other']),
  section: z.string(),
  changeType: z.enum(['added', 'removed', 'modified']),
});

/** Taxonomy shift */
const taxonomyShiftSchema = z.object({
  from: failureDomainDistributionSchema,
  to: failureDomainDistributionSchema,
  delta: failureDomainDistributionSchema,
  epistemicDensityDelta: z.number(),
});

/** GET /analytics/definitions/{type}/{name}/diff/{from}/{to}/impact */
export const diffImpactResultSchema = z.object({
  qualityContract: z.literal('nullable-v1').optional(),
  definition: definitionRefSchema,
  diff: z.object({
    hasChanges: z.boolean(),
    sectionsAdded: z.array(z.string()),
    sectionsRemoved: z.array(z.string()),
    sectionsModified: z.array(z.string()),
    fromLineCount: z.number().int().nonnegative(),
    toLineCount: z.number().int().nonnegative(),
  }),
  from: z.object({
    ...qualityMetadataShape,
    version: z.string(),
    passRate: z.number().nullable(),
    runAvgScore: z.number().nullable(),
    runCount: z.number().int().nonnegative(),
  }),
  to: z.object({
    ...qualityMetadataShape,
    version: z.string(),
    passRate: z.number().nullable(),
    runAvgScore: z.number().nullable(),
    runCount: z.number().int().nonnegative(),
  }),
  deltas: z.object({
    passRateDelta: z.number().nullable(),
    runAvgScoreDelta: z.number().nullable(),
    runCountDelta: z.number().int(),
  }),
  categorizedChanges: z.array(categorizedChangeSchema),
  taxonomyShift: taxonomyShiftSchema.nullable(),
  caveats: z.array(z.string()),
  provenance: qualityProvenanceSchema.optional(),
  stale: z.boolean(),
});

// ============================================================================
// Phase 4: Version Diff Schemas
// ============================================================================

/** Shared base fields for all version diff shapes */
const versionDiffBaseSchema = z.object({
  fromVersion: z.string(),
  toVersion: z.string(),
  fromHash: z.string(),
  toHash: z.string(),
  hasChanges: z.boolean(),
  fromPromptHash: z.string().nullable(),
  toPromptHash: z.string().nullable(),
  hasPromptChanges: z.boolean(),
});

/** Full version diff (full=true) */
export const versionDiffSchema = versionDiffBaseSchema.extend({
  fromYaml: z.string(),
  toYaml: z.string(),
});

/** Summary version diff (default) */
export const versionDiffSummarySchema = versionDiffBaseSchema.extend({
  fromLineCount: z.number().int().nonnegative(),
  toLineCount: z.number().int().nonnegative(),
  sectionsAdded: z.array(z.string()),
  sectionsRemoved: z.array(z.string()),
  sectionsModified: z.array(z.string()),
  sectionsUnchanged: z.array(z.string()),
});

/** Field-level diff (format=fields) */
export const versionFieldDiffSchema = versionDiffBaseSchema.extend({
  fields: z.array(z.object({
    path: z.string(),
    type: z.enum(['added', 'removed', 'modified', 'moved']),
    fromPath: z.string().optional(),
    oldValue: z.unknown().optional(),
    newValue: z.unknown().optional(),
    valueDiff: z.array(z.tuple([z.number(), z.string()])).optional(),
    arrayChanges: z.array(z.object({
      index: z.number().int(),
      type: z.string(),
      oldValue: z.unknown().optional(),
      newValue: z.unknown().optional(),
      fromIndex: z.number().int().optional(),
    })).optional(),
  })),
  summary: z.object({
    added: z.number().int().nonnegative(),
    removed: z.number().int().nonnegative(),
    modified: z.number().int().nonnegative(),
    unchanged: z.number().int().nonnegative(),
  }),
  sections: z.object({
    added: z.array(z.string()),
    removed: z.array(z.string()),
    modified: z.array(z.string()),
    unchanged: z.array(z.string()),
  }),
  classified: z.array(z.object({
    path: z.string(),
    type: z.string(),
    significance: z.enum(['breaking', 'structural', 'cosmetic', 'metadata']),
    reason: z.string(),
    oldValue: z.unknown().optional(),
    newValue: z.unknown().optional(),
  })),
  suggestedBump: z.enum(['major', 'minor', 'patch']),
});

/** Unified line diff (format=unified) */
export const versionUnifiedDiffSchema = versionDiffBaseSchema.extend({
  unified: z.string(),
  fromLineCount: z.number().int().nonnegative(),
  toLineCount: z.number().int().nonnegative(),
});

// ============================================================================
// Languages
// ============================================================================

/** Language summary (list item). */
export const languageSummarySchema = z.object({
  id: z.string(),
  displayName: z.string(),
  abbreviation: z.string(),
  description: z.string(),
  definitionType: z.string(),
  currentVersion: z.string(),
  status: z.string(),
});

/** Embedded JSON Schema metadata. */
const languageSchemaContentSchema = z.object({
  version: z.string(),
  title: z.string(),
  schemaUrl: z.string(),
  content: z.record(z.string(), z.unknown()),
});

/** Language with current JSON Schema (get response). */
export const languageWithSchemaSchema = languageSummarySchema.extend({
  schema: languageSchemaContentSchema,
});

/** Languages list response. */
export const languagesListResponseSchema = z.object({
  languages: z.array(languageSummarySchema),
  total: z.number().int(),
});


/** combined-v1 requires unified format and discriminates raw content by full. */
export const versionCombinedDiffSchema = z.discriminatedUnion('full', [
  versionUnifiedDiffSchema.extend({
    diffContract: z.literal('combined-v1'), format: z.literal('unified'), full: z.literal(false),
  }),
  versionUnifiedDiffSchema.extend({
    diffContract: z.literal('combined-v1'), format: z.literal('unified'), full: z.literal(true),
    sourceYaml: z.string(), targetYaml: z.string(),
  }),
]);

// ============================================================================
// ADL v1.20 P0c render/validation shapes — public types derived from the schemas
// ============================================================================

/** One group of a render's diagnostics: same `(code, key, severity, demotedFrom)`, at most ten `paths`, full `count`. */
export type RenderValidationGroup = z.infer<typeof renderValidationGroupSchema>;
/** `RenderResult.validation`: a render's validation, grouped. Under `legacy` on `/render`, under the fresh mode on preview; read `mode`. */
export type RenderValidation = z.infer<typeof renderValidationSchema>;
/** Preview's `publish`: what publishing the YAML would decide. `warnings` here are validation diagnostics, not `PublishResult.warnings`. */
export type PreviewPublish = z.infer<typeof previewPublishSchema>;
/** One dependency finding in {@link PreviewPublish}. */
export type DependencyFinding = z.infer<typeof dependencyFindingSchema>;

// ── Pane theme files (registry API 2026-12-30; `outranks` 2026-12-31) ──────────────────────────

/**
 * One pane theme file (`GET /definitions/agent/:name/theme`, each 200 item of `POST /sprites/themes`).
 * `outranks` is required: a file whose outranks is unknown must not read as `[]`, which a client
 * takes as "replaces nothing else" (ADR-002). `icon.source` is registry-owned and parsed as a string.
 */
export const paneThemeFileSchema = z.object({
  themeId: z.string(),
  fileName: z.string(),
  binds: z.union([z.object({ name: z.string() }), z.object({ profile: z.string() })]),
  icon: z.object({ source: z.string(), spriteId: z.string(), version: z.number().int() }),
  startedFrom: z.string().nullable(),
  org: z.object({ slug: z.string(), platform: z.boolean() }),
  notes: z.array(z.object({ at: z.string(), detail: z.string() })),
  outranks: z.array(z.string()),
  content: z.string(),
});

/** A 200 result of `POST /sprites/themes`: it carries a theme. */
export const paneThemeOkItemSchema = z.object({ status: z.literal(200), theme: paneThemeFileSchema });

/** Any other result of `POST /sprites/themes`: it carries its error. */
export const paneThemeErrorItemSchema = z.object({
  status: z.number().int().refine((s) => s !== 200, 'a 200 result carries a theme'),
  error: z.object({ code: z.string(), message: z.string(), details: z.unknown().optional() }),
});

/** One result of `POST /sprites/themes`: a 200 carries a theme, anything else its error. */
export const paneThemeResultSchema = z.union([paneThemeOkItemSchema, paneThemeErrorItemSchema]);

/** `POST /sprites/themes`'s payload. */
export const paneThemeBatchResponseSchema = z.object({ results: z.array(paneThemeResultSchema) });

/**
 * The batch's outer shape only: each result as an object with an integer `status`. The operation
 * then checks each result against the shape its status selects, so drift names its item and field.
 */
export const paneThemeBatchShapeSchema = z.object({
  results: z.array(z.object({ status: z.number().int() }).passthrough()),
});
