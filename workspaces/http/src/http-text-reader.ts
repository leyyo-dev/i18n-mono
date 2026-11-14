import { HttpClient, httpClients } from '@leyyo/http';
import { textHttpAuth, type TextDoc, type TextLanguageMap, type TextPlain } from '@leyyo/i18n';
import type { TextQuery, TextReader } from '@leyyo/i18n-client';
import type { TextHttpOptions } from './text-http-options.ts';

/** Reads the routes of `TextReadApi` through an `HttpClient` of `@leyyo/http`. */
class HttpTextReader implements TextReader {
  private readonly _ref: HttpClient | string;
  private readonly _options: TextHttpOptions;
  private _client: HttpClient | undefined;

  constructor(ref: HttpClient | string, options: TextHttpOptions) {
    this._ref = ref;
    this._options = options;
  }

  async languages(): Promise<TextLanguageMap> {
    const answer = await this._http().get<TextLanguageMap>('/leyyo/texts/languages', {
      headers: await textHttpAuth.resolve(this._options.headers),
    });
    return answer.body;
  }

  bundles(names: readonly string[], variations: TextQuery): Promise<Record<string, TextDoc>> {
    return this._get('/leyyo/texts/bundles', names, variations);
  }

  catalogs(names: readonly string[], variations: TextQuery): Promise<Record<string, TextDoc>> {
    return this._get('/leyyo/texts/catalogs', names, variations);
  }

  catalogTexts(
    names: readonly string[],
    language: string,
    variations: TextQuery,
  ): Promise<Record<string, TextPlain>> {
    return this._get(`/leyyo/texts/${encodeURIComponent(language)}/catalogs`, names, variations);
  }

  resources(
    entity: string,
    keys: readonly string[],
    variations: TextQuery,
  ): Promise<Record<string, TextDoc>> {
    return this._pick(
      `/leyyo/texts/resources/${encodeURIComponent(entity)}/pick`,
      keys,
      variations,
    );
  }

  resourceTexts(
    entity: string,
    keys: readonly string[],
    language: string,
    variations: TextQuery,
  ): Promise<Record<string, TextPlain>> {
    return this._pick(
      `/leyyo/texts/${encodeURIComponent(language)}/resources/${encodeURIComponent(entity)}/pick`,
      keys,
      variations,
    );
  }

  private async _get<T>(
    path: string,
    names: readonly string[],
    variations: TextQuery,
  ): Promise<Record<string, T>> {
    const answer = await this._http().get<Record<string, T>>(path, {
      query: { ...variations, names },
      headers: await textHttpAuth.resolve(this._options.headers),
    });
    return answer.body;
  }

  private async _pick<T>(
    path: string,
    keys: readonly string[],
    variations: TextQuery,
  ): Promise<Record<string, T>> {
    const answer = await this._http().post<Record<string, T>>(
      path,
      { keys },
      { query: variations, headers: await textHttpAuth.resolve(this._options.headers) },
    );
    return answer.body;
  }

  private _http(): HttpClient {
    this._client ??= this._ref instanceof HttpClient ? this._ref : httpClients.get(this._ref);
    return this._client;
  }
}

/**
 * The reader of the text client over HTTP: the `HttpClient` whose `baseUrl` is the text server,
 * or the name it was attached under, found on first use:
 * `textClient.configure({ mode: 'server', reader: httpTextReader('texts') })`. A JWT comes from
 * the client's `tokenProvider`; other headers (an API key) from `options.headers`.
 */
export function httpTextReader(
  ref: HttpClient | string,
  options: TextHttpOptions = {},
): TextReader {
  return new HttpTextReader(ref, options);
}
