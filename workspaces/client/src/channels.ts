import type { I18nDoc, I18nLanguageMap, I18nPlain, I18nResourcePut } from '@leyyo/i18n';

/** The variations of a read as query values, sorted: `{ device: ['mobile', 'tablet'] }`. */
export type I18nQuery = Readonly<Record<string, readonly string[]>>;

/**
 * How the text client reads the text server (`httpI18nReader` of `@leyyo/i18n-http`). A name or key
 * the server does not have is left out of an answer.
 */
export interface I18nReader {
  /** The published languages, the default and the aliases of the server. */
  languages(): Promise<I18nLanguageMap>;
  /** The catalogs of the bundles, flattened, in every language. */
  bundles(names: readonly string[], variations: I18nQuery): Promise<Record<string, I18nDoc>>;
  /** The catalogs in every language. */
  catalogs(names: readonly string[], variations: I18nQuery): Promise<Record<string, I18nDoc>>;
  /** The catalogs in a language. */
  catalogTexts(
    names: readonly string[],
    language: string,
    variations: I18nQuery,
  ): Promise<Record<string, I18nPlain>>;
  /** The resources of an entity by key, in every language. */
  resources(
    entity: string,
    keys: readonly string[],
    variations: I18nQuery,
  ): Promise<Record<string, I18nDoc>>;
  /** The resources of an entity by key, in a language. */
  resourceTexts(
    entity: string,
    keys: readonly string[],
    language: string,
    variations: I18nQuery,
  ): Promise<Record<string, I18nPlain>>;
}

/**
 * How a service in the `app` mode sends the resources it owns to the text server: over HTTP
 * (`httpI18nSender` of `@leyyo/i18n-http`) or a broker (`brokerI18nSender` of `@leyyo/i18n-broker`).
 */
export interface I18nSender {
  send(resource: I18nResourcePut): Promise<void>;
}
