import type { TextCatalogType } from './text-catalog-type.ts';

/** A language code: `tr`, `en`, `tr-TR`. */
export type LanguageCode = string;

/** A text in every language it has: `{ tr: 'Görev no', en: 'Task no' }`. */
export type TextValue = Readonly<Record<LanguageCode, string>>;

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
  readonly values: Readonly<Record<string, Readonly<Partial<Record<LanguageCode, string>>>>>;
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

/** The criteria of a read: one value per dimension, e.g. `{ tenant: 'acme', device: 'mobile' }`. */
export type TextCriteria = Readonly<Record<string, string>>;

/** Resolved texts of one language: `{ key: text }`. */
export type ResolvedTexts = Readonly<Record<string, string>>;

/** The catalogs of a bundle, resolved for a language: `{ [catalog]: { key: text } }`. */
export interface ResolvedBundle {
  readonly bundle: string;
  readonly language: LanguageCode;
  readonly roots: Readonly<Record<string, ResolvedTexts>>;
}

/** A resource resolved for a language, in a list. */
export interface ResolvedResource {
  readonly key: string;
  readonly texts: ResolvedTexts;
}
