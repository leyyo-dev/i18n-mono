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
  Status,
} from '@leyyo/common-http';
import type {
  ResolvedBundle,
  ResolvedResource,
  ResolvedTexts,
  TextBundle,
  TextCatalog,
  TextResource,
} from './types.ts';

/** A bundle of a language; the criteria of the read are the keys of the query (`?tenant=acme`). */
export class BundleTextsPath {
  @Path() @Field('text') language!: string;
  @Path() @Field('text') bundle!: string;
}

/** One catalog of a language, outside a bundle (an enum a page shows). */
export class CatalogTextsPath {
  @Path() @Field('text') language!: string;
  @Path() @Field('text') name!: string;
}

/** The resources of an entity in a language, a page at a time. */
export class ResourceTextsQuery extends PageQuery {
  @Path() @Field('text') language!: string;
  @Path() @Field('text') entity!: string;
}

/** One resource of an entity in a language. */
export class ResourceTextsPath {
  @Path() @Field('text') language!: string;
  @Path() @Field('text') entity!: string;
  @Path() @Field('text') key!: string;
}

/** Several resources of an entity in a language, by their keys. */
export class PickResourcesInput {
  @Path() @Field('text') language!: string;
  @Path() @Field('text') entity!: string;
  @Body() @Field('List<text>') keys!: string[];
}

/**
 * Reads texts resolved for a language and the criteria of the read (every query key but the
 * reserved `language`, `lang`, `names`, `limit`, `offset`). A service reads it through
 * `@leyyo/i18n-http`; a text server serves it with `@leyyo/i18n-server`.
 */
@HttpApi('/leyyo/texts')
export class TextReadApi {
  /** Every catalog of a bundle. */
  @Get('/:language/bundles/:bundle')
  @Input(BundleTextsPath)
  bundle(input: BundleTextsPath): Promise<ResolvedBundle> {
    return contract(input);
  }

  /**
   *
   */
  @Get('/:language/catalogs/:name')
  @Input(CatalogTextsPath)
  catalog(input: CatalogTextsPath): Promise<ResolvedTexts> {
    return contract(input);
  }

  /**
   *
   */
  @Get('/:language/resources/:entity')
  @Input(ResourceTextsQuery)
  resources(input: ResourceTextsQuery): Promise<HttpList<ResolvedResource>> {
    return contract(input);
  }

  /**
   *
   */
  @Get('/:language/resources/:entity/:key')
  @Input(ResourceTextsPath)
  resource(input: ResourceTextsPath): Promise<ResolvedTexts> {
    return contract(input);
  }

  /** The found resources by key; a key without a resource is left out. */
  @Post('/:language/resources/:entity/pick')
  @Input(PickResourcesInput)
  @Status(200)
  pick(input: PickResourcesInput): Promise<Readonly<Record<string, ResolvedTexts>>> {
    return contract(input);
  }
}

/** A bundle named in the path. */
export class BundlePath {
  @Path() @Field('text') name!: string;
}

/** Writes a bundle whole; its name is the one of the path. */
export class PutBundleInput {
  @Path() @Field('text') name!: string;
  @Body() @Field('List<text>') catalogs!: string[];
  /** Who wrote it, for the log. */
  @Body() @Field('text | undefined') by?: string;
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
  @Path() @Field('text') name!: string;
}

/** Writes a catalog whole; its name is the one of the path. */
export class PutCatalogInput {
  @Path() @Field('text') name!: string;
  @Body() @Field('text') type!: string;
  @Body() @Field('List<text> | undefined') inherits?: string[];
  @Body() @Field('unknown') values!: unknown;
  @Body() @Field('unknown') variations?: unknown;
  /** Who wrote it, for the log. */
  @Body() @Field('text | undefined') by?: string;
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
  @Path() @Field('text') entity!: string;
}

/** A resource named in the path. */
export class ResourcePath {
  @Path() @Field('text') entity!: string;
  @Path() @Field('text') key!: string;
}

/** Writes a resource whole; its entity and key are the ones of the path. */
export class PutResourceInput {
  @Path() @Field('text') entity!: string;
  @Path() @Field('text') key!: string;
  @Body() @Field('unknown') values!: unknown;
  @Body() @Field('unknown') variations?: unknown;
  /** Who wrote it, for the log. */
  @Body() @Field('text | undefined') by?: string;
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
