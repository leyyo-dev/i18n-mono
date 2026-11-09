import { TextCycleError, TextNotFoundError } from './errors.ts';
import type {
  LanguageCode,
  ResolvedTexts,
  TextCatalog,
  TextCriteria,
  TextResource,
  TextVariation,
} from './types.ts';

/** Gives a catalog by its name; `undefined` when there is none. */
export type TextCatalogLoader = (name: string) => Promise<TextCatalog | undefined>;

/** Texts by key, each in its languages, while a catalog is resolved. */
type TextMaps = Map<string, Record<LanguageCode, string>>;

/**
 * Resolves catalogs and resources for a language and the criteria of a read: the keys of
 * `inherits` in order, then the catalog's own values (a `$ref` replaced by the text it names), then
 * the variations whose criteria match, language by language. A language falls back to its base
 * language (`tr-TR` → `tr`).
 */
export interface TextResolver {
  /**
   * The texts of a catalog: `{ key: text }`; a key without a text in the language or its base is
   * left out.
   * @throws {TextNotFoundError} for a catalog, or a key of a `$ref`, that does not exist.
   * @throws {TextCycleError} when catalogs take from each other in a circle.
   */
  catalog(
    name: string,
    language: LanguageCode,
    criteria: TextCriteria,
    load: TextCatalogLoader,
  ): Promise<ResolvedTexts>;
  /** The texts of a resource: `{ field: text }`. */
  resource(resource: TextResource, language: LanguageCode, criteria: TextCriteria): ResolvedTexts;
  /** Whether a variation applies to a read: every dimension it names is given, with a listed value. */
  matches(variation: TextVariation, criteria: TextCriteria): boolean;
}

class TextResolverImpl implements TextResolver {
  async catalog(
    name: string,
    language: LanguageCode,
    criteria: TextCriteria,
    load: TextCatalogLoader,
  ): Promise<ResolvedTexts> {
    const maps = await this._maps(name, criteria, load, [], new Map());
    return this._pick(maps, language);
  }

  resource(resource: TextResource, language: LanguageCode, criteria: TextCriteria): ResolvedTexts {
    const maps: TextMaps = new Map(
      Object.entries(resource.values).map(([field, value]) => [field, { ...value }]),
    );
    this._vary(maps, resource.variations, criteria);
    return this._pick(maps, language);
  }

  matches(variation: TextVariation, criteria: TextCriteria): boolean {
    return Object.entries(variation.criteria).every(([dimension, values]) => {
      const given = criteria[dimension];
      return given !== undefined && values.includes(given);
    });
  }

  /** The texts of a catalog in every language, resolved once per read (`memo`). */
  private async _maps(
    name: string,
    criteria: TextCriteria,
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
    criteria: TextCriteria,
  ): void {
    for (const variation of variations ?? []) {
      if (!this.matches(variation, criteria)) {
        continue;
      }
      for (const [key, value] of Object.entries(variation.values)) {
        const merged: Record<LanguageCode, string> = { ...(maps.get(key) ?? {}) };
        for (const [language, text] of Object.entries(value)) {
          if (text !== undefined) {
            merged[language] = text;
          }
        }
        maps.set(key, merged);
      }
    }
  }

  /** One text per key: the language, else its base language. */
  private _pick(maps: TextMaps, language: LanguageCode): ResolvedTexts {
    const base = language.split('-')[0] ?? language;
    const out: Record<string, string> = {};
    for (const [key, value] of maps) {
      const text = value[language] ?? value[base];
      if (text !== undefined) {
        out[key] = text;
      }
    }
    return out;
  }
}

/** Resolves catalogs and resources: `textResolver.catalog(name, 'tr', criteria, load)`. */
export const textResolver: TextResolver = new TextResolverImpl();
