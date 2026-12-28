import type { LanguageCode } from '@leyyo/core';
import type { I18nCatalogType } from './i18n-catalog-type.ts';

/**
 * A text in every language it has: `{ tr: 'Görev no', en: 'Task no' }`; the keys are codes of
 * ISO 639-1 (`LanguageCode` of `@leyyo/core`).
 * @see ISO 639-1
 */
export type I18nValue = Readonly<Record<string, string>>;

/**
 * The texts of a model or a project as the text server produced them, loaded whole by services: an
 * enum (`company.project.TaskStatus`), a project's errors (`company.project#errors`), an entity's
 * parts (`company.project.Task#meta`, `#properties`, `#actions`) or a project's own texts
 * (`company.project`). How the server makes them (shared catalogs, references, variations) is its
 * own business, not leyyo's.
 */
export interface I18nCatalog {
  readonly name: string;
  readonly type: I18nCatalogType;
  readonly values: Readonly<Record<string, I18nValue>>;
}

/**
 * The text fields of one record (the name of a product), read record by record, never whole: one
 * by `(entity, key)`. `key` is the record's identity in the company's own format (`3425678|03`);
 * leyyo never parses it.
 */
export interface I18nResource {
  /** The entity's FQN (or a URN). */
  readonly entity: string;
  readonly key: string;
  readonly values: Readonly<Record<string, I18nValue>>;
}

/**
 * The catalogs an application reads together (`company.project.web-ui`): a read of a bundle gives
 * every catalog of it, resolved. Resources are never in a bundle.
 */
export interface I18nBundle {
  readonly name: string;
  readonly catalogs: readonly string[];
}

/**
 * The variations of a read: the values given per dimension, e.g.
 * `{ tenant: ['acme'], device: ['mobile', 'tablet'] }`. The dimensions belong to the application;
 * the client sends them in the query and the text server applies them.
 */
export type I18nVariations = Readonly<Record<string, readonly string[]>>;

/** Resolved texts in every language: `{ key: { tr: '…', en: '…' } }`. */
export type I18nDoc = Readonly<Record<string, I18nValue>>;

/** Resolved texts of one language: `{ key: text }`. */
export type I18nPlain = Readonly<Record<string, string>>;

/** A resource resolved in every language, in a list. */
export interface I18nResourceDoc {
  readonly key: string;
  readonly values: I18nDoc;
}

/** A resource resolved for a language, in a list. */
export interface I18nResourcePlain {
  readonly key: string;
  readonly texts: I18nPlain;
}

/** Catalogs that changed, resolved without variations; a removed one is `{}`. */
export interface I18nCatalogsChange {
  readonly catalogs: Readonly<Record<string, I18nDoc>>;
  /**
   * The bundles that hold each changed catalog, for a notifier that sends by bundle; only between
   * the text server and its notifiers, never sent.
   */
  readonly bundles?: Readonly<Record<string, readonly string[]>>;
}

/** Resources of an entity that changed, resolved without variations; a removed one is `{}`. */
export interface I18nResourcesChange {
  readonly entity: string;
  readonly values: Readonly<Record<string, I18nDoc>>;
}

/** A bundle that changed: its catalogs now; none when it was removed. */
export interface I18nBundleChange {
  readonly bundle: string;
  readonly catalogs: readonly string[];
}

/** A resource a service owns, sent to the text server (the `app` mode). */
export interface I18nResourcePut {
  readonly entity: string;
  readonly key: string;
  readonly values: Readonly<Record<string, I18nValue>>;
}

/**
 * Tells of the changes of a text server: over a broker (`@leyyo/i18n-broker`) or a webhook
 * (`@leyyo/i18n-webhook`); a text server calls its notifiers on every change.
 */
export interface I18nNotifier {
  /** For the logs. */
  readonly name: string;
  catalogsChanged(change: I18nCatalogsChange): Promise<void>;
  resourcesChanged(change: I18nResourcesChange): Promise<void>;
  bundleChanged(change: I18nBundleChange): Promise<void>;
}

/**
 * The languages of a text server (decided 2026-11-09): `editable` are written, `publishable` (a
 * part of them) are read, `default` (one of those) is what a read gets when its language is not
 * published, and every text has it. `aliases` read a language as another: `{ az: 'tr' }`, the key
 * not published, the value published.
 */
export interface I18nLanguages {
  readonly editable: readonly LanguageCode[];
  readonly publishable: readonly LanguageCode[];
  readonly default: LanguageCode;
  readonly aliases?: Readonly<Partial<Record<LanguageCode, LanguageCode>>>;
}

/** What a client needs to resolve a language as the server does. */
export interface I18nLanguageMap {
  readonly publishable: readonly LanguageCode[];
  readonly default: LanguageCode;
  readonly aliases: Readonly<Partial<Record<LanguageCode, LanguageCode>>>;
}
