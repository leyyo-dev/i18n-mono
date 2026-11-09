import { DeveloperError } from '@leyyo/core';

/**
 * Headers sent with every request of a text channel, made per request: an API key, a signature,
 * anything the target wants. A token goes as `tokenProvider` of the `HttpClient` instead (it
 * makes the JWT for each request and writes `Authorization: Bearer ...`); `Authorization` and the
 * correlation header are written only by the client, which refuses them here.
 */
export type TextHttpHeaders = () =>
  Readonly<Record<string, string>> | Promise<Readonly<Record<string, string>>>;

/** Headers a text channel writes itself. */
const OWN = new Set(['content-type', 'content-length', 'host']);

/** Ready-made `TextHttpHeaders`. */
export interface TextHttpAuth {
  /**
   * An API key in the `Api-Key` header (custom headers carry no `X-` prefix), or in another one;
   * the key may be read anew for every request.
   */
  apiKey(key: string | (() => string | Promise<string>), header?: string): TextHttpHeaders;
  /**
   * The headers of a request, checked: never one a channel writes itself.
   * @throws {DeveloperError} `leyyo.i18n.http.reserved-header`.
   */
  resolve(headers: TextHttpHeaders | undefined): Promise<Readonly<Record<string, string>>>;
}

class TextHttpAuthImpl implements TextHttpAuth {
  apiKey(key: string | (() => string | Promise<string>), header = 'Api-Key'): TextHttpHeaders {
    return async () => ({ [header]: typeof key === 'string' ? key : await key() });
  }

  async resolve(headers: TextHttpHeaders | undefined): Promise<Readonly<Record<string, string>>> {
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

/** Ready-made headers of the text channels: `headers: textHttpAuth.apiKey(process.env.KEY)`. */
export const textHttpAuth: TextHttpAuth = new TextHttpAuthImpl();

/** Options of the HTTP channels: `httpTextReader`, `httpTextSender`. */
export interface TextHttpOptions {
  /** Headers of every request (an API key); the token comes from the client's `tokenProvider`. */
  readonly headers?: TextHttpHeaders;
}
