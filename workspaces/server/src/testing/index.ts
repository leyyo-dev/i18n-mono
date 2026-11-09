import type { TextResourcePut } from '@leyyo/i18n';
import type { TextReader, TextSender } from '@leyyo/i18n-client';
import { textResolver } from '@leyyo/i18n';
import { textServer, type TextServer } from '../text-server.ts';

/** The docs of each name in a language. */
const plainOf = (
  docs: Readonly<Record<string, Readonly<Record<string, Readonly<Record<string, string>>>>>>,
  language: string,
): Record<string, Record<string, string>> =>
  Object.fromEntries(
    Object.entries(docs).map(([name, doc]) => [name, textResolver.plain(doc, language)]),
  );

/**
 * The text server as the reader of the text client, in the process and without HTTP (the leyyo
 * `prv.6.10` rule): `textClient.configure({ mode: 'server', reader: memoryTextReader() })`. It
 * gives what the routes of `TextReadApi` give.
 */
export function memoryTextReader(server: TextServer = textServer): TextReader {
  return {
    bundles: (names, variations) => server.bundles(names, variations),
    catalogs: (names, variations) => server.catalogs(names, variations),
    catalogTexts: async (names, language, variations) =>
      plainOf(await server.catalogs(names, variations), language),
    resources: (entity, keys, variations) => server.pick(entity, keys, variations),
    resourceTexts: async (entity, keys, language, variations) =>
      plainOf(await server.pick(entity, keys, variations), language),
  };
}

/** The text server as the sender of a service in the `app` mode, in the process. */
export function memoryTextSender(server: TextServer = textServer): TextSender {
  return {
    send: async (resource: TextResourcePut) => {
      await server.putResource(resource, 'memory');
    },
  };
}
