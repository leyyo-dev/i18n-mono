import type { TextHttpHeaders } from '@leyyo/i18n';

/** Options of the HTTP channels: `httpTextReader`, `httpTextSender`. */
export interface TextHttpOptions {
  /** Headers of every request (an API key); the token comes from the client's `tokenProvider`. */
  readonly headers?: TextHttpHeaders;
}
