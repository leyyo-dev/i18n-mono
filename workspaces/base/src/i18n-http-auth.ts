import { DeveloperError } from '@leyyo/core';

/**
 * Headers sent with every request of a text channel, made per request: an API key, a signature,
 * anything the target wants. A token goes as `tokenProvider` of the `HttpClient` instead (it
 * makes the JWT for each request and writes `Authorization: Bearer ...`). The headers the channel
 * writes itself (`Content-Type`, `Content-Length`, `Host`) are refused here.
 */
export type I18nHttpHeaders = () =>
  Readonly<Record<string, string>> | Promise<Readonly<Record<string, string>>>;

/** Headers a text channel writes itself. */
const OWN = new Set(['content-type', 'content-length', 'host']);

/** Ready-made `I18nHttpHeaders`. */
export interface I18nHttpAuth {
  /**
   * An API key in the `Api-Key` header (custom headers carry no `X-` prefix), or in another one;
   * the key may be read anew for every request.
   */
  apiKey(key: string | (() => string | Promise<string>), header?: string): I18nHttpHeaders;
  /**
   * The headers of a request, checked: never one a channel writes itself.
   * @throws {DeveloperError} `leyyo.i18n.http.reserved-header`.
   */
  resolve(headers: I18nHttpHeaders | undefined): Promise<Readonly<Record<string, string>>>;
}

class I18nHttpAuthImpl implements I18nHttpAuth {
  apiKey(key: string | (() => string | Promise<string>), header = 'Api-Key'): I18nHttpHeaders {
    return async () => ({ [header]: typeof key === 'string' ? key : await key() });
  }

  async resolve(headers: I18nHttpHeaders | undefined): Promise<Readonly<Record<string, string>>> {
    if (headers === undefined) {
      return {};
    }
    const out = await headers();
    for (const name of Object.keys(out)) {
      if (OWN.has(name.toLowerCase())) {
        throw new DeveloperError(
          'leyyo.i18n.http.reserved-header',
          `${name} is written by the text channel`,
          {
            header: name,
            hint: 'The channel sends JSON and the client sets the length and the host; a value of the headers function would break the request.',
            fix: `Leave ${name} out of headers: () => ({ 'Api-Key': key }); for a token give tokenProvider to the HttpClient.`,
          },
        );
      }
    }
    return out;
  }
}

/**
 * Ready-made headers of the text channels and the webhook notifier:
 * `headers: i18nHttpAuth.apiKey(process.env.KEY)`.
 */
export const i18nHttpAuth: I18nHttpAuth = new I18nHttpAuthImpl();
