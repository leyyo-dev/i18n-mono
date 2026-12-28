import { HttpClient, HttpClientBodyError, httpClients } from '@leyyo/http';
import { i18nHttpAuth, type I18nDoc, type I18nLanguageMap, type I18nPlain } from '@leyyo/i18n';
import type { I18nQuery, I18nReader } from '@leyyo/i18n-client';
import type { I18nHttpOptions } from './i18n-http-options.ts';

/** Reads the routes of `I18nReadApi` through an `HttpClient` of `@leyyo/http`. */
class HttpI18nReader implements I18nReader {
  private readonly _ref: HttpClient | string;
  private readonly _options: I18nHttpOptions;
  private _client: HttpClient | undefined;

  constructor(ref: HttpClient | string, options: I18nHttpOptions) {
    this._ref = ref;
    this._options = options;
  }

  async languages(): Promise<I18nLanguageMap> {
    const path = '/leyyo/i18n/read/languages';
    const answer = await this._http().get<I18nLanguageMap>(path, {
      headers: await i18nHttpAuth.resolve(this._options.headers),
    });
    const body = this._record(answer.body, 'GET', path);
    if (!Array.isArray(body['publishable'])) {
      throw this._unreadable('GET', path);
    }
    return answer.body;
  }

  bundles(names: readonly string[], variations: I18nQuery): Promise<Record<string, I18nDoc>> {
    return this._get('/leyyo/i18n/read/bundles', names, variations);
  }

  catalogs(names: readonly string[], variations: I18nQuery): Promise<Record<string, I18nDoc>> {
    return this._get('/leyyo/i18n/read/catalogs', names, variations);
  }

  catalogTexts(
    names: readonly string[],
    language: string,
    variations: I18nQuery,
  ): Promise<Record<string, I18nPlain>> {
    return this._get(
      `/leyyo/i18n/read/${encodeURIComponent(language)}/catalogs`,
      names,
      variations,
    );
  }

  resources(
    entity: string,
    keys: readonly string[],
    variations: I18nQuery,
  ): Promise<Record<string, I18nDoc>> {
    return this._pick(
      `/leyyo/i18n/read/resources/${encodeURIComponent(entity)}/pick`,
      keys,
      variations,
    );
  }

  resourceTexts(
    entity: string,
    keys: readonly string[],
    language: string,
    variations: I18nQuery,
  ): Promise<Record<string, I18nPlain>> {
    return this._pick(
      `/leyyo/i18n/read/${encodeURIComponent(language)}/resources/${encodeURIComponent(entity)}/pick`,
      keys,
      variations,
    );
  }

  private async _get<T>(
    path: string,
    names: readonly string[],
    variations: I18nQuery,
  ): Promise<Record<string, T>> {
    const answer = await this._http().get<Record<string, T>>(path, {
      query: { ...variations, names },
      headers: await i18nHttpAuth.resolve(this._options.headers),
    });
    return this._record(answer.body, 'GET', path) as Record<string, T>;
  }

  private async _pick<T>(
    path: string,
    keys: readonly string[],
    variations: I18nQuery,
  ): Promise<Record<string, T>> {
    const answer = await this._http().post<Record<string, T>>(
      path,
      { keys },
      { query: variations, headers: await i18nHttpAuth.resolve(this._options.headers) },
    );
    return this._record(answer.body, 'POST', path) as Record<string, T>;
  }

  /**
   * The answer as a record of texts; anything else (`null`, a string, a list) is a body the text
   * server should not have sent.
   * @throws {HttpClientBodyError} for an answer that is not an object (502).
   */
  private _record(body: unknown, method: string, path: string): Record<string, unknown> {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      throw this._unreadable(method, path);
    }
    return body as Record<string, unknown>;
  }

  /** The error of an answer of the text server that cannot be read. */
  private _unreadable(method: string, path: string): HttpClientBodyError {
    return new HttpClientBodyError({ method, url: `${this._http().baseUrl}${path}` });
  }

  private _http(): HttpClient {
    this._client ??= this._ref instanceof HttpClient ? this._ref : httpClients.get(this._ref);
    return this._client;
  }
}

/**
 * The reader of the text client over HTTP: the `HttpClient` whose `baseUrl` is the text server,
 * or the name it was attached under, found on first use:
 * `i18nClient.configure({ mode: 'server', reader: httpI18nReader('texts') })`. A JWT comes from
 * the client's `tokenProvider`; other headers (an API key) from `options.headers`.
 */
export function httpI18nReader(
  ref: HttpClient | string,
  options: I18nHttpOptions = {},
): I18nReader {
  return new HttpI18nReader(ref, options);
}
