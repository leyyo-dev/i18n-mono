import { Field, Input, Output, type LanguageCode } from '@leyyo/core';
import {
  Body,
  contract,
  Delete,
  Get,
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
  TextBundle,
  TextBundleChange,
  TextCatalog,
  TextCatalogsChange,
  TextDoc,
  TextLanguageMap,
  TextPlain,
  TextResource,
  TextResourceDoc,
  TextResourcePlain,
  TextResourcesChange,
  TextValue,
} from './types.ts';
import type { TextCatalogType } from './text-catalog-type.ts';

/** Texts of one language by key (`TextPlain`), by name. */
const PLAINS = 'Record<string, Record<string, string>>';

/** Texts in every language by key (`TextDoc`), by name. */
const DOCS = 'Record<string, Record<string, Record<string, string>>>';

/** The answer of `languages` (`TextLanguageMap`). */
class TextLanguageMapDto implements TextLanguageMap {
  @Field('leyyo.core.LanguageCode[]') publishable!: LanguageCode[];
  @Field('leyyo.core.LanguageCode') default!: LanguageCode;
  @Field('Record<string, leyyo.core.LanguageCode>') aliases!: Partial<
    Record<LanguageCode, LanguageCode>
  >;
}

/** A resource in every language, in a list (`TextResourceDoc`). */
class TextResourceDocDto implements TextResourceDoc {
  @Field('string') key!: string;
  @Field('Record<string, Record<string, string>>') values!: TextDoc;
}

/** A resource in a language, in a list (`TextResourcePlain`). */
class TextResourcePlainDto implements TextResourcePlain {
  @Field('string') key!: string;
  @Field('Record<string, string>') texts!: TextPlain;
}

/** A bundle as the text server keeps it (`TextBundle`). */
class TextBundleDto implements TextBundle {
  @Field('string') name!: string;
  @Field('string[]') catalogs!: string[];
}

/** A catalog as the text server keeps it (`TextCatalog`). */
class TextCatalogDto implements TextCatalog {
  @Field('string') name!: string;
  @Field('leyyo.i18n.TextCatalogType') type!: TextCatalogType;
  @Field('Record<string, Record<string, string>>') values!: Record<string, TextValue>;
}

/** A resource as the text server keeps it (`TextResource`). */
class TextResourceDto implements TextResource {
  @Field('string') entity!: string;
  @Field('string') key!: string;
  @Field('Record<string, Record<string, string>>') values!: Record<string, TextValue>;
}

/** Bundles or catalogs by name, in every language. */
export class NamesQuery {
  @Query() @Field('List<leyyo.core.PlainText>') names!: string[];
}

/** Bundles or catalogs by name, in a language. */
export class LanguageNamesQuery extends NamesQuery {
  @Path() @Field('leyyo.core.PlainText') language!: string;
}

/** Resources of an entity by key, in every language. */
export class PickDocsInput {
  @Path() @Field('leyyo.core.PlainText') entity!: string;
  @Body() @Field('List<leyyo.core.PlainText>') keys!: string[];
}

/** Resources of an entity by key, in a language. */
export class PickTextsInput extends PickDocsInput {
  @Path() @Field('leyyo.core.PlainText') language!: string;
}

/** The resources of an entity in every language, a page at a time. */
export class ResourceDocsQuery extends PageQuery {
  @Path() @Field('leyyo.core.PlainText') entity!: string;
}

/** The resources of an entity in a language, a page at a time. */
export class ResourceTextsQuery extends ResourceDocsQuery {
  @Path() @Field('leyyo.core.PlainText') language!: string;
}

/**
 * Reads texts as the text server produced them for the variations of the read (it applies them,
 * leyyo only sends them): every query key but the reserved
 * `language`, `lang`, `names`, `limit`, `offset`, with all its values. Without a language in the
 * path a text comes in every published language (`TextDoc`), with one as a plain text
 * (`TextPlain`): a language that is not published is read as its alias or the default, never an
 * error, and a text missing in it falls back to the default. A name or key that does not exist is
 * left out of the answer. A service reads it through
 * `@leyyo/i18n-http`; the text server, an external service, serves it.
 */
@HttpApi('/leyyo/i18n/texts')
export class TextReadApi {
  /** The published languages, the default and the aliases, to resolve a language as the server does. */
  @Output(TextLanguageMapDto)
  @Get('/languages')
  languages(): Promise<TextLanguageMap> {
    return contract();
  }

  /** The catalogs of the bundles, flattened: a catalog in two of them comes once. */
  @Get('/bundles')
  @Output(DOCS)
  @Input(NamesQuery)
  bundleDocs(input: NamesQuery): Promise<Readonly<Record<string, TextDoc>>> {
    return contract(input);
  }

  /** The catalogs of the bundles in a language. */
  @Get('/:language/bundles')
  @Output(PLAINS)
  @Input(LanguageNamesQuery)
  bundleTexts(input: LanguageNamesQuery): Promise<Readonly<Record<string, TextPlain>>> {
    return contract(input);
  }

  /** The catalogs by name. */
  @Get('/catalogs')
  @Output(DOCS)
  @Input(NamesQuery)
  catalogDocs(input: NamesQuery): Promise<Readonly<Record<string, TextDoc>>> {
    return contract(input);
  }

  /** The catalogs by name in a language. */
  @Get('/:language/catalogs')
  @Output(PLAINS)
  @Input(LanguageNamesQuery)
  catalogTexts(input: LanguageNamesQuery): Promise<Readonly<Record<string, TextPlain>>> {
    return contract(input);
  }

  /** The resources of an entity by key. */
  @Post('/resources/:entity/pick')
  @Input(PickDocsInput)
  @Output(DOCS)
  @Status(200)
  pickDocs(input: PickDocsInput): Promise<Readonly<Record<string, TextDoc>>> {
    return contract(input);
  }

  /** The resources of an entity by key in a language. */
  @Post('/:language/resources/:entity/pick')
  @Input(PickTextsInput)
  @Output(PLAINS)
  @Status(200)
  pickTexts(input: PickTextsInput): Promise<Readonly<Record<string, TextPlain>>> {
    return contract(input);
  }

  /** A page of the resources of an entity. */
  @Get('/resources/:entity')
  @Output(HttpList.type(TextResourceDocDto))
  @Input(ResourceDocsQuery)
  resourceDocs(input: ResourceDocsQuery): Promise<HttpList<TextResourceDoc>> {
    return contract(input);
  }

  /** A page of the resources of an entity in a language. */
  @Get('/:language/resources/:entity')
  @Output(HttpList.type(TextResourcePlainDto))
  @Input(ResourceTextsQuery)
  resourceTexts(input: ResourceTextsQuery): Promise<HttpList<TextResourcePlain>> {
    return contract(input);
  }
}

/** Catalogs that changed; the receiver checks them with `textCheck.catalogsChange`. */
export class CatalogsChangeInput implements TextCatalogsChange {
  @Body() @Field('unknown') catalogs!: Record<string, TextDoc>;
}

/** Resources of an entity that changed; the receiver checks them with `textCheck.resourcesChange`. */
export class ResourcesChangeInput implements TextResourcesChange {
  @Body() @Field('leyyo.core.PlainText') entity!: string;
  @Body() @Field('unknown') values!: Record<string, TextDoc>;
}

/** A bundle that changed. */
export class BundleChangeInput implements TextBundleChange {
  @Body() @Field('leyyo.core.PlainText') bundle!: string;
  @Body() @Field('List<leyyo.core.PlainText>') catalogs!: string[];
}

/**
 * The webhook of a service: a text server calls it with what changed (`@leyyo/i18n-webhook` serves
 * it with `textWebhookApi`, and `@leyyo/i18n-webhook/notifier` sends to it with
 * `webhookTextNotifier`). Its prefix is the
 * application's; `textWebhookApi` refuses a call its `auth` does not take.
 */
@HttpApi('/leyyo/i18n/changes')
export class TextChangeApi {
  /** Catalogs changed; a removed one is `{}`. */
  @Post('/catalogs')
  @Input(CatalogsChangeInput)
  @Output('undefined')
  catalogs(input: CatalogsChangeInput): Promise<void> {
    return contract(input);
  }

  /** Resources of an entity changed (the `server` mode only); a removed one is `{}`. */
  @Post('/resources')
  @Input(ResourcesChangeInput)
  @Output('undefined')
  resources(input: ResourcesChangeInput): Promise<void> {
    return contract(input);
  }

  /** A bundle changed: its catalogs now. */
  @Post('/bundles')
  @Input(BundleChangeInput)
  @Output('undefined')
  bundles(input: BundleChangeInput): Promise<void> {
    return contract(input);
  }
}

/** A bundle named in the path. */
export class BundlePath {
  @Path() @Field('leyyo.core.PlainText') name!: string;
}

/** Writes a bundle whole; its name is the one of the path. */
export class PutBundleInput {
  @Path() @Field('leyyo.core.PlainText') name!: string;
  @Body() @Field('List<leyyo.core.PlainText>') catalogs!: string[];
  /** Who wrote it, for the log. */
  @Body() @Field('leyyo.core.PlainText | undefined') by?: string;
}

/** Keeps the bundles of a text server. */
@HttpApi('/leyyo/i18n/bundles')
export class TextBundleApi {
  /** The bundles of the server, a page at a time (`limit`, `offset`), with their catalogs. */
  @Get()
  @Input(PageQuery)
  @Output(HttpList.type(TextBundleDto))
  list(input: PageQuery): Promise<HttpList<TextBundle>> {
    return contract(input);
  }

  /**
   * The bundle of the name, with its catalogs.
   * @throws {TextNotFoundError} for a bundle the server does not have.
   */
  @Get('/:name')
  @Input(BundlePath)
  @Output(TextBundleDto)
  get(input: BundlePath): Promise<TextBundle> {
    return contract(input);
  }

  /**
   * Writes the bundle whole, created or replaced, and answers it as kept; the services hear the
   * change (`bundleChanged` of the server's notifiers). `by` names the writer in the log.
   * @throws {InvalidTextError} for a bundle that breaks the model.
   */
  @Put('/:name')
  @Input(PutBundleInput)
  @Output(TextBundleDto)
  put(input: PutBundleInput): Promise<TextBundle> {
    return contract(input);
  }

  /**
   * Removes the bundle; the services hear it as a bundle with no catalogs.
   * @throws {TextNotFoundError} for a bundle the server does not have.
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
  @Path() @Field('leyyo.core.PlainText') name!: string;
}

/** Writes a catalog whole; its name is the one of the path. */
export class PutCatalogInput {
  @Path() @Field('leyyo.core.PlainText') name!: string;
  @Body() @Field('leyyo.core.PlainText') type!: string;
  @Body() @Field('unknown') values!: unknown;
  /** Who wrote it, for the log. */
  @Body() @Field('leyyo.core.PlainText | undefined') by?: string;
}

/** Keeps the catalogs of a text server. */
@HttpApi('/leyyo/i18n/catalogs')
export class TextCatalogApi {
  /** The catalogs of the server, a page at a time (`limit`, `offset`), in every language. */
  @Get()
  @Input(PageQuery)
  @Output(HttpList.type(TextCatalogDto))
  list(input: PageQuery): Promise<HttpList<TextCatalog>> {
    return contract(input);
  }

  /**
   * The catalog of the name, in every language.
   * @throws {TextNotFoundError} for a catalog the server does not have.
   */
  @Get('/:name')
  @Input(CatalogPath)
  @Output(TextCatalogDto)
  get(input: CatalogPath): Promise<TextCatalog> {
    return contract(input);
  }

  /**
   * Writes the catalog whole, created or replaced, and answers it as kept; the services hear the
   * change (`catalogsChanged` of the server's notifiers). `by` names the writer in the log.
   * @throws {InvalidTextError} for a catalog that breaks the model.
   * @throws {UnknownLanguageError} for a text in a language that is not a code of ISO 639-1.
   * @throws {LanguageNotEditableError} for a text in a language the server does not take.
   */
  @Put('/:name')
  @Input(PutCatalogInput)
  @Output(TextCatalogDto)
  put(input: PutCatalogInput): Promise<TextCatalog> {
    return contract(input);
  }

  /**
   * Removes the catalog; the services hear it as `{}`.
   * @throws {TextNotFoundError} for a catalog the server does not have.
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
  @Path() @Field('leyyo.core.PlainText') entity!: string;
}

/** A resource named in the path. */
export class ResourcePath {
  @Path() @Field('leyyo.core.PlainText') entity!: string;
  @Path() @Field('leyyo.core.PlainText') key!: string;
}

/** Writes a resource whole; its entity and key are the ones of the path. */
export class PutResourceInput {
  @Path() @Field('leyyo.core.PlainText') entity!: string;
  @Path() @Field('leyyo.core.PlainText') key!: string;
  @Body() @Field('unknown') values!: unknown;
  /** Who wrote it, for the log. */
  @Body() @Field('leyyo.core.PlainText | undefined') by?: string;
}

/** Keeps the resources of a text server. */
@HttpApi('/leyyo/i18n/resources')
export class TextResourceApi {
  /** The resources of the entity, a page at a time (`limit`, `offset`), in every language. */
  @Get('/:entity')
  @Input(EntityResourcesQuery)
  @Output(HttpList.type(TextResourceDto))
  list(input: EntityResourcesQuery): Promise<HttpList<TextResource>> {
    return contract(input);
  }

  /**
   * The resource of the entity and key, in every language.
   * @throws {TextNotFoundError} for a resource the server does not have.
   */
  @Get('/:entity/:key')
  @Input(ResourcePath)
  @Output(TextResourceDto)
  get(input: ResourcePath): Promise<TextResource> {
    return contract(input);
  }

  /**
   * Writes the resource whole, created or replaced, and answers it as kept; the services of the
   * `server` mode hear the change (`resourcesChanged` of the server's notifiers). `by` names the
   * writer in the log.
   * @throws {InvalidTextError} for a resource that breaks the model.
   * @throws {UnknownLanguageError} for a text in a language that is not a code of ISO 639-1.
   * @throws {LanguageNotEditableError} for a text in a language the server does not take.
   */
  @Put('/:entity/:key')
  @Input(PutResourceInput)
  @Output(TextResourceDto)
  put(input: PutResourceInput): Promise<TextResource> {
    return contract(input);
  }

  /**
   * Removes the resource; the services of the `server` mode hear it as `{}`.
   * @throws {TextNotFoundError} for a resource the server does not have.
   */
  @Delete('/:entity/:key')
  @Input(ResourcePath)
  @Output('undefined')
  remove(input: ResourcePath): Promise<void> {
    return contract(input);
  }
}
