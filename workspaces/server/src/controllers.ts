import { Fqn, type AnyClass, type HandlerContext } from '@leyyo/core';
import { HttpList, type PageQuery } from '@leyyo/common-http';
import {
  TextBundleApi,
  TextCatalogApi,
  textCheck,
  TextReadApi,
  TextResourceApi,
  type BundlePath,
  type BundleTextsPath,
  type CatalogPath,
  type CatalogTextsPath,
  type EntityResourcesQuery,
  type PickResourcesInput,
  type PutBundleInput,
  type PutCatalogInput,
  type PutResourceInput,
  type ResolvedBundle,
  type ResolvedResource,
  type ResolvedTexts,
  type ResourcePath,
  type ResourceTextsPath,
  type ResourceTextsQuery,
  type TextBundle,
  type TextCatalog,
  type TextCriteria,
  type TextResource,
} from '@leyyo/i18n';
import { Controller, HTTP_REQUEST } from '@leyyo/server';
import { textServer } from './text-server.ts';

/** `{ key: value }` when the value is given, else nothing. */
const given = <K extends string, V>(key: K, value: V | undefined): Partial<Record<K, V>> =>
  (value === undefined ? {} : { [key]: value }) as Partial<Record<K, V>>;

/** The criteria of a read: the keys of its query but the reserved ones. */
const criteriaOf = (ctx: HandlerContext | undefined): TextCriteria =>
  textCheck.criteria(ctx?.find(HTTP_REQUEST)?.query ?? {});

/** The routes that read texts; their FQNs are in Leyyo's scope, served under /leyyo/. */
const makeRead = (): AnyClass => {
  @Fqn('leyyo.i18n.server.TextReadController')
  @Controller()
  class TextReadController extends TextReadApi {
    override bundle(input: BundleTextsPath, ctx?: HandlerContext): Promise<ResolvedBundle> {
      return textServer.bundle(input.bundle, input.language, criteriaOf(ctx));
    }

    override catalog(input: CatalogTextsPath, ctx?: HandlerContext): Promise<ResolvedTexts> {
      return textServer.catalog(input.name, input.language, criteriaOf(ctx));
    }

    override async resources(
      input: ResourceTextsQuery,
      ctx?: HandlerContext,
    ): Promise<HttpList<ResolvedResource>> {
      const page = await textServer.resources(
        input.entity,
        input.language,
        criteriaOf(ctx),
        input.limit,
        input.offset,
      );
      return HttpList.of(page.items, {
        limit: input.limit,
        offset: input.offset,
        total: page.total,
      });
    }

    override resource(input: ResourceTextsPath, ctx?: HandlerContext): Promise<ResolvedTexts> {
      return textServer.resource(input.entity, input.key, input.language, criteriaOf(ctx));
    }

    override pick(
      input: PickResourcesInput,
      ctx?: HandlerContext,
    ): Promise<Readonly<Record<string, ResolvedTexts>>> {
      return textServer.pick(input.entity, input.keys, input.language, criteriaOf(ctx));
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
