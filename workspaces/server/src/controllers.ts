import { Fqn, type AnyClass, type HandlerContext } from '@leyyo/core';
import { HttpList, type PageQuery } from '@leyyo/common-http';
import {
  TextBundleApi,
  TextCatalogApi,
  textCheck,
  TextReadApi,
  textLanguages,
  textResolver,
  TextResourceApi,
  type BundlePath,
  type CatalogPath,
  type EntityResourcesQuery,
  type LanguageNamesQuery,
  type NamesQuery,
  type PickDocsInput,
  type PickTextsInput,
  type PutBundleInput,
  type PutCatalogInput,
  type PutResourceInput,
  type ResourceDocsQuery,
  type ResourcePath,
  type ResourceTextsQuery,
  type TextBundle,
  type TextCatalog,
  type TextDoc,
  type TextLanguageMap,
  type TextPlain,
  type TextResource,
  type TextResourceDoc,
  type TextResourcePlain,
  type TextVariations,
} from '@leyyo/i18n';
import { Controller, HTTP_REQUEST } from '@leyyo/server';
import { textServer } from './text-server.ts';

/** `{ key: value }` when the value is given, else nothing. */
const given = <K extends string, V>(key: K, value: V | undefined): Partial<Record<K, V>> =>
  (value === undefined ? {} : { [key]: value }) as Partial<Record<K, V>>;

/** The variations of a read: the keys of its query but the reserved ones. */
const variationsOf = (ctx: HandlerContext | undefined): TextVariations =>
  textCheck.variations(ctx?.find(HTTP_REQUEST)?.query ?? {});

/** The language a read gets: published, its alias or the default; never an error. */
const languageOf = (requested: string): string =>
  textLanguages.resolve(requested, textServer.languages);

/** Every text of the docs in a language, else the default. */
const plainOf = (
  docs: Readonly<Record<string, TextDoc>>,
  requested: string,
): Record<string, TextPlain> => {
  const language = languageOf(requested);
  return Object.fromEntries(
    Object.entries(docs).map(([name, doc]) => [
      name,
      textResolver.plain(doc, language, textServer.languages.default),
    ]),
  );
};

/** The routes that read texts; their FQNs are in Leyyo's scope, served under /leyyo/. */
const makeRead = (): AnyClass => {
  @Fqn('leyyo.i18n.server.TextReadController')
  @Controller()
  class TextReadController extends TextReadApi {
    override languages(): Promise<TextLanguageMap> {
      return Promise.resolve(textLanguages.map(textServer.languages));
    }

    override bundleDocs(input: NamesQuery, ctx?: HandlerContext): Promise<Record<string, TextDoc>> {
      return textServer.bundles(input.names, variationsOf(ctx));
    }

    override async bundleTexts(
      input: LanguageNamesQuery,
      ctx?: HandlerContext,
    ): Promise<Record<string, TextPlain>> {
      return plainOf(await textServer.bundles(input.names, variationsOf(ctx)), input.language);
    }

    override catalogDocs(
      input: NamesQuery,
      ctx?: HandlerContext,
    ): Promise<Record<string, TextDoc>> {
      return textServer.catalogs(input.names, variationsOf(ctx));
    }

    override async catalogTexts(
      input: LanguageNamesQuery,
      ctx?: HandlerContext,
    ): Promise<Record<string, TextPlain>> {
      return plainOf(await textServer.catalogs(input.names, variationsOf(ctx)), input.language);
    }

    override pickDocs(
      input: PickDocsInput,
      ctx?: HandlerContext,
    ): Promise<Record<string, TextDoc>> {
      return textServer.pick(input.entity, input.keys, variationsOf(ctx));
    }

    override async pickTexts(
      input: PickTextsInput,
      ctx?: HandlerContext,
    ): Promise<Record<string, TextPlain>> {
      return plainOf(
        await textServer.pick(input.entity, input.keys, variationsOf(ctx)),
        input.language,
      );
    }

    override async resourceDocs(
      input: ResourceDocsQuery,
      ctx?: HandlerContext,
    ): Promise<HttpList<TextResourceDoc>> {
      const page = await textServer.resources(
        input.entity,
        variationsOf(ctx),
        input.limit,
        input.offset,
      );
      return HttpList.of(page.items, {
        limit: input.limit,
        offset: input.offset,
        total: page.total,
      });
    }

    override async resourceTexts(
      input: ResourceTextsQuery,
      ctx?: HandlerContext,
    ): Promise<HttpList<TextResourcePlain>> {
      const page = await textServer.resources(
        input.entity,
        variationsOf(ctx),
        input.limit,
        input.offset,
      );
      return HttpList.of(
        page.items.map((r) => ({
          key: r.key,
          texts: textResolver.plain(
            r.values,
            languageOf(input.language),
            textServer.languages.default,
          ),
        })),
        { limit: input.limit, offset: input.offset, total: page.total },
      );
    }
  }
  return TextReadController;
};

/** The routes that keep catalogs, bundles and resources. */
const makeWrite = (): AnyClass[] => {
  @Fqn('leyyo.i18n.server.TextCatalogController')
  @Controller()
  class TextCatalogController extends TextCatalogApi {
    override async list(input: PageQuery): Promise<HttpList<TextCatalog>> {
      const page = await textServer.store.listCatalogs(input.limit, input.offset);
      return HttpList.of(page.items, {
        limit: input.limit,
        offset: input.offset,
        total: page.total,
      });
    }

    override get(input: CatalogPath): Promise<TextCatalog> {
      return textServer.getCatalog(input.name);
    }

    override put(input: PutCatalogInput): Promise<TextCatalog> {
      return textServer.putCatalog(
        {
          name: input.name,
          type: input.type,
          ...given('inherits', input.inherits),
          values: input.values,
          ...given('variations', input.variations),
        },
        input.by,
      );
    }

    override remove(input: CatalogPath): Promise<void> {
      return textServer.removeCatalog(input.name);
    }
  }

  @Fqn('leyyo.i18n.server.TextBundleController')
  @Controller()
  class TextBundleController extends TextBundleApi {
    override async list(input: PageQuery): Promise<HttpList<TextBundle>> {
      const page = await textServer.store.listBundles(input.limit, input.offset);
      return HttpList.of(page.items, {
        limit: input.limit,
        offset: input.offset,
        total: page.total,
      });
    }

    override get(input: BundlePath): Promise<TextBundle> {
      return textServer.getBundle(input.name);
    }

    override put(input: PutBundleInput): Promise<TextBundle> {
      return textServer.putBundle({ name: input.name, catalogs: input.catalogs }, input.by);
    }

    override remove(input: BundlePath): Promise<void> {
      return textServer.removeBundle(input.name);
    }
  }

  @Fqn('leyyo.i18n.server.TextResourceController')
  @Controller()
  class TextResourceController extends TextResourceApi {
    override async list(input: EntityResourcesQuery): Promise<HttpList<TextResource>> {
      const page = await textServer.store.listResources(input.entity, input.limit, input.offset);
      return HttpList.of(page.items, {
        limit: input.limit,
        offset: input.offset,
        total: page.total,
      });
    }

    override get(input: ResourcePath): Promise<TextResource> {
      return textServer.getResource(input.entity, input.key);
    }

    override put(input: PutResourceInput): Promise<TextResource> {
      return textServer.putResource(
        {
          entity: input.entity,
          key: input.key,
          values: input.values,
          ...given('variations', input.variations),
        },
        input.by,
      );
    }

    override remove(input: ResourcePath): Promise<void> {
      return textServer.removeResource(input.entity, input.key);
    }
  }

  return [TextCatalogController, TextBundleController, TextResourceController];
};

/** What `textServerApi` opens. */
export interface TextServerApiOptions {
  /** The routes that read texts (`/leyyo/texts/...`); on by default. */
  readonly read?: boolean;
  /**
   * The routes that keep catalogs, bundles and resources (`/leyyo/text-catalogs`,
   * `/leyyo/text-bundles`, `/leyyo/text-resources`); on by default. A service that only serves
   * texts leaves them off; the application guards them with its own authorization.
   */
  readonly write?: boolean;
}

let read: AnyClass | undefined;
let write: AnyClass[] | undefined;

/**
 * Opens the routes of the text server, which the HTTP server of `@leyyo/server` serves under the
 * service's context path. Importing the package opens none; calling it again gives the same
 * classes. Returns the controller classes (for `httpServer.mount({ controllers })` in tests).
 */
export function textServerApi(options: TextServerApiOptions = {}): readonly AnyClass[] {
  const out: AnyClass[] = [];
  if (options.read !== false) {
    read ??= makeRead();
    out.push(read);
  }
  if (options.write !== false) {
    write ??= makeWrite();
    out.push(...write);
  }
  return out;
}
