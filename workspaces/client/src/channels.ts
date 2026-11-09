import type { TextDoc, TextLanguageMap, TextPlain, TextResourcePut } from '@leyyo/i18n';

/** The variations of a read as query values, sorted: `{ device: ['mobile', 'tablet'] }`. */
export type TextQuery = Readonly<Record<string, readonly string[]>>;

/**
 * How the text client reads the text server (`httpTextReader` of `@leyyo/i18n-http`). A name or key
 * the server does not have is left out of an answer.
 */
export interface TextReader {
  /** The published languages, the default and the aliases of the server. */
  languages(): Promise<TextLanguageMap>;
  /** The catalogs of the bundles, flattened, in every language. */
  bundles(names: readonly string[], variations: TextQuery): Promise<Record<string, TextDoc>>;
  /** The catalogs in every language. */
  catalogs(names: readonly string[], variations: TextQuery): Promise<Record<string, TextDoc>>;
  /** The catalogs in a language. */
  catalogTexts(
    names: readonly string[],
    language: string,
    variations: TextQuery,
  ): Promise<Record<string, TextPlain>>;
  /** The resources of an entity by key, in every language. */
  resources(
    entity: string,
    keys: readonly string[],
    variations: TextQuery,
  ): Promise<Record<string, TextDoc>>;
  /** The resources of an entity by key, in a language. */
  resourceTexts(
    entity: string,
    keys: readonly string[],
    language: string,
    variations: TextQuery,
  ): Promise<Record<string, TextPlain>>;
}

/**
 * How a service in the `app` mode sends the resources it owns to the text server: over HTTP
 * (`httpTextSender` of `@leyyo/i18n-http`) or a broker (`brokerTextSender` of `@leyyo/i18n-broker`).
 */
export interface TextSender {
  send(resource: TextResourcePut): Promise<void>;
}
