import type { I18nHttpHeaders } from '@leyyo/i18n';

/** Options of the HTTP channels: `httpI18nReader`, `httpI18nSender`. */
export interface I18nHttpOptions {
  /** Headers of every request (an API key); the token comes from the client's `tokenProvider`. */
  readonly headers?: I18nHttpHeaders;
}
