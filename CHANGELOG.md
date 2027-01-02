# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.70.0] - 2027-01-01

### Added

- **`client.sprites.theme(name, { org?, version? })` and `client.sprites.themes(items)`**: a published agent icon as an agent-pane theme file, from the registry API's `GET /definitions/agent/:name/theme` (and its `@org/name` form) and `POST /sprites/themes`, live since 2026-12-30. `org` is the first `RegistryClient` method option that addresses another org's definition: it reaches the `@org/name` route, or the batch item's `org`. It is not the `X-Org-Slug` header, which scopes a member's reads and is refused from a non-member, and neither read sends that header. Only agents have theme files, so the SDK sends `type: 'agent'` itself. Both are reads and never send `X-Org-Slug`. The batch answers one result per item, in order, an item the registry refused carrying its own error as data, with control characters stripped from its message and details and sensitive keys redacted; it sends up to the registry's 100 items (`MAX_THEME_BATCH`, exported from `/config`, so a caller can split a longer list), and an empty list answers `[]` with no request. `ulu sprites pull` is the first consumer (sprite studio SS7-2b).
- Types `PaneThemeFile`, `PaneThemeBinds`, `PaneThemeIconSource`, `PaneThemeOptions`, `PaneThemeItem`, `PaneThemeItemError`, `PaneThemeResult`, and the schemas `paneThemeFileSchema`, `paneThemeOkItemSchema`, `paneThemeErrorItemSchema`, `paneThemeResultSchema`, `paneThemeBatchResponseSchema`, `paneThemeBatchShapeSchema`.

**`outranks` is required.** A theme 200 without it (a registry API from 2026-12-30, before it gained the field the next day) fails as `ResponseValidationError` rather than reading as `[]`, because a client reads `[]` as "nothing to warn about" (the list itself is the registry's estimate; see the README). `icon.source` is parsed as a string, so a source the registry adds later does not throw. A batch whose result count differs from its item count also fails as `ResponseValidationError`, since results are matched to items by position, and so does one drifted result: each result is checked against the shape its own `status` selects, so the error names `results.i`, the field and the item's name.

**Four rules differ from the rest of the SDK, on purpose** (the second ruled 2027-01-01, with `org` kept as the way to name another org's agent: once qualified names are accepted, one whose org disagrees with `org` will be refused). (1) `version: 'latest'` is sent as `@latest` (the path) or `version: 'latest'` (the item), not dropped: the registry reads it as the public head and an omitted version as the head. Since the file is drawn from the lineage either way, the two differ only for an agent whose every version is archived (200 without a version, 404 with `'latest'`); a version never pins the file. (2) The registry judges the values. Name, org, version and the batch size are sent as given, not checked against `validateDefinitionName` or a copy of the registry's rules, and a bad one is the registry's 400 `VALIDATION_ERROR`, whose `details` name the field (`items.1.name`). A copy would drift: `validateDefinitionName` had (it refuses a trailing hyphen and names over 100 characters, both publishable, and allows a leading digit, which the registry refuses). The SDK refuses first only what the registry cannot see: keys (3), a value that is not a string, and on the single read what would change the path (an empty value, a `/`, an `@` in the name). (3) An option or batch item key the reads do not take is refused, inherited keys included, so a mistyped `orgSlug` cannot read the bare name's agent. (4) `themes()` is a POST that reads, so it passes `retryMutations` and is retried on 429, 502-504 and network errors like a GET.

### Fixed

- **Docs:** the README gave `'RATE_LIMIT_ERROR'` as an example error `code`, which nothing emits. The registry API sends `RATE_LIMIT_EXCEEDED` and the SDK passes it through; `RATE_LIMITED` is the SDK's own value when a 429 carries no code. Code that compares `error.code` with the old string never matched.
- **Docs and TSDoc:** the `forDelegation` example pointed `baseUrl` at `http://127.0.0.1:3001/api/v1/registry`. The `/registry` segment exists only on the public URL, where the reverse proxy strips it; a registry API reached directly serves `/api/v1`. The development defaults were already right.
- **Docs:** the README said every call before `login()` fails with `UnauthorizedError`, although public reads work unauthenticated; that `isAuthenticated()` checks credentials are valid, although it never asks the server; and that the auth URL defaults to production, without the `NODE_ENV=development` exception.
- **Docs:** the render pin example fetched `'latest'` but built the key from a hard-coded version. A render response carries no version, so the example now resolves it with `definitions.get()` and renders that version.
- **Docs:** `definitions.get()` options gain the missing `normalize` row; examples declare or import the symbols they use; stale sample values (ADL schema version, a model the registry no longer serves, with rates that were not its own) are replaced; the table of contents matches the headings.
- **The no-credentials warning from `createClientFromEnvironment()` no longer says private reads fail with `UnauthorizedError`.** 0.69.0's entry said "writes and private reads fail with `UnauthorizedError`"; an anonymous read of a private definition answers `NotFoundError`, because the registry treats a definition the caller cannot see as absent. Writes still fail with `UnauthorizedError`. Only the message text changed.

## [0.69.0] - 2026-12-25

### Added

- **`namespace` and `claimed` on fork and dependency rows.** `forks.list()`, `dependencies.get()` (the tree and `flat`) and `dependencies.getDependents()` now return whose definition each row names (`@org/name`) and whether the bare name is known to reach it. The registry API has sent both since 2026-12-23; the SDK's response schemas dropped them, so a caller could not tell two orgs' definitions of one name apart. Both are optional: `undefined` from an older API means unknown, not `false`.
- **`ForkListDefinition`** type: the fork summary plus those two fields, now the type of `ForkEntry.definition`. `ForkSummary`, used by fork creation and lineage, is unchanged, because those routes do not send the fields.

### Changed

- **`ResponseValidationError` messages name the first drifted field.** They read `Registry API response failed schema validation: definitions.list at items.0.id: <zod message> (2 issues)` instead of stopping at the operation name. The text before ` at ` is unchanged, so prefix matching still works. Every issue is still on `.zodError` and `details.issues`.
- **The no-credentials warning from `createClientFromEnvironment()` no longer says every request fails.** It now says requests are unauthenticated: public reads work, while writes and private reads fail with `UnauthorizedError`.
- `package.json` `exports` list the `types` condition before `import` in every entry. Resolution under `nodenext` is unchanged; this is the order TypeScript recommends.

### Fixed

- **Docs:** the `list()` `tier` filter was described as "subscription tier". It filters on authorship provenance (`user`/`org`/`pro`), and `'pro'` exists in both enums, so `tier: 'pro'` type-checks and returns UluOps-curated definitions, not paid-plan content.
- **Docs:** the YAML error-handling recipe caught `PayloadTooLargeError` for YAML over 150KB. The SDK refuses that before sending, as `ClientRefusedError`, which the recipe routed to its "malformed request" branch. The recipe now checks `isClientRefusedError` first, and the logging recipe no longer reports an unsent refusal as a server 400.
- **Docs and types:** `passRate`, `avgPassRate` and `passRateDelta` are fractions (0–1). The analytics examples printed them with a `%` sign, so they were off by 100x. The registry API also rounds `avgPassRate` and `passRateDelta` to one decimal place, which the TSDoc now states.
- **Docs:** the error-class table gains `UnsupportedDiffContractError`, `UnsupportedQualityContractError` and `UnsupportedDefinitionSearchContractError`, and says `statusCode` is 400 on `ClientRefusedError` although nothing was sent.
- **Docs:** README links to `docs/` (not in the published package) now use the GitHub URL.

### Documentation

The README was reorganised for skimming: the preview `publisher`-role requirement and the render hash-pinning rule now lead their sections; the delegation root moved to Advanced Usage; repeated text in the safety, diff, retry and browser sections was cut.

## [0.68.0] - 2026-12-14

**Action for typed consumers:** `getAuthType()` can now return `'service_credential'`. An exhaustive `switch` over its result needs a case for it (the type is exported as `ConcreteAuthType`).

### Added
- **`RegistryClient.forDelegation({ baseUrl, serviceCredential, accessToken, forwardedFor, orgSlug? })`**, for the remote MCP host acting for one user. Every request carries `Authorization: Bearer ulsvc_…`, `X-Ulu-Access-Token: uloa_…` and, when given, `X-Forwarded-For`, to `baseUrl`.
  - **Org:** `orgSlug` is sent as `X-Org-Slug` on definition writes only, as on any client (a fixed org header on reads would hide public definitions). A present but empty or non-string `orgSlug` (`''`, `null`, `false`) throws instead of sending the write with no org.
  - **`baseUrl` is required**, in the type and at runtime, and is also the auth base URL, so no production URL is configured on the client.
  - **Options:** also `timeout`, `retries`, `debug`, `onSecurityEvent`; anything else throws `ClientRefusedError`. Construction does no I/O and clients share no state: build one per call.
  - **Fixed credentials:** `login()` throws `ClientRefusedError` on a delegation client.
- **`RegistryDelegationOptions`** and **`ConcreteAuthType`** types; **`serviceCredential` and `accessToken`** on the low-level `HttpClientConfig` (`RegistryHttpClient`), passed to sdk-core.
- **`createClientFromEnvironment()` warns when it finds no credentials**, naming where it looked and https://app.uluops.ai for a key. Before, the first request failed with an `UnauthorizedError` that named the env var but not where a key comes from.

### Changed
- **`getAuthType()` returns `ConcreteAuthType | null`**, adding `'service_credential'`. Type-level breaking for an exhaustive `switch` over `'api_key' | 'session'`; released as a minor because no runtime value changes for existing clients.
- **`login()` on an API-key client throws `ClientRefusedError`** (same message) instead of a plain `Error`, so both login refusals carry one signal. `catch (e: Error)` and message matches are unaffected; `isClientRefusedError(e)` now matches it.
- **The `RegistryClient` constructor refuses `serviceCredential` and `accessToken`** with `ClientRefusedError` naming `forDelegation`. Before, it would have dropped them silently (the constructor copies named fields only) and built an unauthenticated client.
- **An empty `ULUOPS_ORG_SLUG` counts as unset** in `createClientFromEnvironment()`. Behaviour is unchanged (an empty value already sent no header); the rule is now stated instead of falling out of a truthy check.
- **`@uluops/sdk-core` 0.24.0 → 0.25.0** (exact pin).
- **Docs:** `retries` is documented as what it has always been, total attempts with the first try included (it was described as a retry count, so `retries: 1` read as one retry and meant none). The env table states the org-header rule as definition writes only, not "non-GET requests". The sections that followed `## License` moved into Versions, Users and Analytics; the browser CORS caveat is now in Quick Start; Automatic Retries comes before the hand-rolled retry example.

### Why
- Design record: mcp-uluops-ai spec §6.2 (R1, R19, M4, R7-H2, R13), checklist P1b-1..P1b-3; reviews tracker `-uluops-sdk-core` runs #15 and #17.
- The options are read once (a snapshot) and only allowlisted fields are copied, the hardening ops-sdk 8.2.0 took in its review: a getter or Proxy on the caller's options could otherwise make validation and construction see different values.
- `RegistryHttpClient` checks and sends the org only when truthy, so the empty-`orgSlug` refusal sits in `forDelegation`, where a per-call org decides which org a write lands in.

## [0.67.0] - 2026-12-14

### Added
- **`forwardedFor` on `RegistryClient`** (mcp-uluops-ai spec §6.2, checklist P1a-0-1). The end user's IPv4 address, sent as `X-Forwarded-For` on every request the client makes, the `login()` call included. It is for a server that calls the registry on a user's behalf (the remote MCP), so per-IP limits and audit see the user, not the server. The API trusts the header only from a proxy it is configured to trust. sdk-core 0.24.0 validates it with `net.isIPv4`: a dotted quad only, no IPv6, no list, no whitespace. Anything else throws `ClientRefusedError` at construction. A per-request `X-Forwarded-For` header was already refused (0.66.0, sdk-core 0.24.0); this field is now the only way to send one.

### Fixed
- **`createClientFromEnvironment()` dropped `onSecurityEvent`, `onRetry`, `onRateLimitApproaching` and `rateLimitThreshold`.** It copied the config field by field and those four were never in the list, so a client built this way never called them; nothing warned. It now spreads the caller's config and overrides only the fields it resolves, so a field added later reaches the client too.

### Not changed
- **No `forDelegation` yet.** The spec's `RegistryClient.forDelegation({ baseUrl, serviceCredential, accessToken, forwardedFor, orgSlug? })` needs the platform's delegated-credential support and ships with P1b.

## [0.66.0] - 2026-12-13

### Changed
- **`@uluops/sdk-core` 0.23.0 → 0.24.0** (exact pin). What reaches this SDK's callers:
  - **sdk-core's refusals before sending are `ClientRefusedError`** (code `CLIENT_REFUSED`, a `ValidationError` subclass, no `requestId`). A malformed base URL at construction threw a plain `Error` and now throws it; a malformed API key threw `ValidationError` with code `VALIDATION_ERROR` and now has code `CLIENT_REFUSED` (still `isValidationError`).
  - **Every argument check this SDK makes before sending is `ClientRefusedError` too**: definition type, name (pattern, length, qualified form), version, reference, UUID, YAML size, short strings (render `target`/`model`, `orgSlug`), `limit`/`offset`, `include`, `match`, name/search on `definitions.list`, empty id/provider/alias, `compare()` outside 2-5 versions, more than 100 user ids, and `versions.diff`'s `diffContract`/`format`. A `diffContract` other than `combined-v1` threw `UnsupportedDiffContractError`, the class that also means "the server lacks the contract"; it is now a `ClientRefusedError`, and `UnsupportedDiffContractError` keeps only the server meaning. They threw `ValidationError` with code `VALIDATION_ERROR`, the same shape as an API 400. Class ancestry, `statusCode` 400 and messages are unchanged; **`code` becomes `CLIENT_REFUSED` and `name` `ClientRefusedError`**, so a check of `code === 'VALIDATION_ERROR'` or `name === 'ValidationError'` on those refusals stops matching. A 400 from the API is still a plain `ValidationError`.
  - **A path segment of `.` or `..` is refused before sending.** `encodeURIComponent('..')` is `..`, which URL normalization resolved, so such an argument used to reach a different endpoint one segment up. A malformed %-escape in a path is refused too.
  - **`timeout` must be greater than 0 and at most 2147483647** (`MAX_TIMEOUT_MS`). Values outside that, and `NaN` or `Infinity`, made every request time out at once; they now throw at construction.
  - **A caller-supplied `X-Forwarded-For` header is refused.** This SDK does not expose sdk-core's `forwardedFor` option yet, so a registry-sdk caller cannot send the header for now. Bare `ulr_` / `uloa_` / `ulor_` / `ulsvc_` tokens are redacted in sanitized output.

### Added
- **`ClientRefusedError`, `isClientRefusedError`** re-exported from `@uluops/registry-sdk/errors`, and **`MAX_TIMEOUT_MS`** from the config constants.

## [0.65.0] - 2026-12-08

### Added
- **`definitions.list({ include: ['epistemicNature'] })` and `DefinitionListItem.epistemicNature`**
  (tier-rate-limits D-regsdk-rah; registry-api `0bf264b`, V1 shape `2026-12-08`). Each agent row
  then carries `{ verifiability?, determinism?, claim_type? } | null`, read by the registry from
  the agent's YAML. rah-service's registry loader uses it to read the agent corpus in two list
  requests instead of one `get` per agent.
  - **The fields are `z.string()`, not enums,** so a value the registry adds later never fails the
    whole list parse. `null` = the agent's YAML has no block.
  - **0.64.5 and earlier drop the field** even when the server sends it: the list item schema
    strips undeclared keys (ADR-002).
  - **`include`** is sent in repeat form. Any value other than `'epistemicNature'` throws
    `ValidationError` before a request; a registry older than 2026-12-08 answers 400 to it.
  - New exports: `DefinitionListEpistemicNature`, `ListDefinitionsInclude`,
    `LIST_DEFINITIONS_INCLUDES`.
  - Tested on payloads captured from the deployed route (`test/fixtures/wire/definitions-list-*.json`).

## [0.64.5] - 2026-11-30

### Changed
- **`@uluops/sdk-core` 0.22.0 → 0.23.0** (exact pin). No registry-sdk surface changes: 0.23.0 adds a `previousVersion` option to `describeRegistryArtifact` (registry versions as revisions) and documents the registry host as an identity, all in the `/artifacts` subpath this package does not import. The pin moves so `@uluops/core` 0.60.2 and registry-api keep ONE sdk-core in their tree.

## [0.64.4] - 2026-11-30

### Changed
- **`@uluops/sdk-core` 0.21.0 → 0.22.0** (exact pin). No registry-sdk surface changes: 0.22.0 changes only `describeRegistryArtifact` in the `@uluops/sdk-core/artifacts` subpath (it now takes `org`, and its host defaults to `registry.uluops.ai` with a `ULUOPS_REGISTRY_HOST` override), and this package does not import that subpath. The pin moves so `@uluops/core` 0.60.1 and registry-api, which take sdk-core 0.22.0, keep ONE sdk-core in their tree (the `instanceof` guards, as for 0.64.3).

## [0.64.3] - 2026-11-26

### Changed
- **`@uluops/sdk-core` 0.20.0 → 0.21.0** (exact pin). No registry-sdk surface changes: 0.21.0 only adds the `@uluops/sdk-core/artifacts` subpath, which this package does not import (it reads `/config`, `/config/constants`, `/errors`, `/http` and the root's `RateLimitInfo` type). The pin moves so a consumer that takes sdk-core 0.21.0 for artifacts (`@uluops/core` 0.60.0, `@uluops/cli` 0.48.0) keeps ONE sdk-core in its tree: sdk-core's error guards (`isSdkApiError`) are `instanceof` checks, so a second copy would let an API error thrown here fail every guard the consumer applies.

## [0.64.2] - 2026-11-08

### Changed

- **`@uluops/sdk-core` 0.19.0 → 0.20.0** (exact pin). No registry-sdk surface changes: the package re-exports only the `RateLimitInfo` type from sdk-core, and none of the 0.20.0 deltas (the `invalid` decision category in `/decisions`, `retry({ maxRetries: 0 })`, the longer `Invalid baseUrl` message) is reached from registry-sdk's source (census 2026-11-08: `grep -rnE "\bretry\(|maxRetries|Invalid baseUrl" src` → no hits). The `Invalid baseUrl` text a caller can see when constructing a client with a malformed URL now ends `(expected an absolute URL such as …)`; `/Invalid baseUrl/` still matches.
- **Why:** `@uluops/core`, `@uluops/registry-mcp` and `@uluops/cli` move to sdk-core 0.20.0. While registry-sdk pinned 0.19.0 exactly, npm nested a second sdk-core under it in each consumer: two `SdkApiError` class identities in one process, so an `instanceof` guard misses errors raised inside registry-sdk. This release exists so those consumers resolve one copy.

## [0.64.1] - 2026-10-25

### Fixed

- **Ids the server stores no longer fail to parse.** All 13 `z.string().uuid()` sites are `z.guid()`: `definitionSchema` (`id`, `forkedFromId`), `definitionListItemSchema`, `versionListItemSchema`, `forkSchema`, `forkSummarySchema` (`id`, `authorId`), the dependency node, flat-dependency and dependent schemas, and `recordExecutionResultSchema`. zod 4's `.uuid()` requires an RFC version nibble (1-8) and variant; zod 3's, and zod 4's `z.guid()`, accept any 8-4-4-4-12 hex. The production census of 2026-10-25 found stored ids that fail the strict check, including two users and 1,313 of 2,767 definition lineage ids. registry-api, `@uluops/platform` 2.0.0 and the MCP servers already use `z.guid()` (zod-4 release train); `@uluops/ops-sdk` 7.0.1 makes the same change.
  - **What changes for you:** schemas accept a superset of what 0.64.0 accepted; inferred types are unchanged (`string`). A malformed id is still refused.
  - `test/stored-ids.test.ts` reads a definition, list items, a fork and a fork summary with a version-0 id and a non-RFC seed id, and a source census fails on any `.uuid(` in `src/`. Control: all of it fails on 0.64.0.

## [0.64.0] - 2026-10-24

The SDK half of ADL v1.20 build-plan unit P0d, released with registry-api's P0c. Against a
registry-api without P0c the new fields are simply absent.

### Added
- **`RenderResult.validation`, `.closure` and `.publish`** (`/render` and preview). New types
  `RenderValidation`, `RenderValidationGroup`, `RenderClosure`, `PreviewPublish`,
  `DependencyFinding`, `ClosureModeName` and `LegacyWording`, exported from the package root. Each
  schema has the same key set as registry-api's own Zod schema (`src/schemas/render/schema.ts`,
  branch `feat/adl-v1_20-p0c` 8389b63). That was a one-off cross-repo check on 2026-10-24 (a script
  in the registry worktree, with a control that dropped one key and was caught), not a committed
  test: this repo cannot import the registry's schemas. The committed guard is the in-repo drift
  test below.
- **`Definition.closure`**: the stored live render's qualifier on every definition read, `null`
  before P0c.
- **`ValidationResult.warnings`, `.schemaVersion`, `.validatedAt` and `.closure`**
  (`POST /validate`). The server has always sent `warnings`; until now `z.object()` stripped them
  with a 200, so an SDK caller never saw one. `ValidationFieldError` gains `severity`, `suggestion`,
  `line`, `column`, `source`, `key` and `demotedFrom`.
- Drift guards (`typecheck:types`) tie `ValidationResult`, `ValidationFieldError` and `RenderClosure`
  to their schemas.

### Changed
- **Vocabulary fields are open strings** (ADL v1.20 S1 C27, V50): `code`, `severity`, `mode`,
  `legacyWording`, `source`, `demotedFrom` and the dependency finding's `code`/`reason`/`severity`/
  `dependencyClass` are validated as strings. A factory or registry release that adds a value no
  longer makes the parse throw. The TypeScript types list the known values (`ClosureModeName`,
  `LegacyWording`) and accept any string. The test feeds unknown values to every one of them and
  shows a closed enum throwing on the same payload. Note: registry-api serves no `legacyBasis`
  field on any route, so the SDK has none to mirror; the build plan's `legacyBasis` item applies to
  the fields above.
- **`ValidationFieldError.path` is optional.** **Type-level breaking change** for code that reads
  `err.path` as a `string`. The server omits `path` on whole-document errors (`PAYLOAD_TOO_LARGE`,
  `INVALID_ENCODING`); until now the schema required it, so those responses threw
  `ResponseValidationError` instead of returning the server's answer. Handle `undefined`.

### Fixed
- **A publish translation failure is documented as what it is: a 422 refusal.** `PublishWarning`,
  `client.definitions.publish`, `publish()` and the README said a `TRANSLATION_FAILED` warning
  meant "published but unrendered". registry-api stopped emitting `TRANSLATION_FAILED`/
  `TRANSLATION_ERROR` in 0.51.1 (2026-06-17, `54ce437`); since then a failed translation refuses
  the publish with 422 and nothing is published. The known-codes list now names what the registry
  emits (`DEPENDENCY_*`, `UNRESOLVED_AGENT`, `SAFETY_SCAN_FAILED`, `SAFETY_SCAN_INCOMPLETE`,
  `SAFETY_PROFILE_PERSIST_FAILED`, `SAFETY_GATE_ENFORCEMENT`, `DEEP_ANALYSIS_ENQUEUE_FAILED`).
  Found by the consumer-validate run on this release (wittgenstein-analyst CGC-3), once 0.64.0's
  `publish.translationError` made the two documents contradict each other.
- `RenderResult.warnings` said "only present for target rendering"; the registry also sends
  `[unresolved-agent]` on every command render.

### Semantics without signature (registry-api P0c, for SDK callers)
- `/validate` and the publish gate report the factory's diagnostic codes for agents instead of a
  uniform `SCHEMA_ERROR`, and `path` becomes a JSON pointer naming the offending key.
- `/render` of a stored agent runs under `legacy`: a row the current schema rejects renders stamped,
  with a `promptHash` that differs from the stored `runtimeMd`'s.
- Preview requires the `publisher` role in the caller's org (403 otherwise).
- **Three things that share a name and differ** (documented on the types and in the README):
  - `/validate`'s `valid` predicts publish's validation check only. Publish also refuses on blocking
    dependencies and translation failure; preview's `publish.publishable` is the whole decision.
  - `/render`'s `validation` runs under `legacy`. It says how the registry reads a stored row, and
    can be `valid: true` where `/validate` says false for the same YAML. `validation.mode` tells the
    two apart.
  - On preview, `validation` and `closure` qualify the verdict's translation render, not the draft
    `markdown` returned beside them. `publish.warnings` are validation diagnostics, not the notices
    in a real publish's `PublishResult.warnings`.
  - `legacyWording` compares regimes, not bytes; compare `promptHash` under one `renderStack` for
    bytes.

## [0.63.0] - 2026-10-24

### Changed
- **BREAKING: `zod` is now a peer dependency (`^4.6.7`), not a bundled exact dependency (`4.3.6`).** Your app must supply zod 4.6.7 or later. npm 7+ and pnpm 8+ install it automatically; yarn classic needs it named; an app on zod 3 gets an `ERESOLVE` peer conflict.
  - **Why** (zod-4 release train, uluops-specifications `cross-repo/drafts/zod-4-release-train` spec v0.2.1, D2):
    - The exact pin gave every app its own nested 4.3.6, which is in the range of GHSA-mrhx-c7xc-m3w5 (memory exhaustion validating oversized collections, fixed in 4.6.6). That copy held two deploy gates on a time-boxed exception.
    - A nested copy also throws a `ZodError` the app's own `instanceof ZodError` does not match.
    - With a peer, each app resolves one zod. The next zod advisory is that app's `npm update`, not a republish of this SDK.
  - **The SDK's own tests run against exactly 4.6.7** (`devDependencies`), the floor of the peer range. The app's lockfile decides which 4.x actually runs, and the app's gate tests that combination.
- **`@uluops/sdk-core` 0.18.1 → 0.19.0** (exact), which comes with two behaviour changes:
  - `SdkApiError.isRetryable()` honours a server's `details.retryable === false`;
  - `ServiceUnavailableError` (502/503/504) keeps the server's `details`.

### Fixed
- **Documentation, from the consumer-validate run before this release:** README: `ULUOPS_REGISTRY_URL` / `ULUOPS_AUTH_URL` and the `baseUrl` / `authBaseUrl` options are documented (the Quick Start pointed at the Environment Variables table for the base URL, which did not list it); where to create an API key; the `ServiceUnavailableError` row and Automatic Retries describe the sdk-core 0.19.0 retry opt-out and `details`; a stale "Version 0.56.2 pins sdk-core 0.18.1" sentence made version-independent; the table of contents gains the Quality metric contracts section.

## [0.62.0] - 2026-10-16

### Added

- **`RenderResult` keeps the renderer fields registry-api returns** (definition-factory spec 25 D1; tracker `5de033b4`): `normalizedYaml`, `factoryVersion`, `renderStack` (`{ factory, nunjucks, yaml }`, new `RenderStack` type), and on ADL renders `resolvedProfile` (`core` | `uluops-full` | `custom`), `scaffolding` and `declaredOutputShape`. Before this release `renderResultSchema` (`z.object`) stripped every one of them with a 200, so an SDK consumer could not attribute a hash or tell a declared-only render apart. Live since registry-api `1bc0e82` (`factoryVersion` since `3e1245b`). The test asserts each surviving value and fails against the 0.61.0 schema. `RenderStack` is exported from the package root. A key-set drift guard (`test/types/schema-interface-drift.test.ts`) now ties `RenderResult` to `renderResultSchema`, which it was not before; dropping a field on either side fails `typecheck:types`.

### Changed

- **`RenderProfile` documents what `core` means now**, quoting the factory's `CORE_PROFILE_GLOSS`: declared-only since definition-factory 0.81.0 (registry-api `7f61242`, 2026-10-16). Before that it was the full role prompt minus four UluOps blocks. The type is unchanged.

## [0.61.0] - 2026-10-08

### Added

- `ReasoningCapabilityNames` type, the shape `normalizeCapabilities` fills. The helper accepts any capabilities object (`T extends object`), including one that declares neither name.
- `capabilities.reasoning` on every model (`models.get`, `models.list` items, `models.resolveAlias`) — the name the registry serves. Exported `normalizeCapabilities(caps)` fills `reasoning` and `extendedThinking` from each other; the SDK applies it after parsing on all three operations, and callers that parse with the public `modelSchema` themselves can apply it too. An explicit value is never overwritten; a capability absent under both names stays absent.
- `npm run typecheck:types`, chained into `prepublishOnly`: type-checks `test/types/` (the schema ↔ interface drift guard). Until now nothing ran it — `tsconfig.json` excludes `test/` and `expectTypeOf` is a no-op at vitest runtime — so every assertion in that file was inert. It now also covers `ModelCapabilities`.

### Deprecated

- `ModelCapabilities.extendedThinking` — an alias of `reasoning`, removed once every known consumer reads `reasoning`.

### Fixed

- **`capabilities.extendedThinking` was always `undefined`, and now carries a value — the type did not change, the meaning did.** The registry serves `reasoning`; this SDK declared only `extendedThinking`, and its default strip (ADR-002) dropped `reasoning`. Every consumer checking `extendedThinking` saw "cannot think" on every model, which is why `@uluops/core`'s thinking gates never fired on any route. From this release `extendedThinking` is `true` on reasoning-capable models where it was always missing, **and `false` on every other model where it was `undefined`** — including models whose capability the registry does not actually know (it serves `false` for a missing or unparseable record). **A consumer that branches on it changes behaviour on upgrade without any compile error**, in both directions: `=== true` checks start passing, `=== false` checks start refusing. `modelCapabilitiesSchema` stays a plain `ZodObject` (normalisation runs after parsing, not as a `.transform`), so `.shape`/`.extend`/`.pick` keep working.
- The alias is read-only: `models.list({ capability: 'extendedThinking' })` is still ignored by the registry and returns the unfiltered list (documented on `ListModelsQuery.capability`); filter with `'reasoning'`. The registry-side alias is a separate change.
- `createMockModel` builds capabilities from the wire name (`reasoning`), not from this SDK's own field list — the self-consistent fixture is how the defect above passed review.

### Release order — read before upgrading

`@uluops/core` ≤ 0.50.0 auto-enables provider thinking wherever `capabilities.extendedThinking` is true, with no opt-in. Those blocks never fired, because the field was always `undefined`. **A consumer that injects this SDK into core ≤ 0.50.0's public `ModelCatalog` re-arms them** — billed thinking on every reasoning-capable model, and a 400 on direct-Anthropic runs with structured output. Upgrade core to 0.51.0 (opt-in thinking) together with this SDK, or do not inject it into an older core. Core's own pin is exact, so a plain core install is unaffected.

## [0.60.0] - 2026-10-06

### Added

- `users.batch(ids, {format: 'envelope'})` preserves and validates producer metadata, returning `{data,foundIds,missingIds}` with lowercase UUIDs deduplicated in request order. Default map lookup remains available; unsupported or inconsistent response metadata fails response validation.

### Fixed

- Re-resolve the existing sdk-core 0.18.1 lockfile integrity against npmjs so cold installs use the published tarball.

## [0.59.0] - 2026-10-04

### Added

- Literal exact-name and prefix search through `definitions.list({ name, match })`, with trimmed lowercase identifier normalization and local combination validation.
- Per-operation `name-v1` capability negotiation for explicit search modes, and `UnsupportedDefinitionSearchContractError` when the server cannot support them.
- Optional numeric `relevance` on list rows for FULLTEXT matches; existing responses remain valid.

## [0.58.0] - 2026-10-03

### Added

- **`models.get()` and `models.resolveAlias()` reach ids and aliases containing `/` (OpenRouter
  plan S11, slice 1a).** Such ids, which is every OpenRouter slug (`openrouter` +
  `anthropic/claude-sonnet-4`), are fetched with the registry's query-string forms,
  `GET /models/lookup?provider=&modelId=` and `GET /models/resolve?alias=` (registry API deployed
  2026-10-03, `6cf20ba`). Before this, the SDK sent `/models/openrouter/anthropic%2Fclaude-sonnet-4`;
  the registry's edge decodes `%2F` before routing, so the request missed every route and answered
  the generic 404, and none of the 522 synced `openrouter` rows could be fetched by id.
- Ids and aliases **without** `/` keep the path form, so existing callers see the same requests,
  and the SDK keeps working against a registry deployed before the lookup route existed.

### Notes

- A 404's `details` now carries `reason: 'model' | 'alias' | 'route'` from registry API
  `6cf20ba`+. The SDK already passed `details` through on `NotFoundError`; nothing changed here, and
  a test now pins it. `@uluops/core` uses `reason === 'route'` to tell a transport miss from an
  unregistered model.

## [0.57.0] - 2026-10-01

### Changed

- **`X-Org-Slug` is sent on definition writes only (definition visibility spec v0.5.1 I-3, phase
  1b-iv).** `orgSlug` / `ULUOPS_ORG_SLUG` used to be a default header on every request. It is now
  added only to definition writes — create, update, delete, publish, deprecate, archive,
  retranslate, upgrade, and fork (the target org) — where it qualifies which org's definition a name
  means. Reads, star/unstar, recording an execution, validate, render preview and the users batch
  carry no org header (starring is not a definition write, spec P-8; a star lands on the row a read
  of the same name returns). **Why:** the registry treats a verified org header as a HARD scope on reads (lists, `GET`,
  versions, diff), so a client configured with an org — the registry MCP sets `ULUOPS_ORG_SLUG` —
  could not read any other org's public definitions by bare name. **What a consumer notices:**
  reads under an `orgSlug` now return the marketplace view (your own org's private definitions are
  still included, by membership). A read that relied on the header to narrow results to one org —
  e.g. a list meant as "my org only", or a read of your org's copy of a name another org published
  first — now gets the marketplace answer (the claimant's row). Filter lists by `namespace`; for a
  read pinned to one org, pass a per-call `headers['X-Org-Slug']`, which is still sent as given.
  The SDK's methods cannot take `@org/name` until qualified addressing (spec I-4, Phase 3).
  Minor bump because a read's result set changes for configured clients without any signature
  change.
  **Reads and writes of one bare name can now mean different rows** for a configured client: a read
  means the org that first published the name, a write means your org's copy. This is the spec's
  I-3 until qualified addressing (I-4) — check `namespace` on what a read returns before writing
  back what you read.
- **`definitions.list` items keep `namespace`** (`@org/name`). The response schema stripped it, so
  rows of one name from different orgs — which lists now mix — could not be told apart, and the
  "filter by `namespace`" advice above had nothing to filter on. Added to `DefinitionListItem` too.
- Passing a qualified name (`@org/name`) now raises a `ValidationError` that names the limitation
  and the per-call-header workaround, instead of the generic character-set message.
- `orgSlug: ''` (e.g. an empty `ULUOPS_ORG_SLUG`) sends no header, as before.
- The README Quick Start no longer pins `code-validator@1.0.0`, a version that was never published
  (it 404'd on first run; found by the 1b-iv DX review).

## [0.56.2] - 2026-09-30

### Added

- F16: expose `isInvalidTransitionError` and `isDeleteBlockedError` guards with typed lifecycle recovery details. The guards retain the API's not-applied state and disclose only blocker presence for a refused delete.

### Changed

- Pin `@uluops/sdk-core` 0.18.1 so HTTP 400, 422 and 429 errors retain server cause codes and safe details, and request IDs survive when sent in the response body.

## [0.56.1] - 2026-09-29

### Added

- Optional nullable `RenderResult.selectedModel` preserves the API's actual artifact-envelope model, including aliases; null means no model envelope, omission retains compatibility with older servers. Requested model overrides are not presented as actual selection.

## [0.56.0] - 2026-09-27

### Added

- `RenderResult.renderProfile` reports the profile selected by the Registry API when available; it remains optional for older servers.

## [0.55.0] - 2026-09-26

### Added

- Opt-in `combined-v1` unified diffs with exact source/target YAML when `full=true`, discriminated response validation, and per-operation capability negotiation. Unsupported servers fail with `UNSUPPORTED_DIFF_CONTRACT`; legacy full precedence stays unchanged.

### Fixed

- Version-diff overloads now return the full result union for dynamic options and correctly prioritize legacy `full=true` when a format is also supplied.

## [0.54.1] - 2026-09-24

### Changed

- Add opt-in `nullable-v1` comparison/diff quality contracts with capability negotiation, nullable agent gate rates and explicit run-weighted fraction/denominator metadata. Omitted selection preserves the legacy contract.

## [0.54.0] - 2026-09-19

### Changed

- Pin `@uluops/sdk-core` 0.18.0 to retain structured 404/409 error codes and details, including upgrade refusals.
- Include the upgrade and analytics contract corrections from the unpublished 0.53.x candidates below. Consumers must handle nullable effectiveness rates; unknown values are not zero.

## [0.53.1] - 2026-09-18 (unpublished candidate)

- Correct upgrade response fields and expose uncertain post-write validation outcomes (F08); includes the 0.53.0 analytics wire-contract changes.

## [0.53.0] - 2026-09-18 (unpublished candidate)

### Fixed — the evolution/effectiveness schemas catch up with registry-api 4652861 (@uluops/analytics 0.12.0; tracker `a6adcb00`)

- **`EvolutionResult.trend` accepts `volatile`.** analytics 0.11.0 (D5-C) classifies the trend
  from the slope confidence interval and emits `volatile` when the interval spans both
  dead-zone edges — a value that was already legal on `overallTrend.trajectory` but not on
  `trend`. Through 0.52.0 that response was a **ZodError in every consumer of
  `analytics.getEvolution`** (registry MCP `get_evolution`, CLI). registry-api contains it today
  by mapping `volatile` → `stable` on the wire with a `trendNote` (its `1179752`); that mapping
  comes out once consumers are on this release (tracker `b1be69f3`), so **a definition that
  read `stable` may start reading `volatile`** — its trajectory already said so.
- **`EffectivenessMetrics.falsePositiveRate` / `resolutionRate` are `number | null`.** analytics
  0.11.0 returns `null` when no issue is mature ("found nothing" no longer scores 100/100
  precision); registry-api coerced both to `0` on the wire only because this schema refused
  null. Type-level break for consumers that did arithmetic on them — `passRate` and
  `regressionRate` already carried the same contract. The doc comments also said `0–1`; the
  wire has always been `0–100`.

### Added

- **`EffectivenessMetrics.declinedRate?: number | null`** — the `wontfix` share of mature
  issues, a judgment not to act, in neither the resolution nor the false-positive numerator
  (analytics 0.11.0 D2-A). Strip-mode dropped it silently through 0.52.0.
- **`LiftStatistics.estimand?: string` and `degreesOfFreedom?: number`** — the interval is now
  for the equal-weighted lift `compositionLift` reports (analytics 0.12.0 D1-A), and says so.
  `estimand` is deliberately `string`, not an enum: only `'equal_weight_per_agent'` is emitted
  today, and a second value must be a new value in consumers, not a parse failure — the class
  of break the `trend` fix above is for.
- All three new fields are optional so a registry-api older than `4652861` still parses.

## [0.52.0] - 2026-08-24

### Changed — MCP tool-sweep non-breaking batch (RG10)

- **`version` is optional on six read operations** — `dependencies.get`,
  `dependencies.getDependents`, `forks.isForkable`, `forks.list`,
  `forks.getAncestry`, and `executions.getStats` now accept
  `version?: string`; omitting it resolves the latest published version
  server-side (each backing service already had a latest-resolution path —
  the requirement lived only in these signatures and the MCP schemas).
  Signature widening only: existing callers are unaffected. Mutating
  operations (`archive`, `remove`, `retranslate`) deliberately keep
  `version` required — archive/delete are terminal actions where "latest"
  is a TOCTOU-unsafe target, and retranslate's API route enforces the
  version itself.


## [0.51.0] - 2026-08-23

### Changed

- **`models.listProviders(options?)` accepts `{limit, offset}`** (tool-sweep RG9,
  API ≥0.55.0): the provider catalog reached ~197 rows / 55KB and an unpaginated
  default exceeded a single MCP response. Server default page is 50 (max 200);
  the response's `total` is the WHOLE catalog so callers can page, and the
  response schema names the echoed `limit`/`offset` (ADR-002 — unnamed fields
  are strip-deleted). **Observable change for existing no-arg callers: the
  default call now returns the first 50 providers, not all of them.**

## [0.50.0] - 2026-08-22

MCP tool-sweep batch 2 (tracker project `mcp-tool-surface-sweep`): the API's new
response fields must be NAMED here or `.strip()` silently drops them in transit —
the exact silent-strip class this changelog has recorded before (ADR-002). All
three additions are `.optional()`, tolerating APIs older than 0.54.0.

### Added

- **`retranslateResultSchema.changed`** (RG16, API ≥0.54.0): distinguishes a
  correct no-op retranslation (work performed, identical artifacts) from work
  that silently didn't happen.
- **`versionListItemSchema.status`** (RG8): per-version lifecycle status —
  `list_versions` promised it since the beginning; the SDK no longer strips it.
- **`forkLineageSchema.chain` / `depth` / `root`** (RG18): the full fork
  ancestry chain in one call (immediate parent first, root last; per-hop durable
  snapshots + live source summaries), via the new `forkLineageHopSchema`.

### Fixed

- **`ForkLineage` and `VersionListItem` interfaces caught up with their schemas**
  (consumer-validate run #41, dx-validator auto-fail): the hand-maintained
  interfaces had drifted from the Zod schemas that validate the wire —
  `VersionListItem` was missing `createdByName`/`provenance` since API
  2026-07-22 (the README's own example failed `tsc` as written) and neither
  interface gained this release's fields, leaving `status` and
  `chain`/`depth`/`root` unreachable without casts. Both extended
  (+ new `ForkLineageHop` type); a key-set-equality drift-guard test
  (`test/types/schema-interface-drift.test.ts`) now fails compilation if a
  schema and its public twin ever diverge again — structural widening cannot
  slip past key equality, which is how this drift survived `tsc` twice.
- **README Node requirement corrected**: badge and Requirements said 18+;
  `engines` requires ≥20.3.0 (sdk-core). README examples updated for all
  three new fields and the sdk-core 0.17 branchable `ForbiddenError.details`.

### Changed

- **`@uluops/sdk-core` 0.15.0 → 0.17.0** — closes the RE-PROBE-02 R16/N1
  residual this repo's changelog had queued for "next release": `ForbiddenError`
  now retains the API's structured `code` and `details`, so role/tier denials
  (`required_role`, `TIER_REQUIRED` with `upgradeUrl`) are branchable instead of
  message-matched.

## [0.49.0] - 2026-08-18

### Added

- **`DeepAnalysisResult.droppedFindings`** — per-reason counts (`total`, `invalidCategory`,
  `invalidSeverity`, `malformed`) of agent findings the registry's persisted vocabulary could
  not hold. Present only when at least one finding was dropped. Until this release the SDK's
  response schema **silently stripped** the key (Zod default strip-mode), so consumers on
  ≤0.48.0 read affected profiles as if nothing had been dropped — the second registry-api
  ADR-013 activation prerequisite.

### Changed

- **`deep.errorReason` no longer validates against a closed enum** — the schema now accepts
  any string, and `DeepAnalysisErrorReason` gains `'unrepresentable_findings'` plus a trailing
  `(string & {})` arm. The old closed enum made every SDK read of an affected definition
  **throw** the day the server emitted a reason the pin didn't know (registry-api ADR-013;
  `unrepresentable_findings` shipped server-side 2026-08-18 at registry-api `9e34ba9`). The
  reason vocabulary is owned by the server and grows; this SDK now validates shape, not
  membership. No signature change for consumers that display the reason; consumers that
  exhaustively switch on `DeepAnalysisErrorReason` (none known) must add a default arm —
  which is the correct handling of a server-owned vocabulary anyway. Branch safety decisions
  on `deep.status`, never on reason identity.

## [0.48.0] - 2026-08-05

### Removed

- **`UpdateDefinitionBody.minSubscription`.** The registry no longer accepts this field on an
  update (NEX-01). `minSubscription` is inert metadata — frozen at `free` for every lineage by
  migration `043` at the 2026-06-10 pricing pivot, and as of 2026-08-05 nothing writes it,
  filters on it, or gates on it anywhere.

  Removed rather than left in place because the API **silently strips** it: a caller could set
  the field, receive a `200`, and observe nothing change. A type that admits a field the server
  ignores is the same defect one layer up — and the API's strip-mode tolerance exists for
  deployed clients that cannot be updated, not for a type definition that can.

  `minSubscription` remains on `Definition` and `DefinitionListItem`. Those are read shapes, the
  field is still stored and still returned, and the response contract is unchanged.

### Changed

- `GET /definitions` no longer accepts `?minSubscription=` and returns **400** for it. The SDK
  never exposed it as a list filter, so no SDK surface changes — noted because a caller building
  a query string by hand will now get a rejection instead of silence.

## [0.47.1] - 2026-07-26

### Added

- **`ModelCost` + `cost` block on `Model`** — model pricing in USD per **million**
  tokens (models.dev convention): `{ input, output, cacheRead?, cacheWrite?,
  sourceUpdatedAt? }`, exposed as `cost?: ModelCost | null` on `Model`. `null` means
  unpriced — the registry emits the block only when both input and output rates exist
  and never fabricates `{input: 0, output: 0}` (honest-absent polarity). As with
  0.44.0–0.46.0, naming the block in `modelCostSchema`/`modelSchema` IS the gate — the
  default `.strip()` (ADR-002) drops the field otherwise, leaving consumers reading
  `undefined` while TypeScript stays green. One schema edit covers `models.list`,
  `models.get`, and `models.resolveAlias` via schema reuse. Requires registry API
  `2026-07-26`+ for the field to be populated; additive-optional, so older APIs parse
  unchanged.
- **Provenance caveat:** `sourceUpdatedAt` is the models.dev per-model `last_updated`
  date — model-*entry* provenance, not a cost-specific capture date. Treat rates
  without it as provenance-unknown rather than current.

> 0.47.0 was never published to npm (missed the `ModelCost` re-export from the package
> index); 0.47.1 is the first released version of this surface.

## [0.46.0] - 2026-07-22

### Added

- **Per-version author identity on `versions.list`** — `VersionListItem` gains
  `createdByName` (`string | null`, creator username resolved server-side; `null` for
  deleted/unknown users) and `provenance` (the version's contributor record — the version
  snapshot's, falling back to the definition row's for legacy rows). Requires registry API
  `2026-07-22`+; both fields are additive-optional so older APIs parse unchanged. As with
  0.44.0/0.45.0, naming the fields in `versionListItemSchema` IS the gate — the default
  `.strip()` (ADR-002) drops them otherwise. Motivation: definitions are one row per
  version, so the definition-level `author` reads as *last publisher*; the version list is
  where the full authorship mapping lives.
- **`provenanceSchema` exported** — the authorship-provenance shape (previously inlined in
  `definitionSchema`) is now a shared named export, reused by both the definition schema
  and the versions-list schema. No shape change.

## [0.45.0] - 2026-07-18

### Added

- **`analyzerStale` on `DefinitionListItem`** — verdict currency at the list grain
  (`boolean | null`, additive-optional): whether the risk verdict predates the registry's
  current analyzer (detector set), computed server-side at read time. `null` = never
  scanned, `true` = stale (the registry demotes such rows in search ordering), `false` =
  current. Named in `definitionListItemSchema` for the same reason as the 0.44.0 risk
  scalars — the default `.strip()` (ADR-002) drops the field until the schema names it,
  so this release IS the gate that lets CLI/MCP see verdict currency.
  **Informational only:** `isListVerdictTrustworthy` deliberately does not consult it —
  completion-trust and currency are separate dimensions (mirrors the registry API keeping
  `isVerdictTrustworthy` currency-free). Render as a disclosure, never as un-trust.

## [0.44.0] - 2026-07-12

### Added

- **List-grain risk scalars** — `DefinitionListItem` gains `riskLevel`, `scanStatus`, and
  `deepStatus` (all optional/nullable), the safety verdict denormalized to list responses
  by the registry API's risk-verdict list projection (2026-07-12). This release IS the
  `.strip()` gate: without the schema naming these fields, zod silently dropped them and
  every downstream consumer (CLI, MCP) stayed risk-blind during list/search discovery.
- **`isListVerdictTrustworthy(item)`** — list-grain twin of `isVerdictTrustworthy`,
  operating on the flat scalar triple. Same P6 discipline: absent/null triple = pending
  (never clean); `riskLevel: 'none'` beside `scanStatus: 'failed'` is a sentinel, not a
  verdict; legacy rows (level present, statuses absent) read as complete. Centralized here
  so list consumers don't re-derive the sentinel rules.
- README: list-shape risk scalars + Safety section note on the list grain.

## [0.43.0] - 2026-07-10

### Changed

- **`isVerdictTrustworthy` is now deep-aware** (registry-api parity, ADR-010 2026-07-10
  revision; closes the deep-error laundering path, registry-api issue 06afd6ad). The
  predicate now also returns `false` when `deep.status === 'error'` — a sync-clean
  definition whose background deep analysis errored no longer reads as trustworthy-clean.
  `deep: null` (skipped, pending, or legacy) remains trusted; only the explicit error
  state flips trust, so freshly published definitions awaiting the async worker are not
  falsely marked untrusted. Consumers already gating on this predicate inherit the fix
  with no code change.

## [0.42.0] - 2026-07-07

### Added

- **Safety-verdict trustworthiness surface** (registry-api parity; perverse-outcome finding
  P6 "failed scan reads as clean"). The API already serialized these fields; the SDK type
  layer was dropping them, leaving consumers typed-blind and rendering a failed scan's
  sentinel `aggregateRiskLevel: 'none'` as "clean":
  - `RiskProfile.scanStatus` (`'complete' | 'failed'`) + `scanFailedReason` — when
    `'failed'`, `aggregateRiskLevel: 'none'` is a sentinel, NOT a clean verdict.
  - `DeepAnalysisResult.status` (`'analyzed' | 'error'`) + `errorReason` — same discipline
    for the deep layer.
  - `isVerdictTrustworthy(profile)` — value export mirroring the registry-api predicate;
    returns `false` for a failed scan or an absent profile. Gate any verdict rendering on it.

  All fields are optional and absent on legacy rows (treated as `complete` / `analyzed`), so
  this is additive and non-breaking.

## [0.41.0] - 2026-07-07

### Changed

- **`EffectivenessMetrics.passRate` is now nullable** (registry-api D11): agent quality is
  participation-based — snapshot scores across every run the agent appears in (constituent
  or standalone) — and a whole run's gate result cannot be attributed to one constituent,
  so agents report `passRate: null`. Null means "no data", never 0. Composites unchanged.

## [0.40.0] - 2026-07-07

### Added

- **Provenance-aware quality analytics types** (registry-api >= 0.52, spec Phase 2). New
  `QualityProvenance` / `QualitySegment` types and schemas let the additive `provenance`
  block THROUGH the default `.strip()` (older SDKs silently drop it):
  - `metrics.provenance` on effectiveness: `{ actorCount, voterCount, confidence,
    minActorRuns, independent?, selfReported? }` — `independent` is the headline figure
    wherever one number is shown
  - optional name-scoped `provenance` on evolution / translation / compare / diff-impact
    (values on those surfaces stay runs-weighted by design)
  - `compositionLift.confidence` label; `confidence` + `weightsProvisional` on ecosystem
    ranked rows (ranked lanes only admit established-confidence definitions)

### Changed

- Doc-level semantics: effectiveness `passRate` / `runAvgScore` are VOTER-WEIGHTED
  (one actor, one vote) from registry-api >= 0.52; `scoreStdDev` is the std dev over
  voter means (null below 2 scored voters); `uniqueUsers` documented as the all-time
  distinct-actor count. Types/fields unchanged — weighting happens server-side.

## [0.39.0] - 2026-07-06

Ships as MINOR per the pre-1.0 versioning policy — purely additive.

### Changed

- **Bumped `@uluops/sdk-core` pin `0.14.0` → `0.15.0`.** sdk-core 0.15.0 adds the
  streaming transport (`requestStream`/`getStream`). Because `RegistryHttpClient
  extends HttpClient` and is a public export, these methods are now **inherited on
  `RegistryHttpClient`** for advanced consumers holding the low-level client — a
  resilient way to obtain an unconsumed `Response` for stream passthrough (auth,
  redirect rejection, error mapping, and security-event emission through the
  headers; no retry after handoff). See the sdk-core README for the contract.
- **`engines.node` raised `>=18.0.0` → `>=20.3.0`** to match sdk-core's real
  runtime floor: the inherited `getStream` composes the caller's `AbortSignal` via
  `AbortSignal.any` (Node 20.3.0+). Buffered operations are unaffected.

## [0.38.0] - 2026-07-02

Ships as MINOR per the pre-1.0 versioning policy — purely additive. Adopts
`@uluops/sdk-core@0.14.0` (security-observability release) and surfaces its new
public API.

### Added

- **Structured security-event channel.** `onSecurityEvent` is now a typed option
  on both `RegistryClientConfig` (high-level `RegistryClient`) and `HttpClientConfig`
  (low-level `RegistryHttpClient`), threaded to the underlying sdk-core client —
  including the temporary client used for the `login()` POST, so a redirect on the
  credential-carrying login is observable. The `SecurityEvent` union and its
  member types (`SecurityEventHandler`, `SecurityEventType`, `AuthType`,
  `AuthFailureEvent`, `RedirectRejectedEvent`, `TokenRefreshFailedEvent`,
  `AuthStrategyReplacedEvent`) are re-exported for typing handlers.
- **`RedirectError` + `isRedirectError`** re-exported from `@uluops/registry-sdk/errors`.
  An upstream 3xx now throws this dedicated, non-retryable error.

### Changed

- **Bump `@uluops/sdk-core` 0.13.0 → 0.14.0.** Pulls in redirect hardening
  (`redirect: 'manual'`, no credential body replay — relevant here because the
  registry SDK runs a separate `authBaseUrl`; an auth-endpoint redirect is now
  reported against `authBaseUrl`), `baseUrl` embedded-credential rejection
  (CWE-200), sanitized `requestId`, and logger routing. **Migration:** catch
  `RedirectError` (or `isRedirectError(e)`) where you previously caught
  `NetworkError` for a redirect; redirects are no longer auto-retried.

## [0.37.0] - 2026-06-28

Ships as MINOR per the pre-1.0 versioning policy. Purely additive — one new
field on the definition shapes and one new sort option; existing consumers are
unaffected.

### Added

- **`uniqueExecutionCount`** on `Definition` and `DefinitionListItem` (and their
  Zod schemas `definitionSchema` / `definitionListItemSchema`). The registry now
  exposes **two** execution counts: `executionCount` is the total number of runs
  (all-time, name-scoped across versions) and `uniqueExecutionCount` is the number
  of **distinct actors** who ran the definition (all-time, name-scoped) — a
  gaming-resistant signal (one actor's repeated runs collapse to 1) that drives
  discovery ranking. The total/unique ratio is a usage-quality tell. Requires
  registry API `V1_API_VERSION` ≥ `2026-06-28`; older API responses simply omit
  the field.
- **`'uniqueExecutionCount'`** added to `SORT_FIELDS` / the `SortField` type, so
  `client.definitions.list({ ... }, { sortBy: 'uniqueExecutionCount' })` ranks by
  distinct users. (The registry's "popular" discovery rail now sorts on this.)

## [0.36.0] - 2026-06-16

Ships as MINOR per the pre-1.0 versioning policy. Additive — one new optional
parameter, one new exported type, plus a security hardening of `getLineage` that
is transparent to all legitimate responses.

### Security

- **`analytics.getLineage()` now guards against a malicious/MITM'd recursive response (CWE-674).** `lineageResultSchema.root` is a `z.lazy()` tree whose `versions[]`/`forks[]` arrays recurse; a pathological payload nested thousands of levels deep would exhaust the V8 call stack during the recursive Zod parse (empirically ~2,200 levels on a main-thread stack, ~1,100 on a worker thread) and crash the process. An iterative pre-parse walk (explicit stack — cannot itself overflow) now rejects any response exceeding a depth ceiling of **50** or **100,000** total nodes with a `RangeError` before the recursive parse runs. The legitimate endpoint returns a flat depth-2 tree (forks capped server-side at 100/definition, fork-chains at depth 10), so this is invisible to real traffic. Mirrors the existing `MAX_SAFE_GRAPH_DEPTH` guard in the dependency-graph parser.
- **Bumped `tsx` devDependency `4.19.2` → `4.22.4`**, which pulls `esbuild` `0.28.1` and clears advisory GHSA-67mh-4wv8-2f99 (and the sibling GHSA-gv7w-rqvm-qjhr). Dev-only and not shipped to consumers (`files` is `dist`/`README`/`CHANGELOG`), so this has no runtime effect.

### Added

- **`GetLineageOptions`** (exported from the package root) with an optional **`maxDepth`** field, accepted as a third argument by `client.analytics.getLineage(type, name, options)`. Lets callers tighten the depth ceiling below the hard safety cap as defense-in-depth; values above 50 clamp to 50. Defaults to the hard ceiling when omitted, so existing calls are unaffected.

### Removed

- **Dead `ModelSyncResult` interface** (`src/types/models.ts`). It was never exported from the package root and had no consumer or producing operation — a hand-written duplicate of the contract-tested `modelSyncResultSchema` (which is retained). Non-breaking: nothing public referenced it.

### Docs

- Added `@throws {ValidationError}` JSDoc to `users.batch` (>100 IDs / invalid UUID) and `analytics.compare` (version count / invalid semver).
- Added `DefinitionRef` to the README "Types only" import example with a one-line description.

### Tests

- Added three `getLineage` depth-guard tests: rejects an over-deep tree with `RangeError`, honors a caller-supplied lower `maxDepth`, and accepts a legitimate flat tree under a tightened ceiling.

## [0.35.0] - 2026-06-16

Ships as MINOR per the pre-1.0 versioning policy (dependency bump pulling in
behavioral fixes).

### Changed

- **Bumped `@uluops/sdk-core` to `0.13.0`** (exact pin), which carries three fixes that affect this SDK at runtime:
  - `retries: 0` now makes one attempt and surfaces the real typed error (e.g. `NetworkError`) instead of a contextless `Error('Request failed')`.
  - A 401 with credentials present now yields an actionable `UnauthorizedError` (server reason preserved, plus guidance that the credential may be expired/revoked/invalid), distinct from the no-credentials case; the broken private-monorepo link was removed from the no-credentials message.
  - `isApiKey()` now enforces the minimum key length, so it agrees with the `ApiKeyAuth` constructor.

## [0.34.0] - 2026-06-16

Ships as MINOR per the pre-1.0 versioning policy. Mostly additive; one contained
behavioral change to response-validation error typing (see **Changed**).

### Added

- **`ResponseValidationError`** (exported from `@uluops/registry-sdk/errors`). Thrown when a Registry API response fails the SDK's Zod schema (contract drift, malformed bodies). It extends `RegistryApiError`, so it is caught by `isRegistryApiError()` and any `catch (e) { if (e instanceof RegistryApiError) }` block. The original `ZodError` is preserved on `.zodError`; `code` is `RESPONSE_VALIDATION`, `statusCode` is `0`, and it is non-retryable. This makes the previously-documented-but-nonexistent error-table entry real (AF-003).
- **Safety-analysis types now exported from the package root**: `RiskProfile`, `RiskLevel`, `SignalSeverity`, `SafetySignal`, `SyncScanResult`, `DeepAnalysisResult`, `DeepFinding`, `DefinitionCapabilities` — previously reachable only via the `/types` subpath even though `Definition.riskProfile` is a root-level surface. `DefinitionRef` is now exported from the root too.
- **`RetranslateResult`** is now re-exported from the package root (the only operation return type that was previously inaccessible for explicit annotation).

### Changed

- **Response-schema validation failures now throw `ResponseValidationError` instead of a raw `ZodError`.** All 33 response parses across the operation layer route through an internal `parseResponse()` helper. Validation failures stay inside the documented error hierarchy and are caught by `isRegistryApiError()`. **Migration:** consumers that explicitly caught `ZodError` from SDK calls should catch `ResponseValidationError` (or use `isRegistryApiError`); the underlying `ZodError` remains available on `err.zodError`. The `isRegistryApiError()` path now *also* catches these failures (it did not before) — a strict improvement for the documented catch pattern.

### Docs

- Fixed the `publish()` example to use `result.definition.status` and surface `warnings`, matching the `PublishResult` shape introduced in 0.29.0.
- Documented `executions.record()` in the API reference (body fields + example).
- Added a **Safety Analysis** section documenting `Definition.riskProfile` (`sync` / `deep` / `aggregateRiskLevel`).
- Corrected the `ResponseValidationError` error-table row (statusCode `0`, `.zodError`).
- Added `@returns` / `@throws` JSDoc to `parseDefinitionRef` and `buildDefinitionPath`.

### Tests

- Response-validation tests now assert `ResponseValidationError`; added a test verifying the thrown error is a `RegistryApiError` and wraps the original `ZodError`. Suite 462 → 467.

## [0.33.0] - 2026-06-16

Additive, non-breaking. Ships as MINOR per the pre-1.0 versioning policy.

### Added

- **Fork source-identity snapshot on `Fork`** (`sourceType` / `sourceName` / `sourceVersion`) and **`sourceAvailable`** on `ForkLineage`. Surfaces the durable provenance the registry added in V1 `2026-06-16`: a fork's origin is now readable through `forks.getAncestry` / `forks.list` / `forks.create` even after the source is deleted (live `source` becomes `null`, but `fork.source*` survives). All declared with `.nullish()` so the SDK keeps parsing fork responses from APIs older than `2026-06-16` (the keys are simply absent there) — bare `.nullable()` would have thrown on the absent key. Requires registry API ≥ V1 `2026-06-16` to be populated.

## [0.32.0] - 2026-06-13

Additive, non-breaking. Ships as MINOR per the pre-1.0 versioning policy (a new
optional field on an existing type).

### Added

- **`limits` on the `Model` type** (`ModelLimits = { context: number; output: number }`, also exported). `context` is the model's maximum context window in tokens; `output` is its max output tokens. The registry API already returned this object on `GET /models/:provider/:modelId`, `GET /models/resolve/:alias`, and (as of the paired API release) `GET /models` — but the SDK's `modelSchema` did not declare it, so Zod **silently stripped it** before consumers ever saw it. `limits` is now declared on `modelSchema` and survives validation on every model-returning path (`list`, `get`, `resolveAlias`). The field is optional: the list endpoint historically omitted it, and upstream-synced rows with a null/0 limit surface as absent or `{ context: 0, output: 0 }` — consumers should treat a `0`/missing window as "unknown."

### Tests

- 2 new `modelSchema` tests: `limits.context` is preserved through validation, and a model with no `limits` still parses (optional). Suite 460 → 462.

## [0.31.1] - 2026-06-08

Post-implementation hardening on the 0.31.0 envelope rewrite. No breaking
changes; all improvements are defensive, type-precision, or doc-fix.

### Security

- **Pre-parse depth guard on the dependency graph** (CWE-674). `dependencies.get()` now checks the envelope's `maxDepth` field BEFORE the recursive Zod parse runs, throwing `RangeError` when it exceeds `MAX_SAFE_GRAPH_DEPTH` (50, ~7× the live-verified production max of 7). A malicious or pathological server returning a 10,000-deep graph would otherwise exhaust the V8 call stack via the recursive `z.lazy()` walk. The guard reads a shallow primitive so the check completes before any tree allocation.
- **Defensive string-length ceilings** (CWE-20). `name` (100), `version` (20), `context` (255) on `dependencyNodeSchema`, `flatDepSchema`, and `dependentSchema` now have `.max()` bounds aligned with server-side DB column sizes. Oversized payloads convert from silent memory pressure into a loud ZodError at parse time.

### Changed

- Extracted a shared `dependencyEnvelopeDefinitionSchema` for the `{type, name, version}` envelope header used by both `dependencyGraphResponseSchema` and `dependentsResponseSchema` — was duplicated inline at two sites. NOT to be confused with the looser `definitionRefSchema` used by analytics endpoints (which has optional version and `z.string()` for type).
- `DependencyNodeShape` now references `DefinitionType` directly instead of `z.infer<typeof definitionTypeResponseSchema>` (clarity; types are identical).

### Docs

- README `dependencies.get()` example rewritten to the post-R12 envelope shape (was still showing the removed `.nodes` / `.edges` / `.cycleDetected` fields — which would break for any consumer copy-pasting). `getDependents()` example added showing `Dependent.context` iteration. BREAKING change callout added in the Dependencies section. Pre-1.0 versioning policy note added to the API Compatibility section explaining why a typed breaking change can ship as MINOR pre-1.0.

### Tests

- 3 new tests: depth-2 tree (exercises the `z.lazy` recursion beyond depth 1 — prior tests only ran at depth 1, so a mutation replacing the recursive schema with a depth-1-only shape would have passed everything), CWE-20 oversized-string rejection, and CWE-674 depth-guard `RangeError`. Suite 457 → 460.

## [0.31.0] - 2026-06-08

### Changed

- **BREAKING (small surface): `dependencies.get()` and `dependencies.getDependents()` now return real envelopes.** Live-tests T2 §3.5 (R12). Both methods used to parse responses through a single `dependencyGraphSchema` with optional `nodes / edges / cycleDetected / cycles` fields that bore no relation to the API response — every field was optional, so any response (including the actual `{ data: { definition, graph, flat, totalCount, maxDepth } }` shape) parsed as `{}`. Callers received a degenerate object the type system happily accepted, then defended against it with runtime `data.nodes ?? data.flat ?? []` fallbacks.

  After R12:
  - `dependencies.get()` returns `DependencyGraphResponse = { definition, graph: DependencyNode (recursive), flat: FlatDep[], totalCount, maxDepth }`. The graph is a true recursive tree (`DependencyNode.dependencies: DependencyNode[]`) with optional `context` per node (`"invokes.agent"`, `"phase validate"`, etc).
  - `dependencies.getDependents()` returns `DependentsResponse = { definition, dependents: Dependent[], totalCount }`. Each `Dependent` carries `{ id, type, name, version, context }`.

  TS consumers typed against the old `DependencyGraph` shape will see compile errors at `.nodes`, `.edges`, `.cycleDetected`, `.cycles` — there are no migration shims because, in practice, those fields never carried data; the migration is to read the real fields (`graph` / `flat` / `dependents`) instead.

### Added

- New exported types: `DependencyNode` (recursive), `FlatDep`, `Dependent`, `DependentsResponse`, `DependencyGraphResponse`.
- New exported Zod schemas: `dependencyNodeSchema` (recursive via `z.lazy`), `flatDepSchema`, `dependentSchema`, `dependentsResponseSchema`, `dependencyGraphResponseSchema`.

### Removed

- `DependencyGraph` (interface) and `DependencyEdge` (interface) — these typed something the API never returned.
- `dependencyGraphSchema` (Zod) and `dependencyEdgeSchema` (Zod) — same reason.

### Internal

- 7 new schema tests covering recursive graphs, the no-deps and no-dependents envelopes, the pre-R12 bare-`{}` degenerate shape rejection, and `flatDep` depth bounds. 2 new operations tests round-trip the full envelope via `nock`. Suite 448 → 455.

## [0.30.2] - 2026-06-01

### Security

- **Bump `@uluops/sdk-core` from `0.11.0` to `0.11.1`.** Pulls in today's security hardening: `redirect: 'error'` on all fetch sites (CRLF/credential-replay on auth redirects), control-character stripping in error messages (`stripControlChars` + `SdkApiError` constructor), widened `SENSITIVE_KEYS` (x-api-key, set-cookie, proxy-authorization, x-auth-token), added `column` to `REDACTED_DETAIL_KEYS`, and `sanitizeString` coverage for URL userinfo + bare JWT shapes.

### Supply chain

- **Pin all dependencies and devDependencies to exact versions.** Per the new UluOps-wide exact-pinning policy adopted 2026-06-01 in response to the RedHat-class supply-chain attack pattern. Lockfile re-aligned.

## [0.30.1] - 2026-06-01

### Fixed

- **`translation.retranslate()` now returns a narrow retranslation summary instead of trying
  to parse the response as a full `Definition`.** The API endpoint `POST /definitions/:type/:name/retranslate`
  returns `{type, name, version, translatorVersion, previousTranslatorVersion, changes}` —
  not a complete Definition object. Previously every retranslate call threw
  `ZodError: expected string, received undefined` on the missing id/status/hash/displayName/...
  fields.

  Added `retranslateResultSchema` + `RetranslateResult` type. Public return type changed
  from `Definition` to `RetranslateResult` (typed breaking change, but the runtime payload
  was always this shape — callers who used `result.id` etc. were already crashing).

  Surfaced by live MCP smoke test (`retranslate_definition` via uluops-registry).

## [0.30.0] - 2026-06-01

### Breaking

- **Requires `@uluops/sdk-core` 0.11.0.** sdk-core 0.11.0 removed the `options.schema`
  parameter from HTTP methods. registry-sdk now compatible only with 0.11.x.
- **Removed re-export of `ResponseValidationError` and `isResponseValidationError`.**
  Both were removed from sdk-core in 0.11.0. Consumer code that caught
  `ResponseValidationError` should now catch `ZodError` from `zod`.
- **No public API changes** — every exported operation still returns the same validated
  type. Schema validation moved from inside `http.METHOD(..., { schema })` to an external
  `Schema.parse(await http.METHOD(...))` wrap. Behavior identical except for the error class.

### Internal

- 42 call sites across 17 operation files migrated to the external-parse pattern.
- One file (`versions.ts`) had object-shorthand `{ schema }` (variable assignment) and was
  migrated by hand; the rest went through `scripts/migrate-schema.mjs`.
- Response-validation assertions in `analytics.test.ts` and `operations.test.ts` switched
  from `/API response validation failed/` regex match to `ZodError` class match.

## [0.29.0] - 2026-05-28

### Breaking

- **`publish()` returns `PublishResult`** — previously returned `Definition` directly. The new return type is `{ definition: Definition; warnings: PublishWarning[] }`.
  - Migration: replace `const def = await client.definitions.publish(...)` with `const { definition: def } = await client.definitions.publish(...)`.
  - Rationale: the registry API (v0.49.3) now returns non-fatal publish warnings (translation failure, safety-scan failure, etc.) on the response. Without surfacing them through the SDK, a definition could publish "successfully" but be unrenderable with no signal to the caller — exactly the gap the API change was made to close.

### Added

- **`PublishWarning` type** — `{ code, message, details? }`. Known codes: `TRANSLATION_FAILED`, `TRANSLATION_ERROR`, `SAFETY_SCAN_FAILED`, `SAFETY_PROFILE_PERSIST_FAILED`, `DEEP_ANALYSIS_ENQUEUE_FAILED`. More codes may be added without bumping major.
- **`PublishResult` type** — exported. `warnings` is always present, possibly empty.
- **`publishWarningSchema` and `publishResponseSchema`** — Zod schemas for the new envelope.

### Internal

- `publish()` switches from `http.post` to `http.request('POST', ...)` with `rawEnvelope: true` so it can read the top-level `warnings` field. This is the only endpoint with non-`data` response fields; all other operations continue using the default envelope-unwrapping path.

## [0.28.0] - 2026-05-28

### Breaking

- **`Fork` type rewritten** — replaced the aspirational `{ id, sourceDefinitionId, derivedDefinitionId, sourceVersion, createdAt }` shape with the real DB record shape: `{ id, definitionId, sourceDefinitionId, forkedAt }`. `sourceDefinitionId` is now nullable to reflect `SET NULL` on source deletion. Consumers reading `.derivedDefinitionId` / `.sourceVersion` / `.createdAt` must migrate.
- **`ForkLineage` type rewritten** — replaced the unused `{ current, source, chain }` structure with the actual lineage endpoint shape: `{ isFork, fork, source }`.
- **`ForkResponse.source` narrowed** — was typed as the full `DefinitionListItem` (~20 fields), now correctly typed as `ForkSummary` (6 fields) to match the API.
- **`ForkRecord` and `ForkDefinitionSummary` types removed** — replaced by the unified `Fork` and `ForkSummary` types.

### Fixed

- **Fork response schemas aligned with API contract** — the SDK's Zod schemas for `fork_definition`, `get_fork_lineage`, and `list_forks` previously expected fields the API never returns, causing `ResponseValidationError` on every fork-related call. Schemas now match the actual API shape.

### Added

- **`ForkSummary` type exported** — slim 6-field summary (`id, type, name, version, authorId, orgId`) used by fork endpoints. Consolidates the previously-duplicated `ForkDefinitionSummary`.
- **`InheritedBaseline` type added to `DefinitionHealth`** — surfaces the source's health score and grade at fork time as a transparent baseline (`status: 'active' | 'superseded'`). Gives consumers an initial trust signal for forks that have not yet accumulated their own measurement data.

### Internal

- Removed stale `models.sync()` test that referenced the admin-only endpoint dropped in 0.27.1.

## [0.27.2] - 2026-05-27

### Added

- **`client.languages` namespace** — `list()` returns all 4 definition languages (ADL, CDL, WDL, PDL) with current version info. `get(id)` returns a language with its full JSON Schema content embedded in the response. Read-only — no admin endpoints.

## [0.27.1] - 2026-05-27

### Fixed

- **Auth base URL corrected** — default auth URL changed from `https://api.uluops.ai/api/v1/ops` to `https://api.uluops.ai/api/v1`.

### Removed

- **`models.sync()` removed** — admin-only endpoint no longer exposed through the public SDK. Use the API directly for model catalog sync.
- **`ModelSyncResult` type removed** — no longer exported.

## [0.27.0] - 2026-05-27

### Added

- **`riskProfile` on `Definition` interface** — definitions now include safety scan results when available (`riskLevel`, `signals`, `scannerVersion`, `scannedAt`).

### Fixed

- **`ModelSyncResult.duration` accepts `number`** — was typed as `string` only, now accepts the numeric duration returned by the API.

### Changed

- Removed admin-only execution recording section from public README.

## [0.26.0] - 2026-05-20

### Added
- **`normalize` option on `definitions.get()`** — pass `{ normalize: true }` to receive server-side normalized definitions in the `normalized` field. Transforms computed by the API via `@uluops/definition-factory`.
- **`normalized` field on `Definition`** — `Record<string, unknown> | null` containing the runtime-ready definition shape when normalization is requested
- **`normalizationError` field on `Definition`** — error message when normalization fails (e.g., malformed YAML)

### Removed
- **BREAKING: `@uluops/registry-sdk/normalization` subpath removed** — normalization logic migrated to `@uluops/definition-factory` and exposed server-side via `?normalize=true`. For offline normalization, import `normalizeDefinition` from `@uluops/definition-factory` directly.
- Deleted `src/normalization/` directory (7 files) and `test/normalization.test.ts` (46 tests now live in definition-factory)

### Changed
- ADR-003 updated with migration revision documenting the move to server-side normalization

## [0.25.0] - 2026-05-20

### Added
- **`onRetry` callback** — new client config option fires before each retry attempt with `{ attempt, maxAttempts, error, delayMs }`. Passed through to sdk-core.

### Dependencies
- `@uluops/sdk-core` bumped to `^0.9.0` (onRetry callback)

## [0.24.0] - 2026-05-20

### Added
- **`onRateLimitApproaching` callback** — new client config option fires when rate limit remaining drops below threshold (default: 10%). Enables proactive throttling before hitting 429. Includes `rateLimitThreshold` option to customize the trigger ratio.
- **`RateLimitInfo` type re-exported** from `@uluops/registry-sdk` — consumers no longer need to import from `@uluops/sdk-core` directly
- **CORS documentation expanded** — Browser Usage section now includes proxy patterns (Next.js API routes, Express middleware, reverse proxy) and security guidance for `Access-Control-Allow-Origin`

### Changed
- **`NetworkError` now auto-retried** — transient DNS failures, connection resets, and ECONNREFUSED are retried with exponential backoff alongside 502/503/504/429. README, Features, Error Classes table, and retry documentation updated to reflect this.

### Dependencies
- `@uluops/sdk-core` bumped to `^0.8.0` (NetworkError retryable, rate limit callback)

## [0.23.0] - 2026-05-19

### Changed
- **README restructured for auth safety** — Quick Start now leads with `createClientFromEnvironment()` and environment variables instead of hardcoded API keys. All inline examples updated to use `process.env.ULUOPS_API_KEY` or server-side injection. Browser section warns against bundling keys in client code. Resolves adoption-drift finding that AI assistants would propagate the unsafe auth path.
- **`logout()` deprecated** — renamed to `clearLocalSession()` to accurately convey local-only semantics. The ops-sdk's `logout()` calls `/auth/logout-all` server-side; the registry-sdk's version only clears the in-memory token. `logout()` remains as a deprecated alias for backward compatibility.
- **Idempotent mutations now retried** — `publish()`, `deprecate()`, and `archive()` operations now pass `retryMutations: true`, matching the existing behavior of `executions.record()` and `stars.star()`. Non-idempotent mutations (create, update, delete) remain non-retried. README retry documentation updated to list which operations retry.

### Fixed
- **Token refresh failure message enriched** — when a session token expires and automatic refresh is unavailable (CWE-316 credential clearing), the `UnauthorizedError` message now explains why and tells the user to call `login()` again. Previously only logged at debug level.
- README session auth section now documents that `new RegistryClient()` without credentials is valid for the `login()` flow

### Dependencies
- `@uluops/sdk-core` bumped to `^0.7.0` (enriched auth error messaging)

## [0.22.0] - 2026-05-19

### Added
- **Definition normalization** — new `@uluops/registry-sdk/normalization` subpath export with pure functions that transform CDL/WDL/PDL YAML authoring format into the runtime shape executors expect. Previously, every SDK consumer (MCP server, CLI, core) had to build their own normalization layer. Now canonical and reusable.
  - `normalizeDefinition(parsed)` — orchestrator: detects top-level key, dispatches to type-specific normalizer
  - `normalizeCommandSection(section)` — CDL: `invokes.agent/agents` → `agents[]`, preflight/postflight → `execution.*`, `overrides.threshold` → `execution.thresholds.pass`
  - `normalizeWorkflowSection(section)` — WDL: `steps[].command` → `commands[]`, `condition` → `skip_if` (negated), default `gate.aggregate`
  - `normalizePipelineSection(section)` — PDL: infer `stage.type` from `agents[]` or `ref` presence
  - `validateWorkflowStructure(section)`, `validatePipelineStructure(section)` — structural guards
  - `DefinitionValidationError` — thrown on invalid definition structure
- All normalizers are immutable (return new objects via `structuredClone`) and browser-safe (no Node.js APIs)
- See ADR-003 for design rationale

## [0.21.4] - 2026-05-18

### Fixed
- **Security**: orgSlug now validated at construction time via `validateShortString()` — blocks CRLF header injection (CWE-93), special characters, and overlength values
- Stale "39 operations (98% coverage)" claim in README replaced with accurate description

### Added
- Unit tests for `validateShortString` — boundary at 100/101 chars, empty string, CRLF, special characters, non-string input
- Response-validation-wiring tests for all 7 remaining analytics endpoints (`getHealth`, `getEcosystemOverview`, `getLineage`, `getEvolution`, `getTranslation`, `compare`, `getDiffImpact`)
- JSDoc `@remarks` on `login()` documenting post-login re-authentication requirement for long-running processes

## [0.21.3] - 2026-05-18

### Added
- `getGlobalConfigDir`, `getCredentialsPath`, `loadStoredCredentials`, `loadEnvFiles` now exported from `/config` sub-path — previously documented in README but missing from the barrel
- `rimraf dist` clean step before `tsc` in build script — prevents stale `.d.ts` artifacts from surviving deleted source files

### Fixed
- README translation.getVersion() example used `version.version` instead of `version.translatorVersion`

## [0.21.2] - 2026-05-18

### Added
- Invalid-case tests for `validateShortString` on render target/model params (invalid chars, >100 chars)
- `resetIdCounter()` export from `test/contract-helpers.ts` for deterministic test IDs
- JSDoc on all config barrel re-exports (`HTTP_STATUS`, `ERROR_CODES`, `ENV_VARS`, etc.)
- Expanded Constants section in README listing all `/config` exports with usage examples

### Fixed
- `BatchUserResponse` index signature now includes `| undefined` for consumer safety with `noUncheckedIndexedAccess`
- `FetchClient` removed from http barrel — internal type, not consumer-facing
- Removed brittle `toHaveBeenCalledTimes(1)` assertions in `loaders.test.ts` delegation tests
- Auth strategy test updated to import `FetchClient` from `@uluops/sdk-core/http` (stale `fetch-adapter.ts` import)
- CHANGELOG `Migration` section merged into `Changed` bullets (keep-a-changelog compliance)
- Mixed-case org name in repository URL lowercased

## [0.21.1] - 2026-05-18

### Fixed
- **BREAKING:** `ForkListResponse` type and Zod schema corrected to match actual API shape — `{ forks: ForkEntry[], totalForks: number }` replaces the incorrect `{ items?, forks?, total? }` triple-optional shape
- `process.env.NODE_ENV` at module scope now guarded with `typeof process !== 'undefined'` — prevents `ReferenceError` in browser environments without bundler process shim

### Added
- `ForkEntry`, `ForkRecord`, `ForkDefinitionSummary` types exported for consumers who destructure fork list responses

## [0.21.0] - 2026-05-18

### Changed
- **BREAKING:** `client.forks.checkForkable()` renamed to `client.forks.isForkable()` — aligns with verb+adjective pattern for boolean-returning methods. Migration: `checkForkable(...)` → `isForkable(...)`
- **BREAKING:** `client.translation.upgrade()` renamed to `client.translation.upgradeDefinition()` — aligns with verb+noun convention used across the SDK. Migration: `upgrade(...)` → `upgradeDefinition(...)`

## [0.20.4] - 2026-05-18

### Removed
- Dead mock factories from `test/setup.ts` — tests now use schema-validated factories from `contract-helpers.ts`
- `DefinitionVersion` type from public exports — never returned by any SDK operation
- Backoff constants (`BACKOFF_BASE_MS`, `MAX_BACKOFF_MS`, `JITTER_MIN`, `JITTER_MAX`) from re-exports — unreachable dead-end, not consumed internally
- `DEFAULT_PROD_URL` / `DEFAULT_DEV_URL` from config barrel — internal-only, consumers should use `DEFAULT_BASE_URL`
- `src/http/fetch-adapter.ts` — single-line type re-export indirection replaced by direct import
- Stale `src/cli.ts` coverage exclude from `vitest.config.ts`

### Fixed
- `retranslate` test used phantom `force` option not in `RetranslateOptions` type — corrected to `createNewVersion`

## [0.20.3] - 2026-05-18

### Added
- `ResponseValidationError` and `isResponseValidationError` re-exported from `@uluops/registry-sdk/errors` — consumers can now catch schema-drift errors without importing `@uluops/sdk-core` directly
- `stars` namespace added to `operations/index.ts` barrel export
- `login()` JSDoc expanded with `@returns`, `@throws` for API-key guard and invalid credentials
- `logout()` JSDoc documenting local-only semantics and silent no-op behavior
- Inline JSDoc on all `EffectivenessMetrics` fields (issueYield, falsePositiveRate, epistemicDensity, etc.)
- Inline JSDoc on all `HttpClientConfig` fields (timeout, retries, debug, onTokenRefresh, sessionToken)
- Constants section in README documenting `MAX_YAML_SIZE` and `SDK_VERSION` exports from `/config` sub-path
- Client-side `validateDefinitionType()` guard on `definitions.list()` — invalid `type` query param now produces actionable error instead of opaque server rejection

### Fixed
- `ResponseValidationError` README error table referenced wrong import path (`@uluops/sdk-core/errors` → `@uluops/registry-sdk/errors`)
- `login()` on API-key-authenticated client now throws immediately instead of firing a live HTTP request
- `SPEC-zod-validation.md` marked as completed (v0.16.0) — was presenting 98%-complete work as a future plan

## [0.20.2] - 2026-05-18

### Added
- `LoginResult` exported type — `login()` return type is now a named interface instead of anonymous inline object
- `GetDefinitionOptions` documented in README with `includeYaml`, `includeRuntime`, `includeRefs` flags
- `client.getHttpClient()` documented in README Advanced Usage section
- Unstar with version test coverage

### Fixed
- `onTokenRefresh` callback now forwarded to JwtSessionAuth after `login()` — previously lost
- `prepublishOnly` script uses ESM-safe `fs.readFileSync` + `JSON.parse` instead of CJS `require()`
- CHANGELOG version gap (0.12-0.15) explained with stub entry
- SAFETY comment on Zod `z.record` key narrowing transform in `ecosystemOverviewSchema`

## [0.20.1] - 2026-05-18

### Added
- Function overloads on `versions.diff()` — callers now get narrowed return types (`VersionDiff`, `VersionFieldDiff`, `VersionUnifiedDiff`, or `VersionDiffSummary`) based on options passed
- `retryMutations: true` on `executions.record()` and `stars.star()` — idempotent POST operations now retry on transient 502/503 errors
- `validateShortString()` input validation on `target` and `model` parameters in render operations
- `npm audit --audit-level=high --omit=dev` gate in `prepublishOnly` script
- 5 analytics validation rejection tests (getEffectiveness, getHealth, compare, getDiffImpact)

### Fixed
- Login temp client now forwards user-configured timeout instead of using default
- Replaced unnecessary dynamic import in `login()` with existing static import
- YAML boundary test used wrong value (102400 → MAX_YAML_SIZE)
- `files` field now includes README.md and CHANGELOG.md in published tarball
- `archived` status value added to README definitions.list() param table
- `ValidationFieldError` type added to README TypeScript Support section
- npm audit fix: resolved all devDependency CVEs (flatted, minimatch, picomatch, rollup, vite)

## [0.20.0] - 2026-05-18

### Added
- `client.stars` namespace — star/unstar definitions and check star status (`getStatus`, `star`, `unstar`). Per-user per-definition, all idempotent. Matches existing Registry API star endpoints.
- `StarResult` type and `starResultSchema` Zod validation schema
- `ValidationFieldError` type exported from main entry — renamed from `ValidationError` response interface to avoid collision with the SDK's `ValidationError` error class

### Changed
- `SDK_VERSION` updated to 0.20.0

## [0.19.0] - 2026-05-15

### Changed
- **BREAKING:** `client.forks.getLineage()` renamed to `client.forks.getAncestry()` — resolves naming collision where `forks.getLineage()` (flat fork ancestry chain) and `analytics.getLineage()` (recursive version tree with metrics) shared a method name for fundamentally different operations. Identified by name-game pipeline with 4/4 cognitive lens convergence.
- `SDK_VERSION` updated to 0.19.0

## [0.18.0] - 2026-05-09

### Added
- Export `Provenance`, `AuthorshipType`, `ContributorRole`, `ActorType`, `Contributor` types from main entry — consumers can now construct provenance objects for create/update without `as any`
- Export `DefinitionListResponse`, `ForkListResponse`, `ModelsListResponse`, `ProvidersListResponse`, `AliasesListResponse` operation response types from main entry
- Export all 11 error type guards (`isUnauthorizedError`, `isForbiddenError`, `isPayloadTooLargeError`, `isServiceUnavailableError`, `isNetworkError`, `isTimeoutError`) — previously only 5 of 11 were exported
- Export Zod response validation schemas from `@uluops/registry-sdk/types` subpath (41 schemas in `response-schemas.ts`)
- `ForkDefinitionBody.targetOrgSlug` — optional field for cross-org forking (matches API schema)
- Input validation on `models.get()` — rejects empty provider/modelId
- Input validation on `models.resolveAlias()` — rejects empty alias
- Input validation on `analytics.compare()` — validates each version string format
- Input validation on `analytics.getEffectiveness()` and `analytics.getHealth()` — validates optional version param
- Input validation on `versions.list()` — validates pagination params (limit/offset)
- `prepublishOnly` script validates `SDK_VERSION` matches `package.json` version

### Fixed
- `SDK_VERSION` constant updated from 0.16.1 to 0.18.0 (was 2 versions behind `package.json`)
- Fork test and README corrected: `newName` → `name` to match API schema and TypeScript type
- `forkResponseSchema` refactored to reuse `definitionSchema` instead of inline 30-field duplicate that had drifted (`.nullish()` vs `.nullable().optional()`)

## [0.17.0] - 2026-05-02

### Added
- `render.get()` now accepts `"latest"` as a version — resolves to the latest published version server-side
- `buildDefinitionPath()` gains `{ allowLatest: true }` option for read operations that support version aliases

### Changed
- `validateVersion()` error message clarified: `Must be semver format (X.Y.Z)` (unchanged behavior — strict semver only; "latest" is handled at the path-building layer, not validation)

## [0.16.1] - 2026-05-01

### Fixed
- Widen `Model`, `ModelCapabilities`, `DependencyGraph`, `ForkLineage`, and `ForkListResponse` schemas and TypeScript interfaces to match actual API responses — upstream-synced models omit `displayName`, `description`, `providerModelId`, `createdAt`, `updatedAt`, and some capability flags; dependency/fork endpoints return sparse objects for definitions without relationships
- Analytics `definitionRef.version` made optional — cross-version analytics endpoints (evolution, translation, compare) don't always include a version field

## [0.16.0] - 2026-05-01

### Added
- **Zod response validation on all 39 HTTP operations** (up from 8) — every API response is now runtime-validated against a Zod schema before reaching consumer code. Coverage: 8/40 (20%) → 39/40 (98%). Only `definitions.delete` (204 void) is intentionally unvalidated.
- `src/types/response-schemas.ts` — 41 Zod schemas covering definitions, versions, models, forks, dependencies, users, validation, render, translation, analytics, and version diffs
- `DateTimeStringSchema` / `NullableDateTimeSchema` shared datetime primitives (ISO 8601 + bare date format)
- Conditional schema selection for `versions.diff()` — selects the correct schema from 5 shapes based on `full` and `format` parameters
- Recursive `lineageNodeSchema` via `z.lazy()` with explicit `z.ZodType<LineageNode>` annotation
- `createApiResponseSchema()` and `createListResponseSchema()` factory functions for test infrastructure
- Contract test helpers (`test/contract-helpers.ts`): 10 mock data factories with `STRICT_CONTRACTS` safeParse guard, `mockValidatedEndpoint()` / `mockValidatedListEndpoint()` nock helpers
- Response schema unit tests (`test/response-schemas.test.ts`): 30 positive/negative schema validation tests
- 8 `ResponseValidationError` integration tests verifying schema wiring catches malformed API responses

### Changed
- Existing test mock data updated to match Zod schema contracts — 33 mock fixtures corrected (field names, shapes, required fields)

### Removed
- Dead `src/utils/` module (3 files) — re-exported from `@uluops/sdk-core` with zero internal references

## [0.12.0] through [0.15.x]

These versions were published before the changelog was established. Changes included SDK-core extraction, auth strategy refactoring, analytics operations, and response schema validation. See git history for details.

## [0.11.2] - 2026-04-09

### Fixed
- `definitionSchema.yaml` field changed from required (`z.string()`) to optional (`z.string().nullish()`) — the API omits `yaml` from responses unless `include_yaml: true`, causing Zod validation failures on every SDK call after Zod 3.25.x upgrade
- Updated `Definition` interface to match: `yaml?: string | null`

## [0.1.0] - 2026-02-05

### Added
- `RegistryClient` with full CRUD operations for definitions, versions, validation, dependencies, forks, executions, translation, models, users, and render
- `RegistryHttpClient` with native fetch, retry logic with exponential backoff and jitter, and timeout handling via AbortController
- Authentication support for API key (`ulr_` prefix) and JWT session tokens with format validation
- Comprehensive error hierarchy: `ValidationError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError`, `PayloadTooLargeError`, `UnprocessableError`, `RateLimitError`, `ServiceUnavailableError`, `NetworkError`, `TimeoutError`
- Rate limit info exposure via `getRateLimitInfo()` (returns defensive copy)
- Configuration loading from environment variables and `.uluops/credentials.json` with multi-profile support
- Zod runtime response validation wired into definition and execution operations
- Optional Zod schema parameter on `request()` and `requestRaw()` for consumer-side validation
- Response envelope validation — `doFetch()` verifies `{ data: ... }` wrapper from API
- Subpath exports: `@uluops/registry-sdk/types`, `/errors`, `/config`
- TypeScript strict mode with full type declarations
- `isAuthenticated()` and `getAuthType()` convenience methods on `RegistryClient`
- Client-side input validation: definition type, name, version, UUID, pagination, YAML size
- NODE_ENV-based URL resolution (production default, localhost in development)
- Dynamic `SDK_VERSION` read from `package.json` at runtime
- ESLint with typescript-eslint configuration
- 375 tests across 9 test suites covering errors, HTTP client, validators, operations, loaders, helpers, auth strategies, and logger

### Fixed
- Handle 204 No Content responses in `doFetch()` (prevents `response.json()` crash on DELETE)
- URL-encode path segments in model operations (provider, modelId, alias)
- Execution types aligned with OpenAPI spec (`totalCount`, `recentCount`, `windowMinutes`)
- Definition create/update operations now validate YAML size before sending
- `validateCredentials()` throws `ValidationError` (extends `RegistryApiError`) instead of plain `Error`
- Credential loading warns on corrupt `credentials.json` regardless of debug mode

### Changed
- Only GET requests retry by default; mutations require explicit `retryMutations: true` opt-in
- `deepClone` uses native `structuredClone` instead of custom recursive implementation
- Validators throw `ValidationError` with structured details (`field`, `value`, constraints)
- Production URL: `registry.uluops.ai` (was `registry.uluops.dev`)

### Security
- Strip server-internal keys (`stack`, `sql`, `trace`, `hostname`, etc.) from error details
- `Accept` and `X-Content-Type-Options: nosniff` headers on all HTTP requests
- Sensitive field sanitization in debug logger output
- Stricter API key validation (minimum length, character pattern)
