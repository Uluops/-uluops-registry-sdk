import { describe, it, expectTypeOf } from 'vitest';
import type { z } from 'zod';
import {
  forkLineageSchema,
  forkLineageHopSchema,
  forkListResponseSchema,
  versionListItemSchema,
  retranslateResultSchema,
  modelCapabilitiesSchema,
  renderResultSchema,
  validationResultSchema,
  definitionListItemSchema,
  paneThemeFileSchema,
  paneThemeResultSchema,
} from '../../src/types/response-schemas.js';
import { renderClosureSchema } from '../../src/types/schemas.js';
import type { RenderResult, RenderStack, RenderClosure, ValidationResult, ValidationFieldError } from '../../src/index.js';
import type { ForkLineage, ForkLineageHop } from '../../src/types/forks.js';
import type { DependencyNode, Dependent, FlatDep, ForkEntry, ForkListDefinition } from '../../src/index.js';
import type { VersionListItem } from '../../src/types/versions.js';
import type { RetranslateResult } from '../../src/operations/translation.js';
import type { ModelCapabilities } from '../../src/types/models.js';
import type { DefinitionListItem, DefinitionListEpistemicNature } from '../../src/index.js';
import type { PaneThemeFile, PaneThemeItemError } from '../../src/index.js';

/**
 * Drift guard (consumer-validate run #41, dx-validator auto-fail): the Zod
 * response schemas are the wire truth, but several public types are
 * hand-maintained interfaces — and twice now a schema gained fields the
 * interface never did (`VersionListItem.createdByName/provenance` predates
 * this release; `status` and `ForkLineage.chain/depth/root` recurred in it).
 * `tsc` passes silently on that drift because extra properties are
 * structurally compatible with a narrower declared type.
 *
 * KEY-SET EQUALITY is the assertion that structural widening cannot slip
 * past: if a schema gains a field the interface lacks (or vice versa), the
 * key unions differ and this file stops compiling. Add a line here whenever a
 * response schema gets a hand-maintained public twin.
 */
describe('response schema ↔ public type drift guard', () => {
  it('PaneThemeFile keys match the schema (sprite studio SS7-2b b1)', () => {
    expectTypeOf<keyof z.infer<typeof paneThemeFileSchema>>().toEqualTypeOf<keyof PaneThemeFile>();
    expectTypeOf<keyof z.infer<typeof paneThemeFileSchema>['icon']>().toEqualTypeOf<keyof PaneThemeFile['icon']>();
    expectTypeOf<z.infer<typeof paneThemeFileSchema>['outranks']>().toEqualTypeOf<PaneThemeFile['outranks']>();
    expectTypeOf<z.infer<typeof paneThemeFileSchema>['binds']>().toEqualTypeOf<PaneThemeFile['binds']>();
    expectTypeOf<z.infer<typeof paneThemeFileSchema>['org']>().toEqualTypeOf<PaneThemeFile['org']>();
    expectTypeOf<z.infer<typeof paneThemeFileSchema>['notes']>().toEqualTypeOf<PaneThemeFile['notes']>();
    // The batch error item: the operation casts its results, so only this line checks the error's shape.
    type ErrorItem = Extract<z.infer<typeof paneThemeResultSchema>, { error: unknown }>['error'];
    expectTypeOf<ErrorItem>().toEqualTypeOf<PaneThemeItemError>();
  });

  it('DefinitionListItem.epistemicNature matches the schema (0.65.0, registry-api include=epistemicNature)', () => {
    expectTypeOf<NonNullable<z.infer<typeof definitionListItemSchema>['epistemicNature']>>().toEqualTypeOf<DefinitionListEpistemicNature>();
    expectTypeOf<'epistemicNature'>().toMatchTypeOf<keyof DefinitionListItem>();
  });

  it('RenderResult keys match renderResultSchema (0.62.0 renderer fields on both sides)', () => {
    expectTypeOf<keyof z.infer<typeof renderResultSchema>>().toEqualTypeOf<keyof RenderResult>();
  });

  it('RenderStack is importable from the package root and matches the schema', () => {
    expectTypeOf<NonNullable<z.infer<typeof renderResultSchema>['renderStack']>>().toEqualTypeOf<RenderStack>();
  });

  it('ValidationResult and ValidationFieldError keys match validationResultSchema (0.64.0)', () => {
    expectTypeOf<keyof z.infer<typeof validationResultSchema>>().toEqualTypeOf<keyof ValidationResult>();
    expectTypeOf<keyof NonNullable<z.infer<typeof validationResultSchema>['errors']>[number]>().toEqualTypeOf<keyof ValidationFieldError>();
  });

  it('RenderClosure keys match renderClosureSchema (0.64.0)', () => {
    expectTypeOf<keyof z.infer<typeof renderClosureSchema>>().toEqualTypeOf<keyof RenderClosure>();
  });

  it('ForkListDefinition keys match the forks list row, and ForkEntry carries it (0.69.0)', () => {
    type Wire = NonNullable<z.infer<typeof forkListResponseSchema>['forks'][number]['definition']>;
    expectTypeOf<keyof Wire>().toEqualTypeOf<keyof ForkListDefinition>();
    expectTypeOf<NonNullable<ForkEntry['definition']>>().toEqualTypeOf<ForkListDefinition>();
  });

  it('every dependency row type declares namespace and claimed (0.69.0)', () => {
    expectTypeOf<'namespace' | 'claimed'>().toMatchTypeOf<keyof DependencyNode>();
    expectTypeOf<'namespace' | 'claimed'>().toMatchTypeOf<keyof FlatDep>();
    expectTypeOf<'namespace' | 'claimed'>().toMatchTypeOf<keyof Dependent>();
  });

  it('ForkLineage keys match forkLineageSchema', () => {
    expectTypeOf<keyof z.infer<typeof forkLineageSchema>>().toEqualTypeOf<keyof ForkLineage>();
  });

  it('ForkLineageHop keys match forkLineageHopSchema', () => {
    expectTypeOf<keyof z.infer<typeof forkLineageHopSchema>>().toEqualTypeOf<keyof ForkLineageHop>();
  });

  it('VersionListItem keys match versionListItemSchema', () => {
    expectTypeOf<keyof z.infer<typeof versionListItemSchema>>().toEqualTypeOf<keyof VersionListItem>();
  });

  it('ModelCapabilities keys match modelCapabilitiesSchema', () => {
    // The capability the registry serves (`reasoning`) was missing from both until 0.61.0, so
    // this guard could not see it — it catches schema/interface drift, not wire drift. The
    // wire-shape half is test/models-reasoning.test.ts (captured live payloads).
    expectTypeOf<keyof z.infer<typeof modelCapabilitiesSchema>>().toEqualTypeOf<keyof ModelCapabilities>();
  });

  it('control: a z.infer-derived type is drift-proof by construction', () => {
    // RetranslateResult is defined as z.infer of its schema — the pattern that
    // cannot drift. If this line ever fails, the schema import wiring broke.
    expectTypeOf<keyof z.infer<typeof retranslateResultSchema>>().toEqualTypeOf<keyof RetranslateResult>();
  });
});
