import { Field, Input } from '@leyyo/core';
import type { HttpList } from '@leyyo/common-http';
import {
  Body,
  contract,
  Delete,
  Get,
  HttpApi,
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
} from './types.ts';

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
 * `@leyyo/i18n-http`; a text server serves it (an external one; the reference of
 * leyyo/playbook-mono until then).
 */
@HttpApi('/leyyo/texts')
export class TextReadApi {
  /** The published languages, the default and the aliases, to resolve a language as the server does. */
  @Get('/languages')
  languages(): Promise<TextLanguageMap> {
    return contract();
  }

  /** The catalogs of the bundles, flattened: a catalog in two of them comes once. */
  @Get('/bundles')
  @Input(NamesQuery)
  bundleDocs(input: NamesQuery): Promise<Readonly<Record<string, TextDoc>>> {
    return contract(input);
  }

  /** The catalogs of the bundles in a language. */
  @Get('/:language/bundles')
  @Input(LanguageNamesQuery)
  bundleTexts(input: LanguageNamesQuery): Promise<Readonly<Record<string, TextPlain>>> {
    return contract(input);
  }

  /** The catalogs by name. */
  @Get('/catalogs')
  @Input(NamesQuery)
  catalogDocs(input: NamesQuery): Promise<Readonly<Record<string, TextDoc>>> {
    return contract(input);
  }

  /** The catalogs by name in a language. */
  @Get('/:language/catalogs')
  @Input(LanguageNamesQuery)
  catalogTexts(input: LanguageNamesQuery): Promise<Readonly<Record<string, TextPlain>>> {
    return contract(input);
  }

  /** The resources of an entity by key. */
  @Post('/resources/:entity/pick')
  @Input(PickDocsInput)
  @Status(200)
  pickDocs(input: PickDocsInput): Promise<Readonly<Record<string, TextDoc>>> {
    return contract(input);
  }

  /** The resources of an entity by key in a language. */
  @Post('/:language/resources/:entity/pick')
  @Input(PickTextsInput)
  @Status(200)
  pickTexts(input: PickTextsInput): Promise<Readonly<Record<string, TextPlain>>> {
    return contract(input);
  }

  /** A page of the resources of an entity. */
  @Get('/resources/:entity')
  @Input(ResourceDocsQuery)
  resourceDocs(input: ResourceDocsQuery): Promise<HttpList<TextResourceDoc>> {
    return contract(input);
  }

  /** A page of the resources of an entity in a language. */
  @Get('/:language/resources/:entity')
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
@HttpApi('/leyyo')
export class TextChangeApi {
  /** Catalogs changed; a removed one is `{}`. */
  @Post('/catalogs')
  @Input(CatalogsChangeInput)
  @Status(204)
  catalogs(input: CatalogsChangeInput): Promise<void> {
    return contract(input);
  }

  /** Resources of an entity changed (the `server` mode only); a removed one is `{}`. */
  @Post('/resources')
  @Input(ResourcesChangeInput)
  @Status(204)
  resources(input: ResourcesChangeInput): Promise<void> {
    return contract(input);
  }

  /** A bundle changed: its catalogs now. */
  @Post('/bundles')
  @Input(BundleChangeInput)
  @Status(204)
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
@HttpApi('/leyyo/text-bundles')
export class TextBundleApi {
  /**
   *
   */
  @Get()
  @Input(PageQuery)
  list(input: PageQuery): Promise<HttpList<TextBundle>> {
    return contract(input);
  }

  /**
   *
   */
  @Get('/:name')
  @Input(BundlePath)
  get(input: BundlePath): Promise<TextBundle> {
    return contract(input);
  }

  /**
   *
   */
  @Put('/:name')
  @Input(PutBundleInput)
  put(input: PutBundleInput): Promise<TextBundle> {
    return contract(input);
  }

  /**
   *
   */
  @Delete('/:name')
  @Input(BundlePath)
  @Status(204)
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
@HttpApi('/leyyo/text-catalogs')
export class TextCatalogApi {
  /**
   *
   */
  @Get()
  @Input(PageQuery)
  list(input: PageQuery): Promise<HttpList<TextCatalog>> {
    return contract(input);
  }

  /**
   *
   */
  @Get('/:name')
  @Input(CatalogPath)
  get(input: CatalogPath): Promise<TextCatalog> {
    return contract(input);
  }

  /**
   *
   */
  @Put('/:name')
  @Input(PutCatalogInput)
  put(input: PutCatalogInput): Promise<TextCatalog> {
    return contract(input);
  }

  /**
   *
   */
  @Delete('/:name')
  @Input(CatalogPath)
  @Status(204)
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
@HttpApi('/leyyo/text-resources')
export class TextResourceApi {
  /**
   *
   */
  @Get('/:entity')
  @Input(EntityResourcesQuery)
  list(input: EntityResourcesQuery): Promise<HttpList<TextResource>> {
    return contract(input);
  }

  /**
   *
   */
  @Get('/:entity/:key')
  @Input(ResourcePath)
  get(input: ResourcePath): Promise<TextResource> {
    return contract(input);
  }

  /**
   *
   */
  @Put('/:entity/:key')
  @Input(PutResourceInput)
  put(input: PutResourceInput): Promise<TextResource> {
    return contract(input);
  }

  /**
   *
   */
  @Delete('/:entity/:key')
  @Input(ResourcePath)
  @Status(204)
  remove(input: ResourcePath): Promise<void> {
    return contract(input);
  }
}
