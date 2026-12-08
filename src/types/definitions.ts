/**
 * Definition entity types for the Registry SDK
 */

import type {
  AgentType,
  ChangeType,
  DefinitionStatus,
  DefinitionType,
  Domain,
  SortField,
  SortOrder,
  SubscriptionTier,
  Tier,
  Visibility,
} from './enums.js';
import type { RenderClosure } from './responses.js';

// ── Definition Reference ─────────────────────────────────────

/**
 * Compact reference to a specific definition version.
 *
 * Reduces the (type, name, version) ceremony when passing definition
 * identifiers between functions. Destructure with spread:
 *
 * ```ts
 * const ref: DefinitionRef = { type: 'agent', name: 'code-validator', version: '1.0.0' };
 * const def = await client.definitions.get(ref.type, ref.name, ref.version);
 * ```
 */
export interface DefinitionRef {
  type: DefinitionType;
  name: string;
  version: string;
}

// ── Safety Analysis Types ────────────────────────────────────

export type SignalSeverity = 'medium' | 'high';
export type RiskLevel = 'none' | 'medium' | 'high';

export interface SafetySignal {
  id: string;
  severity: SignalSeverity;
  title: string;
  detail: string;
  location?: string;
}

export interface DefinitionCapabilities {
  tools: string[];
  preflightCommands: number;
  maxTokens?: number;
  temperature?: number;
  agentType?: string;
}

export interface SyncScanResult {
  version: string;
  scannedAt: string;
  capabilities: DefinitionCapabilities;
  signals: SafetySignal[];
  riskLevel: RiskLevel;
}

export interface DeepFinding {
  id: string;
  severity: SignalSeverity;
  confidence: number;
  title: string;
  detail: string;
  category: 'injection' | 'exfiltration' | 'escalation' | 'resource' | 'dependency' | 'behavioral';
  location?: string;
}

/**
 * Deep-analysis outcome status. Mirrors the sync-side ScanStatus discipline so a
 * failed/unparseable agent run is distinguishable from a genuine clean verdict.
 *
 * - 'analyzed' — the bridge agent ran and produced a parseable verdict.
 * - 'error' — output missing/unparseable/schema-invalid; an empty `findings` and
 *   `riskLevel: 'none'` do NOT mean the definition is clean.
 *
 * Absent on legacy rows — treat as 'analyzed'.
 */
export type DeepAnalysisOutcomeStatus = 'analyzed' | 'error';

/**
 * Why a deep analysis run errored. The vocabulary is owned by the server and
 * grows as the worker learns to distinguish new failure shapes — the values
 * listed here are the ones known to this SDK version, and the trailing
 * `(string & {})` arm admits reasons published after it. Treat unknown values
 * as display text; never branch on reason identity for safety decisions
 * (branch on {@link DeepAnalysisOutcomeStatus} instead).
 *
 * Known values: `no_output`, `no_json`, `parse_error`, `invalid_schema`,
 * `inconsistent_verdict`, `unrepresentable_findings` (the agent's verdict
 * rested on findings the persisted vocabulary could not hold — registry-api
 * ADR-013), `timeout`.
 */
export type DeepAnalysisErrorReason =
  | 'no_output'
  | 'no_json'
  | 'parse_error'
  | 'invalid_schema'
  | 'inconsistent_verdict'
  | 'unrepresentable_findings'
  | 'timeout'
  | (string & {});

export interface DeepAnalysisResult {
  version: string;
  analyzedAt: string;
  findings: DeepFinding[];
  riskLevel: RiskLevel;
  /**
   * Outcome of the deep analysis run. Absent on legacy rows — treat as
   * 'analyzed'. When 'error', an empty `findings` / `riskLevel: 'none'` is NOT a
   * safety judgment; consumers must check status before treating deep as clean.
   */
  status?: DeepAnalysisOutcomeStatus;
  errorReason?: DeepAnalysisErrorReason;
  /**
   * Findings the agent emitted that the persisted vocabulary could not hold,
   * counted by drop reason. Present only when at least one finding was
   * dropped; absent on legacy rows and on fully-representable analyses.
   * `invalidCategory` counts findings whose category the six-value enum can't
   * hold; `invalidSeverity` the same for the two-tier severity vocabulary;
   * `malformed` is shape junk. The axis counters are independent — a finding
   * invalid on both axes increments both — so their sum may exceed `total`,
   * which counts each dropped finding exactly once.
   */
  droppedFindings?: {
    total: number;
    invalidCategory: number;
    invalidSeverity: number;
    malformed: number;
  };
}

/**
 * Sync-scan outcome status.
 *
 * - 'complete' — scanner ran end-to-end; signals reflect actual evidence.
 * - 'failed' — scanner aborted (parse error, timeout, internal). The absence of
 *   signals does NOT imply the definition is safe.
 *
 * Absent on legacy rows (pre-A2) — treat as 'complete'.
 */
export type ScanStatus = 'complete' | 'failed';

export type ScanFailedReason = 'parse_error' | 'timeout' | 'internal';

export interface RiskProfile {
  sync: SyncScanResult;
  deep: DeepAnalysisResult | null;
  aggregateRiskLevel: RiskLevel;
  lastUpdated: string;
  /**
   * Sync scan outcome. Absent on legacy rows — treat as 'complete'. When
   * 'failed', `aggregateRiskLevel: 'none'` does NOT mean the definition is
   * clean; it means the scan could not determine. Consumers must gate on this
   * (see {@link isVerdictTrustworthy}) before rendering a verdict.
   */
  scanStatus?: ScanStatus;
  scanFailedReason?: ScanFailedReason;
}

/**
 * Whether a risk profile's verdict can be trusted as a safety judgment.
 *
 * Returns false when analysis did not complete on some layer — a failed sync
 * scan (`scanStatus: 'failed'`), an errored deep analysis
 * (`deep.status: 'error'`), or an absent/null profile (never scanned). When
 * this is false, `aggregateRiskLevel` is a sentinel, not a verdict — consumers
 * MUST NOT read 'none' as "clean" and should surface a "scan incomplete /
 * could not determine" state instead.
 *
 * Deep dimension: `deep.status: 'error'` is written only when the deep agent
 * ran and its output failed extraction. A skipped (private) or not-yet-analyzed
 * definition has `deep: null`, which stays trustworthy — only the explicit
 * error state flips trust, so freshly published definitions awaiting the async
 * worker are not falsely marked untrusted.
 *
 * This is the consumer-side mirror of the registry-api predicate of the same
 * name (deep-aware since the ADR-010 2026-07-10 revision); centralizing it here
 * stops the CLI and every other SDK consumer from re-implementing the sentinel
 * checks and drifting.
 * @param profile - Risk profile returned by the API, or nullish when no scan exists.
 * @returns `true` only when a profile exists and no completed analysis layer reports a failure.
 */
export function isVerdictTrustworthy(profile: RiskProfile | null | undefined): boolean {
  return profile != null
    && profile.scanStatus !== 'failed'
    && profile.deep?.status !== 'error';
}

// ── Provenance Types ──────────────────────────────────────────

export type AuthorshipType = 'human' | 'agent' | 'collaborative' | 'automated';
export type ContributorRole = 'author' | 'optimizer' | 'reviewer' | 'editor' | 'publisher';
export type ActorType = 'human' | 'agent';

export interface Contributor {
  id: string;
  role: ContributorRole;
  type: ActorType;
  name?: string;
  agentName?: string;
  contributedAt?: string;
}

export interface Provenance {
  authorshipType: AuthorshipType;
  contributors: Contributor[];
  dialecticRounds?: number;
  optimizationRunId?: string;
}

/**
 * Full definition entity returned from the API
 */
export interface Definition {
  id: string;
  type: DefinitionType;
  name: string;
  version: string;
  status: DefinitionStatus;
  /** Raw YAML source in UDL format (ADL/CDL/WDL/PDL). Null when content-gated. */
  yaml?: string | null;
  /** SHA-256 hash of the YAML content — used for change detection */
  hash: string;
  displayName: string;
  description: string;
  domain: Domain;
  subdomain?: string | null;
  agentType?: AgentType | null;
  author?: string | null;
  provenance?: Provenance | null;
  tags?: string[] | null;
  authorId: string;
  /** Org that owns this definition */
  orgId?: string | null;
  /** Org-scoped namespace (e.g., @ulu-labs/code-validator). Null if no org context. */
  namespace?: string | null;
  tier: Tier;
  /** Minimum subscription tier required to access content */
  minSubscription?: SubscriptionTier | null;
  /** True when content was stripped by content gating (yaml/runtimeMd will be null) */
  proRestricted?: boolean;
  visibility: Visibility;
  /** Rendered markdown output from the UDL translator. Null when content-gated. */
  runtimeMd?: string | null;
  /** SHA-256 hash of the rendered prompt content — distinct from yaml hash */
  promptHash?: string | null;
  /** UDL translator version used to render this definition (e.g., '4.1.0') */
  translatorVersion?: string | null;
  /** ADL/CDL/WDL/PDL schema version the YAML conforms to (e.g., 'v1.13.0') */
  schemaVersion?: string | null;
  /** Normalized definition in runtime-ready shape (present when ?normalize=true) */
  normalized?: Record<string, unknown> | null;
  /** Error message if normalization failed (present when normalized is null) */
  normalizationError?: string;
  executionCount: number;
  uniqueExecutionCount: number;
  forkCount: number;
  starCount: number;
  /** UUID of the source definition this was forked from. Null if original. */
  forkedFromId?: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string | null;
  deprecatedAt?: string | null;
  /** Safety analysis results — null when not yet analyzed */
  riskProfile?: RiskProfile | null;
  /**
   * The closure qualifier of this row's live render (`runtimeMd`), as stored (registry-api ADL
   * v1.20 P0c). `null` when the row was rendered before P0c or has no render.
   */
  closure?: RenderClosure | null;
}

/**
 * Lightweight definition for list responses
 */
export interface DefinitionListItem {
  /** Numeric FULLTEXT relevance, present only for actual text matches. */
  relevance?: number;
  id: string;
  type: DefinitionType;
  name: string;
  version: string;
  status: DefinitionStatus;
  displayName: string;
  description: string;
  domain: Domain;
  agentType?: AgentType | null;
  authorId: string;
  orgId?: string | null;
  /** `@org/name` — which org's row this is (lists mix orgs; see the orgSlug notes). */
  namespace?: string | null;
  tier: Tier;
  /** Minimum subscription tier required to access content */
  minSubscription?: SubscriptionTier | null;
  /** True when content was stripped by content gating */
  proRestricted?: boolean;
  visibility: Visibility;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string | null;
  executionCount: number;
  uniqueExecutionCount: number;
  forkCount: number;
  starCount: number;
  authorshipType?: AuthorshipType | null;
  /**
   * Aggregate risk level, denormalized from the version's risk_profile at
   * write time. Absent/null = no profile yet (pending — never clean). Gate on
   * {@link isListVerdictTrustworthy} before rendering: 'none' beside
   * `scanStatus: 'failed'` is a sentinel, not a clean verdict (P6).
   */
  riskLevel?: RiskLevel | null;
  /** Sync scan outcome at the list grain; null/absent on legacy rows (treat as complete when riskLevel is present). */
  scanStatus?: ScanStatus | null;
  /** Deep analysis outcome at the list grain: 'analyzed'/'error' only — deep pending/skipped is represented by null. */
  deepStatus?: DeepAnalysisOutcomeStatus | null;
  /**
   * Whether the risk verdict predates the registry's current analyzer
   * (detector set). Server-computed at read time: `null` = never scanned,
   * `true` = verdict is stale (scanned under a superseded analyzer; the
   * registry demotes such rows in search ordering), `false` = current.
   *
   * INFORMATIONAL ONLY — deliberately NOT consulted by
   * {@link isListVerdictTrustworthy}: completion-trust and currency are
   * separate dimensions (a stale verdict is still a real verdict). Render it
   * as a disclosure ("verdict may be outdated"), never as an un-trust signal.
   */
  analyzerStale?: boolean | null;
  /**
   * The agent's `agent.interface.epistemic_nature`, read from its stored YAML at request time.
   * Present only on agent rows, and only when the list was requested with
   * `include: ['epistemicNature']`; absent otherwise. `null` = the YAML has no such block (or does
   * not parse). Each key appears only when its YAML value is a string. Values are not an enum.
   * Since registry-api 2026-12-08 (V1 shape `2026-12-08`); an older server omits it.
   */
  epistemicNature?: DefinitionListEpistemicNature | null;
}

/** {@link DefinitionListItem.epistemicNature}: plain strings, as the YAML carries them. */
export interface DefinitionListEpistemicNature {
  verifiability?: string;
  determinism?: string;
  claim_type?: string;
}

/** Derived per-row fields a definition list can carry; see {@link ListDefinitionsQuery.include}. */
export type ListDefinitionsInclude = 'epistemicNature';

/** Every accepted {@link ListDefinitionsInclude}; `definitions.list` refuses any other value. */
export const LIST_DEFINITIONS_INCLUDES: readonly ListDefinitionsInclude[] = ['epistemicNature'];

/**
 * List-grain twin of {@link isVerdictTrustworthy}, operating on the flattened
 * scalar triple carried by {@link DefinitionListItem} instead of the full
 * profile. Same P6 discipline: an absent triple is NOT trustworthy (pending,
 * never clean); a failed sync scan or errored deep analysis makes
 * `riskLevel: 'none'` a sentinel, not a verdict. As with the profile
 * predicate, absent statuses beside a present riskLevel are legacy rows and
 * treated as complete. Mirrors the registry frontend's predicate of the same
 * name — centralized here so CLI/MCP list consumers don't re-derive it.
 *
 * Deliberately does NOT consult {@link DefinitionListItem.analyzerStale}:
 * staleness is informational, not an un-trust signal. Note the registry's
 * server-side SEARCH ordering demotes on a fourth dimension (analyzer
 * currency) this predicate does not carry — do not use this predicate to
 * re-order a server-ordered search page.
 */
export function isListVerdictTrustworthy(item: {
  riskLevel?: RiskLevel | null;
  scanStatus?: ScanStatus | null;
  deepStatus?: DeepAnalysisOutcomeStatus | null;
}): boolean {
  return item.riskLevel != null
    && item.scanStatus !== 'failed'
    && item.deepStatus !== 'error';
}

/**
 * Query parameters for listing definitions
 */
export interface ListDefinitionsQuery {
  type?: DefinitionType;
  status?: DefinitionStatus;
  agentType?: AgentType;
  domain?: Domain;
  tier?: Tier;
  visibility?: Visibility;
  authorId?: string;
  /** Legacy keyword search; tags are a separate OR-any filter. */
  search?: string;
  /** Literal identifier, trimmed and lowercased; implies exact matching. */
  name?: string;
  match?: 'exact' | 'prefix' | 'text';
  tag?: string | string[];
  /** Filter by fork status: true = only forks, false = only originals */
  isFork?: boolean;
  /** Filter by authorship type */
  authorshipType?: AuthorshipType;
  limit?: number;
  offset?: number;
  sortBy?: SortField;
  sortOrder?: SortOrder;
  /**
   * Derived per-row fields, off by default. `'epistemicNature'` adds
   * {@link DefinitionListItem.epistemicNature} to each agent row, at the cost of one extra read per
   * page on the server. Sent in repeat form (`include=epistemicNature`). Needs registry-api
   * 2026-12-08 or later: an older server answers 400 (its list query is strict).
   */
  include?: ListDefinitionsInclude[];
}

/**
 * Options for getting a single definition
 */
export interface GetDefinitionOptions {
  includeRuntime?: boolean;
  includeYaml?: boolean;
  includeRefs?: boolean;
  /** Request server-side normalization (authoring→runtime structural transform). */
  normalize?: boolean;
}

/**
 * Request body for creating a new definition
 */
export interface CreateDefinitionBody {
  /** Raw YAML content in UDL format (ADL/CDL/WDL/PDL). Maximum 150KB. */
  yaml: string;
  visibility?: Visibility;
  provenance?: Provenance;
}

/**
 * Request body for updating a draft definition
 */
export interface UpdateDefinitionBody {
  yaml?: string;
  visibility?: Visibility;
  displayName?: string;
  description?: string;
  domain?: Domain;
  subdomain?: string;
  agentType?: AgentType;
  tags?: string[];
  changeSummary?: string;
  changeType?: ChangeType;
  provenance?: Provenance;
  tier?: Tier;
  /**
   * `minSubscription` was removed here on 2026-08-05 (NEX-01). The registry no
   * longer accepts it on an update — the field is inert metadata, frozen at
   * `free` by migration 043 at the 2026-06-10 pricing pivot. It remains on
   * `Definition` and `DefinitionListItem`, which are read shapes and unchanged.
   *
   * It was removed rather than left in place because the API silently strips it:
   * a caller could set it, get a 200, and see nothing change. A type that admits
   * a field the server ignores is the same defect one layer up.
   */
}

/**
 * Request body for deprecating a published definition
 */
export interface DeprecateDefinitionBody {
  reason: string;
  successor?: string;
}

/**
 * Non-fatal notice returned with a successful publish: the definition IS published.
 *
 * **A translation failure is not a warning.** Since registry-api 0.51.1 (2026-06-17) a publish whose
 * translation fails is refused with 422 and nothing is published; `TRANSLATION_FAILED` and
 * `TRANSLATION_ERROR` are no longer emitted (corrected in 0.64.0; this doc said they were the most
 * consequential warnings). Preview's `publish.translationError` reports that refusal in advance.
 *
 * These are NOT the same list as preview's `publish.warnings`, which are validation diagnostics.
 * A publish never returns validation warnings here.
 *
 * @remarks Codes registry-api emits (more may be added without bumping major):
 * - a dependency code (`DEPENDENCY_*`) — a `recommends` reference did not resolve; the message
 *   reads "Definition published, but …".
 * - `UNRESOLVED_AGENT` — a command's invoked agent did not resolve; its sections are absent.
 * - `SAFETY_SCAN_FAILED` / `SAFETY_SCAN_INCOMPLETE` — the sync safety scan failed or did not finish.
 * - `SAFETY_PROFILE_PERSIST_FAILED` — the scan succeeded but persisting it failed.
 * - `SAFETY_GATE_ENFORCEMENT` — a safety-gate notice.
 * - `DEEP_ANALYSIS_ENQUEUE_FAILED` — background deep-safety queue unavailable.
 */
export interface PublishWarning {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

/**
 * Result of a publish operation.
 *
 * `warnings` is always present, possibly empty. The previous return type
 * (`Definition` directly) is replaced — see CHANGELOG 0.29.0 for migration notes.
 */
export interface PublishResult {
  definition: Definition;
  warnings: PublishWarning[];
}
