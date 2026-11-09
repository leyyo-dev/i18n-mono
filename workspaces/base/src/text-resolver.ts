import { TextCycleError, TextNotFoundError } from './errors.ts';
import type {
  TextCatalog,
  TextDoc,
  TextPlain,
  TextResource,
  TextVariation,
  TextVariations,
} from './types.ts';

/** Gives a catalog by its name; `undefined` when there is none. */
export type TextCatalogLoader = (name: string) => Promise<TextCatalog | undefined>;

/** Texts by key, each in its languages, while a catalog is resolved. */
type TextMaps = Map<string, Record<string, string>>;

/**
 * Resolves catalogs and resources for the variations of a read: the keys of `inherits` in order,
 * then the catalog's own values (a `$ref` replaced by the text it names), then the variations
 * that match, language by language.
 */
export interface TextResolver {
  /**
   * The texts of a catalog in every language: `{ key: { tr, en } }`.
   * @throws {TextNotFoundError} for a catalog, or a key of a `$ref`, that does not exist.
   * @throws {TextCycleError} when catalogs take from each other in a circle.
   */
  catalog(name: string, variations: TextVariations, load: TextCatalogLoader): Promise<TextDoc>;
  /** The texts of a resource in every language: `{ field: { tr, en } }`. */
  resource(resource: TextResource, variations: TextVariations): TextDoc;
  /**
   * One text per key in a language, else its base language (`tr-TR` → `tr`), else the fallback
   * (the default language of the server); a key without any of them is left out.
   */
  plain(doc: TextDoc, language: string, fallback?: string): TextPlain;
  /**
   * Whether a variation applies to a read: every dimension it names is given, with a value in its
   * list.
   */
  matches(variation: TextVariation, variations: TextVariations): boolean;
}

class TextResolverImpl implements TextResolver {
  async catalog(
    name: string,
    variations: TextVariations,
    load: TextCatalogLoader,
  ): Promise<TextDoc> {
    return Object.fromEntries(await this._maps(name, variations, load, [], new Map()));
  }

  resource(resource: TextResource, variations: TextVariations): TextDoc {
    const maps: TextMaps = new Map(
      Object.entries(resource.values).map(([field, value]) => [field, { ...value }]),
    );
    this._vary(maps, resource.variations, variations);
    return Object.fromEntries(maps);
  }

  plain(doc: TextDoc, language: string, fallback?: string): TextPlain {
    const base = language.split('-')[0] ?? language;
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(doc)) {
      const text =
        value[language] ?? value[base] ?? (fallback === undefined ? undefined : value[fallback]);
      if (text !== undefined) {
        out[key] = text;
      }
    }
    return out;
  }

  matches(variation: TextVariation, variations: TextVariations): boolean {
    return Object.entries(variation.criteria).every(([dimension, values]) =>
      (variations[dimension] ?? []).some((given) => values.includes(given)),
    );
  }

  /** The texts of a catalog in every language, resolved once per read (`memo`). */
  private async _maps(
    name: string,
    criteria: TextVariations,
    load: TextCatalogLoader,
    stack: readonly string[],
    memo: Map<string, Promise<TextMaps>>,
  ): Promise<TextMaps> {
    if (stack.includes(name)) {
      throw new TextCycleError({ chain: [...stack.slice(stack.indexOf(name)), name].join(' → ') });
    }
    const done = memo.get(name);
    if (done !== undefined) {
      return done;
    }
    const work = (async (): Promise<TextMaps> => {
      const catalog = await load(name);
      if (catalog === undefined) {
        throw new TextNotFoundError({ kind: 'catalog', name });
      }
      const inner = [...stack, name];
      const maps: TextMaps = new Map();
      for (const parent of catalog.inherits ?? []) {
        for (const [key, value] of await this._maps(parent, criteria, load, inner, memo)) {
          maps.set(key, { ...value });
        }
      }
      for (const [key, value] of Object.entries(catalog.values)) {
        if ('$ref' in value) {
          const target = await this._maps(value.$ref, criteria, load, inner, memo);
          const text = target.get(value.key);
          if (text === undefined) {
            throw new TextNotFoundError({ kind: 'text', name: `${value.$ref} ${value.key}` });
          }
          maps.set(key, { ...text });
        } else {
          maps.set(key, { ...value });
        }
      }
      this._vary(maps, catalog.variations, criteria);
      return maps;
    })();
    memo.set(name, work);
    return work;
  }

  /** Merges the matching variations over the texts, language by language, in their order. */
  private _vary(
    maps: TextMaps,
    variations: readonly TextVariation[] | undefined,
    criteria: TextVariations,
  ): void {
    for (const variation of variations ?? []) {
      if (!this.matches(variation, criteria)) {
        continue;
      }
      for (const [key, value] of Object.entries(variation.values)) {
        const merged: Record<string, string> = { ...(maps.get(key) ?? {}) };
        for (const [language, text] of Object.entries(value)) {
          if (text !== undefined) {
            merged[language] = text;
          }
        }
        maps.set(key, merged);
      }
    }
  }
}

/** Resolves catalogs and resources: `textResolver.catalog(name, { device: ['mobile'] }, load)`. */
export const textResolver: TextResolver = new TextResolverImpl();
