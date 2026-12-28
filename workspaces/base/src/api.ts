import { Field, Fqn, Input, Output, type LanguageCode } from '@leyyo/core';
import {
  Body,
  contract,
  Delete,
  Get,
  Header,
  HttpApi,
  HttpList,
  PageQuery,
  Path,
  Post,
  Put,
  Query,
  Status,
} from '@leyyo/common-http';
import type {
  I18nBundle,
  I18nCatalog,
  I18nDoc,
  I18nLanguageMap,
  I18nPlain,
  I18nResource,
  I18nResourceDoc,
  I18nResourcePlain,
  I18nValue,
} from './types.ts';
import type { I18nCatalogType } from './i18n-catalog-type.ts';
import { FQN } from './leyyo/namespace.ts';

/** Texts of one language by key (`I18nPlain`), by name. */
const PLAINS = 'Record<string, Record<string, string>>';

/** Texts in every language by key (`I18nDoc`), by name. */
const DOCS = 'Record<string, Record<string, Record<string, string>>>';

/** The answer of `languages` (`I18nLanguageMap`). */
class I18nLanguageMapDto implements I18nLanguageMap {
  @Field('leyyo.core.LanguageCode[]')
  publishable!: LanguageCode[];
  @Field('leyyo.core.LanguageCode')
  default!: LanguageCode;
  @Field('Record<string, leyyo.core.LanguageCode>')
  aliases!: Partial<Record<LanguageCode, LanguageCode>>;
}

/** A resource in every language, in a list (`I18nResourceDoc`). */
class I18nResourceDocDto implements I18nResourceDoc {
  @Field('string')
  key!: string;
  @Field('Record<string, Record<string, string>>')
  values!: I18nDoc;
}

/** A resource in a language, in a list (`I18nResourcePlain`). */
class I18nResourcePlainDto implements I18nResourcePlain {
  @Field('string')
  key!: string;
  @Field('Record<string, string>')
  texts!: I18nPlain;
}

/** A bundle as the text server keeps it (`I18nBundle`). */
class I18nBundleDto implements I18nBundle {
  @Field('string')
  name!: string;
  @Field('string[]')
  catalogs!: string[];
}

/** A catalog as the text server keeps it (`I18nCatalog`). */
class I18nCatalogDto implements I18nCatalog {
  @Field('string')
  name!: string;
  @Field('leyyo.i18n.I18nCatalogType')
  type!: I18nCatalogType;
  @Field('Record<string, Record<string, string>>')
  values!: Record<string, I18nValue>;
}

/** A resource as the text server keeps it (`I18nResource`). */
class I18nResourceDto implements I18nResource {
  @Field('string')
  entity!: string;
  @Field('string')
  key!: string;
  @Field('Record<string, Record<string, string>>')
  values!: Record<string, I18nValue>;
}

/** Bundles or catalogs by name, in every language. */
export class NamesQuery {
  @Query()
  @Field('List<leyyo.core.PlainText>')
  names!: string[];
}

/** Bundles or catalogs by name, in a language. */
export class LanguageNamesQuery extends NamesQuery {
  @Path()
  @Field('leyyo.core.PlainText')
  language!: string;
}

/** Resources of an entity by key, in every language. */
export class PickDocsInput {
  @Path()
  @Field('leyyo.core.PlainText')
  entity!: string;
  @Body()
  @Field('List<leyyo.core.PlainText>')
  keys!: string[];
}

/** Resources of an entity by key, in a language. */
export class PickTextsInput extends PickDocsInput {
  @Path()
  @Field('leyyo.core.PlainText')
  language!: string;
}

/** The resources of an entity in every language, a page at a time. */
export class ResourceDocsQuery extends PageQuery {
  @Path()
  @Field('leyyo.core.PlainText')
  entity!: string;
}

/** The resources of an entity in a language, a page at a time. */
export class ResourceTextsQuery extends ResourceDocsQuery {
  @Path()
  @Field('leyyo.core.PlainText')
  language!: string;
}

/**
 * Reads texts as the text server produced them for the variations of the read (it applies them,
 * leyyo only sends them): every query key but the reserved
 * `language`, `lang`, `names`, `limit`, `offset`, with all its values. Without a language in the
 * path a text comes in every published language (`I18nDoc`), with one as a plain text
 * (`I18nPlain`): a language that is not published is read as its alias or the default, never an
 * error, and a text missing in it falls back to the default. A name or key that does not exist is
 * left out of the answer. A service reads it through
 * `@leyyo/i18n-http`; the text server, an external service, serves it.
 */
@Fqn(FQN)
@HttpApi('/leyyo/i18n/read')
export class I18nReadApi {
  /** The published languages, the default and the aliases, to resolve a language as the server does. */
  @Output(I18nLanguageMapDto)
  @Get('/languages')
  languages(): Promise<I18nLanguageMap> {
    return contract();
  }

  /** The catalogs of the bundles, flattened: a catalog in two of them comes once. */
  @Get('/bundles')
  @Output(DOCS)
  @Input(NamesQuery)
  bundleDocs(input: NamesQuery): Promise<Readonly<Record<string, I18nDoc>>> {
    return contract(input);
  }

  /** The catalogs of the bundles in a language. */
  @Get('/:language/bundles')
  @Output(PLAINS)
  @Input(LanguageNamesQuery)
  bundleTexts(input: LanguageNamesQuery): Promise<Readonly<Record<string, I18nPlain>>> {
    return contract(input);
  }

  /** The catalogs by name. */
  @Get('/catalogs')
  @Output(DOCS)
  @Input(NamesQuery)
  catalogDocs(input: NamesQuery): Promise<Readonly<Record<string, I18nDoc>>> {
    return contract(input);
  }

  /** The catalogs by name in a language. */
  @Get('/:language/catalogs')
  @Output(PLAINS)
  @Input(LanguageNamesQuery)
  catalogTexts(input: LanguageNamesQuery): Promise<Readonly<Record<string, I18nPlain>>> {
    return contract(input);
  }

  /** The resources of an entity by key. */
  @Post('/resources/:entity/pick')
  @Input(PickDocsInput)
  @Output(DOCS)
  @Status(200)
  pickDocs(input: PickDocsInput): Promise<Readonly<Record<string, I18nDoc>>> {
    return contract(input);
  }

  /** The resources of an entity by key in a language. */
  @Post('/:language/resources/:entity/pick')
  @Input(PickTextsInput)
  @Output(PLAINS)
  @Status(200)
  pickTexts(input: PickTextsInput): Promise<Readonly<Record<string, I18nPlain>>> {
    return contract(input);
  }

  /** A page of the resources of an entity. */
  @Get('/resources/:entity')
  @Output(HttpList.type(I18nResourceDocDto))
  @Input(ResourceDocsQuery)
  resourceDocs(input: ResourceDocsQuery): Promise<HttpList<I18nResourceDoc>> {
    return contract(input);
  }

  /** A page of the resources of an entity in a language. */
  @Get('/:language/resources/:entity')
  @Output(HttpList.type(I18nResourcePlainDto))
  @Input(ResourceTextsQuery)
  resourceTexts(input: ResourceTextsQuery): Promise<HttpList<I18nResourcePlain>> {
    return contract(input);
  }
}

/**
 * A notice of a change, as `@leyyo/webhook` sends it (the Standard Webhooks body): its `type`
 * (`i18n.catalogs-changed`, `i18n.resources-changed`, `i18n.bundle-changed`), when it was made, and
 * what changed by name in `data`; `@leyyo/i18n-webhook` checks `data` by its type.
 */
export class I18nChangeNoticeInput {
  @Body()
  @Field('leyyo.core.PlainText')
  type!: string;
  @Body()
  @Field('leyyo.core.PlainText')
  timestamp!: string;
  @Body()
  @Field('unknown')
  data!: unknown;
}

/**
 * The webhook of a service: a text server tells it what changed, by name, through `@leyyo/webhook`
 * (`webhookI18nNotifier` of `@leyyo/i18n-webhook/notifier`), and the service clears those texts so
 * they are read again (`i18nWebhookApi` of `@leyyo/i18n-webhook`). Its prefix is the
 * application's; a call without a valid signature never reaches it.
 */
@Fqn(FQN)
@HttpApi('/leyyo/i18n')
export class I18nChangeApi {
  /** Something changed; an unknown `type` is taken and ignored, so a newer server never fails it. */
  @Post('/changes')
  @Input(I18nChangeNoticeInput)
  @Output('undefined')
  @Status(204)
  changes(input: I18nChangeNoticeInput): Promise<void> {
    return contract(input);
  }
}

/**
 * The conditions of a write (RFC 9110 13.1): `If-Match` with the `ETag` the writer read writes only
 * while the texts are at that version, `If-None-Match: *` only while there are none. Otherwise the
 * answer is 412 (`I18nChangedError`) and nothing is written: the writer reads again and puts its
 * change on what it finds. Without a condition the write replaces what is there, also what another
 * writer saved since it was read.
 * @see RFC 9110 13.1
 */
export class I18nWriteConditions {
  @Header('If-Match')
  @Field('leyyo.core.PlainText | undefined')
  ifMatch?: string;
  @Header('If-None-Match')
  @Field('leyyo.core.PlainText | undefined')
  ifNoneMatch?: string;
}

/** A bundle named in the path. */
export class BundlePath {
  @Path()
  @Field('leyyo.core.PlainText')
  name!: string;
}

/** Writes a bundle whole; its name is the one of the path. */
export class PutBundleInput extends I18nWriteConditions {
  @Path()
  @Field('leyyo.core.PlainText')
  name!: string;
  @Body()
  @Field('List<leyyo.core.PlainText>')
  catalogs!: string[];
  /** Who wrote it, for the log. */
  @Body()
  @Field('leyyo.core.PlainText | undefined')
  by?: string;
}

/** Keeps the bundles of a text server. */
@Fqn(FQN)
@HttpApi('/leyyo/i18n/bundles')
export class I18nBundleApi {
  /** The bundles of the server, a page at a time (`limit`, `offset`), with their catalogs. */
  @Get()
  @Input(PageQuery)
  @Output(HttpList.type(I18nBundleDto))
  list(input: PageQuery): Promise<HttpList<I18nBundle>> {
    return contract(input);
  }

  /**
   * The bundle of the name, with its catalogs. Its `ETag` is the version of the bundle, a strong tag that
   * changes with every write (`"v7"`); a write names it in `If-Match`.
   * @throws {I18nNotFoundError} for a bundle the server does not have.
   */
  @Get('/:name')
  @Input(BundlePath)
  @Output(I18nBundleDto)
  get(input: BundlePath): Promise<I18nBundle> {
    return contract(input);
  }

  /**
   * Writes the bundle whole, created or replaced, and answers it as kept; the services hear the
   * change (`bundleChanged` of the server's notifiers). `by` names the writer in the log. The
   * answer carries the new `ETag`.
   * @throws {InvalidI18nError} for a bundle that breaks the model.
   * @throws {I18nChangedError} for a bundle at another version than the write names (412).
   */
  @Put('/:name')
  @Input(PutBundleInput)
  @Output(I18nBundleDto)
  put(input: PutBundleInput): Promise<I18nBundle> {
    return contract(input);
  }

  /**
   * Removes the bundle; the services hear it as a bundle with no catalogs.
   * @throws {I18nNotFoundError} for a bundle the server does not have.
   */
  @Delete('/:name')
  @Input(BundlePath)
  @Output('undefined')
  remove(input: BundlePath): Promise<void> {
    return contract(input);
  }
}

/** A catalog named in the path. */
export class CatalogPath {
  @Path()
  @Field('leyyo.core.PlainText')
  name!: string;
}

/** Writes a catalog whole; its name is the one of the path. */
export class PutCatalogInput extends I18nWriteConditions {
  @Path()
  @Field('leyyo.core.PlainText')
  name!: string;
  @Body()
  @Field('leyyo.core.PlainText')
  type!: string;
  @Body()
  @Field('unknown')
  values!: unknown;
  /** Who wrote it, for the log. */
  @Body()
  @Field('leyyo.core.PlainText | undefined')
  by?: string;
}

/** Keeps the catalogs of a text server. */
@Fqn(FQN)
@HttpApi('/leyyo/i18n/catalogs')
export class I18nCatalogApi {
  /** The catalogs of the server, a page at a time (`limit`, `offset`), in every language. */
  @Get()
  @Input(PageQuery)
  @Output(HttpList.type(I18nCatalogDto))
  list(input: PageQuery): Promise<HttpList<I18nCatalog>> {
    return contract(input);
  }

  /**
   * The catalog of the name, in every language. Its `ETag` is the version of the catalog, a strong tag that
   * changes with every write (`"v7"`); a write names it in `If-Match`.
   * @throws {I18nNotFoundError} for a catalog the server does not have.
   */
  @Get('/:name')
  @Input(CatalogPath)
  @Output(I18nCatalogDto)
  get(input: CatalogPath): Promise<I18nCatalog> {
    return contract(input);
  }

  /**
   * Writes the catalog whole, created or replaced, and answers it as kept; the services hear the
   * change (`catalogsChanged` of the server's notifiers). `by` names the writer in the log. The
   * answer carries the new `ETag`.
   * @throws {InvalidI18nError} for a catalog that breaks the model.
   * @throws {I18nChangedError} for a catalog at another version than the write names (412).
   * @throws {UnknownLanguageError} for a text in a language that is not a code of ISO 639-1.
   * @throws {LanguageNotEditableError} for a text in a language the server does not take.
   */
  @Put('/:name')
  @Input(PutCatalogInput)
  @Output(I18nCatalogDto)
  put(input: PutCatalogInput): Promise<I18nCatalog> {
    return contract(input);
  }

  /**
   * Removes the catalog; the services hear it as `{}`.
   * @throws {I18nNotFoundError} for a catalog the server does not have.
   */
  @Delete('/:name')
  @Input(CatalogPath)
  @Output('undefined')
  remove(input: CatalogPath): Promise<void> {
    return contract(input);
  }
}

/** The resources of an entity, a page at a time. */
export class EntityResourcesQuery extends PageQuery {
  @Path()
  @Field('leyyo.core.PlainText')
  entity!: string;
}

/** A resource named in the path. */
export class ResourcePath {
  @Path()
  @Field('leyyo.core.PlainText')
  entity!: string;
  @Path()
  @Field('leyyo.core.PlainText')
  key!: string;
}

/** Writes a resource whole; its entity and key are the ones of the path. */
export class PutResourceInput extends I18nWriteConditions {
  @Path()
  @Field('leyyo.core.PlainText')
  entity!: string;
  @Path()
  @Field('leyyo.core.PlainText')
  key!: string;
  @Body()
  @Field('unknown')
  values!: unknown;
  /** Who wrote it, for the log. */
  @Body()
  @Field('leyyo.core.PlainText | undefined')
  by?: string;
}

/** Keeps the resources of a text server. */
@Fqn(FQN)
@HttpApi('/leyyo/i18n/resources')
export class I18nResourceApi {
  /** The resources of the entity, a page at a time (`limit`, `offset`), in every language. */
  @Get('/:entity')
  @Input(EntityResourcesQuery)
  @Output(HttpList.type(I18nResourceDto))
  list(input: EntityResourcesQuery): Promise<HttpList<I18nResource>> {
    return contract(input);
  }

  /**
   * The resource of the entity and key, in every language. Its `ETag` is the version of the resource, a strong tag that
   * changes with every write (`"v7"`); a write names it in `If-Match`.
   * @throws {I18nNotFoundError} for a resource the server does not have.
   */
  @Get('/:entity/:key')
  @Input(ResourcePath)
  @Output(I18nResourceDto)
  get(input: ResourcePath): Promise<I18nResource> {
    return contract(input);
  }

  /**
   * Writes the resource whole, created or replaced, and answers it as kept; the services of the
   * `server` mode hear the change (`resourcesChanged` of the server's notifiers). `by` names the
   * writer in the log. The answer carries the new `ETag`.
   * @throws {InvalidI18nError} for a resource that breaks the model.
   * @throws {I18nChangedError} for a resource at another version than the write names (412).
   * @throws {UnknownLanguageError} for a text in a language that is not a code of ISO 639-1.
   * @throws {LanguageNotEditableError} for a text in a language the server does not take.
   */
  @Put('/:entity/:key')
  @Input(PutResourceInput)
  @Output(I18nResourceDto)
  put(input: PutResourceInput): Promise<I18nResource> {
    return contract(input);
  }

  /**
   * Removes the resource; the services of the `server` mode hear it as `{}`.
   * @throws {I18nNotFoundError} for a resource the server does not have.
   */
  @Delete('/:entity/:key')
  @Input(ResourcePath)
  @Output('undefined')
  remove(input: ResourcePath): Promise<void> {
    return contract(input);
  }
}
