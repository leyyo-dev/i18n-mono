import { systemInfo } from '@leyyo/core';
import { HttpClient, httpClients } from '@leyyo/http';
import { i18nHttpAuth, type I18nResourcePut } from '@leyyo/i18n';
import type { I18nSender } from '@leyyo/i18n-client';
import type { I18nHttpOptions } from './i18n-http-options.ts';

/** Writes resources with `PUT /leyyo/i18n/resources/{entity}/{key}` of the text server. */
class HttpI18nSender implements I18nSender {
  private readonly _ref: HttpClient | string;
  private readonly _options: I18nHttpOptions;
  private _client: HttpClient | undefined;

  constructor(ref: HttpClient | string, options: I18nHttpOptions) {
    this._ref = ref;
    this._options = options;
  }

  async send(resource: I18nResourcePut): Promise<void> {
    this._client ??= this._ref instanceof HttpClient ? this._ref : httpClients.get(this._ref);
    const by = systemInfo.serviceName;
    await this._client.put(
      `/leyyo/i18n/resources/${encodeURIComponent(resource.entity)}/${encodeURIComponent(resource.key)}`,
      {
        values: resource.values,
        ...(by === undefined ? {} : { by }),
      },
      { headers: await i18nHttpAuth.resolve(this._options.headers) },
    );
  }
}

/**
 * The sender of the text client over HTTP (the `app` mode), through the `HttpClient` of the text
 * server or its name: `i18nClient.configure({ mode: 'app', reader, sender: httpI18nSender('texts') })`.
 */
export function httpI18nSender(
  ref: HttpClient | string,
  options: I18nHttpOptions = {},
): I18nSender {
  return new HttpI18nSender(ref, options);
}
