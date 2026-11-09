import './guard.ts';

export type { TextQuery, TextReader, TextSender } from './channels.ts';
export type { TextSharedCache } from './text-cache.ts';
export {
  textClient,
  type TextClient,
  type TextClientOptions,
  type TextSourceOptions,
} from './text-client.ts';
