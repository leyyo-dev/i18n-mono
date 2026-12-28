import { cache, CacheBase } from '@leyyo/cache';
import type { I18nSharedCache } from '@leyyo/i18n-client';

/**
 * A cache of `@leyyo/cache` as the shared cache of the text client: the connection itself, or the
 * name it was attached under (`main` by default), found on first use, so it may be attached later
 * than the client is set up.
 */
class CacheI18nShared implements I18nSharedCache {
  private readonly _ref: CacheBase | string;
  private _cache: CacheBase | undefined;

  constructor(ref: CacheBase | string) {
    this._ref = ref;
  }

  getMany(keys: readonly string[]): Promise<(string | undefined)[]> {
    return this._get().getMany(keys);
  }

  setMany(entries: readonly (readonly [string, string])[], ttlSeconds: number): Promise<void> {
    return this._get().setMany(entries, ttlSeconds);
  }

  delete(keys: readonly string[]): Promise<number> {
    return this._get().delete(keys);
  }

  addToSet(key: string, members: readonly string[], ttlSeconds: number): Promise<void> {
    return this._get().addToSet(key, members, ttlSeconds);
  }

  members(key: string): Promise<string[]> {
    return this._get().members(key);
  }

  private _get(): CacheBase {
    this._cache ??= this._ref instanceof CacheBase ? this._ref : cache.get(this._ref);
    return this._cache;
  }
}

/**
 * The shared cache of the text client over a cache of `@leyyo/cache`:
 * `i18nClient.configure({ mode: 'server', reader: httpI18nReader('texts'), cache: i18nCacheOf('main') })`.
 * @throws {DeveloperError} on first use, `leyyo.cache.not-found` when no cache is attached under
 * the name.
 */
export function i18nCacheOf(ref: CacheBase | string = 'main'): I18nSharedCache {
  return new CacheI18nShared(ref);
}
