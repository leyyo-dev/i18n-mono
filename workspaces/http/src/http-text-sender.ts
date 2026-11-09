import { systemInfo } from '@leyyo/core';
import { HttpClient, httpClients } from '@leyyo/http';
import type { TextResourcePut } from '@leyyo/i18n';
import type { TextSender } from '@leyyo/i18n-client';
import { textHttpAuth, type TextHttpOptions } from './text-http-auth.ts';

/** Writes resources with `PUT /leyyo/text-resources/{entity}/{key}` of the text server. */
class HttpTextSender implements TextSender {
  private readonly _ref: HttpClient | string;
  private readonly _options: TextHttpOptions;
  private _client: HttpClient | undefined;

  constructor(ref: HttpClient | string, options: TextHttpOptions) {
    this._ref = ref;
    this._options = options;
  }

  async send(resource: TextResourcePut): Promise<void> {
    this._client ??= this._ref instanceof HttpClient ? this._ref : httpClients.get(this._ref);
    const by = systemInfo.serviceName;
    await this._client.put(
      `/leyyo/text-resources/${encodeURIComponent(resource.entity)}/${encodeURIComponent(resource.key)}`,
      {
        values: resource.values,
        ...(resource.variations === undefined ? {} : { variations: resource.variations }),
        ...(by === undefined ? {} : { by }),
      },
      { headers: await textHttpAuth.resolve(this._options.headers) },
    );
  }
}

/**
 * The sender of the text client over HTTP (the `app` mode), through the `HttpClient` of the text
 * server or its name: `textClient.configure({ mode: 'app', reader, sender: httpTextSender('texts') })`.
 */
export function httpTextSender(
  ref: HttpClient | string,
  options: TextHttpOptions = {},
): TextSender {
  return new HttpTextSender(ref, options);
}
