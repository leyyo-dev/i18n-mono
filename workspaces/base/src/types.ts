import type { LanguageCode } from '@leyyo/core';
import type { TextCatalogType } from './text-catalog-type.ts';

/**
 * A text in every language it has: `{ tr: 'Görev no', en: 'Task no' }`; the keys are codes of
 * ISO 639-1 (`LanguageCode` of `@leyyo/core`).
 */
export type TextValue = Readonly<Record<string, string>>;

/** A text taken from another catalog, under another key: `{ $ref: 'company.global-ids', key: 'uuid' }`. */
export interface TextRef {
  readonly $ref: string;
  readonly key: string;
}

/**
 * Texts that replace others when the criteria of a read match: every key of `criteria` is given by
 * the read with a value in its list. Its values hold only the languages that change.
 */
export interface TextVariation {
  readonly criteria: Readonly<Record<string, readonly string[]>>;
  readonly values: Readonly<Record<string, Readonly<Partial<Record<string, string>>>>>;
}

/**
 * The texts of a model or a project, loaded whole by services: an enum
 * (`company.project.TaskStatus`), a project's errors (`company.project#errors`), an entity's
 * parts (`company.project.Task#meta`, `#properties`, `#actions`) or a project's own texts
 * (`company.project`).
 */
export interface TextCatalog {
  readonly name: string;
  readonly type: TextCatalogType;
  /** Catalogs whose keys it takes, in order; a later one wins, its own values win over all. */
  readonly inherits?: readonly string[];
  readonly values: Readonly<Record<string, TextValue | TextRef>>;
  readonly variations?: readonly TextVariation[];
}

/**
 * The text fields of one record (the name of a product), read record by record, never whole: one
 * by `(entity, key)`. `key` is the record's identity in the company's own format (`3425678|03`);
 * leyyo never parses it.
 */
export interface TextResource {
  /** The entity's FQN (or a URN). */
  readonly entity: string;
  readonly key: string;
  readonly values: Readonly<Record<string, TextValue>>;
  readonly variations?: readonly TextVariation[];
}

/**
 * The catalogs an application reads together (`company.project.web-ui`): a read of a bundle gives
 * every catalog of it, resolved. Resources are never in a bundle.
 */
export interface TextBundle {
  readonly name: string;
  readonly catalogs: readonly string[];
}

/**
 * The variations of a read: the values given per dimension, e.g.
 * `{ tenant: ['acme'], device: ['mobile', 'tablet'] }`. The dimensions belong to the application.
 */
export type TextVariations = Readonly<Record<string, readonly string[]>>;

/** Resolved texts in every language: `{ key: { tr: '…', en: '…' } }`. */
export type TextDoc = Readonly<Record<string, TextValue>>;

/** Resolved texts of one language: `{ key: text }`. */
export type TextPlain = Readonly<Record<string, string>>;

/** A resource resolved in every language, in a list. */
export interface TextResourceDoc {
  readonly key: string;
  readonly values: TextDoc;
}

/** A resource resolved for a language, in a list. */
export interface TextResourcePlain {
  readonly key: string;
  readonly texts: TextPlain;
}

/** Catalogs that changed, resolved without variations; a removed one is `{}`. */
export interface TextCatalogsChange {
  readonly catalogs: Readonly<Record<string, TextDoc>>;
  /**
   * The bundles that hold each changed catalog, for a notifier that sends by bundle; only between
   * the text server and its notifiers, never sent.
   */
  readonly bundles?: Readonly<Record<string, readonly string[]>>;
}

/** Resources of an entity that changed, resolved without variations; a removed one is `{}`. */
export interface TextResourcesChange {
  readonly entity: string;
  readonly values: Readonly<Record<string, TextDoc>>;
}

/** A bundle that changed: its catalogs now; none when it was removed. */
export interface TextBundleChange {
  readonly bundle: string;
  readonly catalogs: readonly string[];
}

/** A resource a service owns, sent to the text server (the `app` mode). */
export interface TextResourcePut {
  readonly entity: string;
  readonly key: string;
  readonly values: Readonly<Record<string, TextValue>>;
  readonly variations?: readonly TextVariation[];
}

/**
 * Tells of the changes of a text server: over a broker (`@leyyo/i18n-broker`) or a webhook
 * (`@leyyo/i18n-http`). `textServer.notify(notifier)` adds one.
 */
export interface TextNotifier {
  /** For the logs. */
  readonly name: string;
  catalogsChanged(change: TextCatalogsChange): Promise<void>;
  resourcesChanged(change: TextResourcesChange): Promise<void>;
  bundleChanged(change: TextBundleChange): Promise<void>;
}

/**
 * The languages of a text server (decided 2026-11-09): `editable` are written, `publishable` (a
 * part of them) are read, `default` (one of those) is what a read gets when its language is not
 * published, and every text has it. `aliases` read a language as another: `{ az: 'tr' }`, the key
 * not published, the value published.
 */
export interface TextLanguages {
  readonly editable: readonly LanguageCode[];
  readonly publishable: readonly LanguageCode[];
  readonly default: LanguageCode;
  readonly aliases?: Readonly<Partial<Record<LanguageCode, LanguageCode>>>;
}

/** What a client needs to resolve a language as the server does. */
export interface TextLanguageMap {
  readonly publishable: readonly LanguageCode[];
  readonly default: LanguageCode;
  readonly aliases: Readonly<Partial<Record<LanguageCode, LanguageCode>>>;
}
