import { config, DeveloperError, logger } from '@leyyo/core';
import { TextClientConfig } from './config/text-client.config.ts';

const log = logger.named('leyyo.i18n.TextCache');

/**
 * A cache shared by the pods of a service (Redis, Valkey, ...), under the local one. Its keys get
 * the cache's own prefix. `@leyyo/i18n-cache` gives one over a cache of `@leyyo/cache`.
 */
export interface TextSharedCache {
  getMany(keys: readonly string[]): Promise<(string | undefined)[]>;
  setMany(entries: readonly (readonly [string, string])[], ttlSeconds: number): Promise<void>;
  delete(keys: readonly string[]): Promise<number>;
  addToSet(key: string, members: readonly string[], ttlSeconds: number): Promise<void>;
  members(key: string): Promise<string[]>;
}

/**
 * Entries the local cache keeps by default (`maxLocalEntries` of `textClient.configure`): keys
 * multiply by language, entity, resource key and variation, so a long-running pod would otherwise
 * grow without limit. 50,000 entries of small texts are some tens of MB at most.
 */
export const TEXT_CACHE_MAX_LOCAL_ENTRIES = 50_000;

/** A key to read and the subject a change clears it by (a catalog, a bundle, a resource). */
export interface CacheKey {
  readonly key: string;
  readonly subject: string;
}

/** A value of the local cache; `isMissing` marks a name the server does not have. */
interface LocalEntry {
  readonly subject: string;
  readonly value: unknown;
  readonly isMissing: boolean;
  readonly expiresAt: number;
}

/** A value as the shared cache keeps it: `{ v }` found, `{ m: 1 }` missing. */
type SharedEntry = { readonly v: unknown } | { readonly m: 1 };

/**
 * Cache-aside with negative caching (the leyyo `cas` rule) for the texts of a service: the local
 * cache, then the shared one when given, then the text server. Keys that miss
 * both are read from the server once per process at a time; a failing read caches nothing. The
 * shared cache is only a cache (the global `cas` rule): when it fails, a read takes its keys as
 * misses and a write or a clear is skipped, each logged at `warn`, so a Redis outage never fails a text the
 * server answers. Every
 * key is listed under its subject, so a change clears every variation and language of it. The
 * local cache is a least-recently-used one of at most `maxEntries`: an expired entry is deleted
 * when it is found, the least recently read one when a new one would pass the limit; an eviction
 * is counted (`evicted`), the first one warned of, every one logged at debug.
 */
export class TextCache {
  /** In the order of their last use, the least recent first. */
  private readonly _local = new Map<string, LocalEntry>();
  private readonly _subjects = new Map<string, Set<string>>();
  private readonly _flights = new Map<string, Promise<unknown>>();
  private readonly _shared: TextSharedCache | undefined;
  private readonly _maxEntries: number;
  private _evicted = 0;

  /**
   * @param shared The cache shared by the pods, when there is one.
   * @param maxEntries The entries the local cache keeps at most.
   * @throws {DeveloperError} `leyyo.i18n.client.invalid-max-local-entries` for a limit that is not
   * a whole number of 1 or more.
   */
  constructor(shared: TextSharedCache | undefined, maxEntries = TEXT_CACHE_MAX_LOCAL_ENTRIES) {
    if (!Number.isSafeInteger(maxEntries) || maxEntries < 1) {
      throw new DeveloperError(
        'leyyo.i18n.client.invalid-max-local-entries',
        'The local text cache needs a limit of 1 or more entries',
        {
          maxEntries,
          hint: 'The local cache keeps the texts of a pod; the limit keeps it from growing without end.',
          fix: `Leave maxLocalEntries out (${String(TEXT_CACHE_MAX_LOCAL_ENTRIES)}) or give a whole number of 1 or more: textClient.configure({ ..., maxLocalEntries: 100000 }).`,
        },
      );
    }
    this._shared = shared;
    this._maxEntries = maxEntries;
  }

  /** The entries of the local cache now. */
  get size(): number {
    return this._local.size;
  }

  /** The subjects that list local entries now. */
  get subjectCount(): number {
    return this._subjects.size;
  }

  /** The entries evicted from the local cache since it was made, to keep it under its limit. */
  get evicted(): number {
    return this._evicted;
  }

  /**
   * The values of the keys, `undefined` for a missing one. `fetch` reads the keys that miss both
   * caches and gives the found ones; a key it leaves out is missing.
   */
  async read<T>(
    keys: readonly CacheKey[],
    fetch: (keys: readonly CacheKey[]) => Promise<ReadonlyMap<string, T>>,
  ): Promise<Map<string, T | undefined>> {
    const out = new Map<string, T | undefined>();
    const now = Date.now();
    let misses: CacheKey[] = [];
    for (const k of keys) {
      const entry = this._local.get(k.key);
      if (entry !== undefined && entry.expiresAt > now) {
        // Read again: the most recent now, the last to be evicted.
        this._local.delete(k.key);
        this._local.set(k.key, entry);
        out.set(k.key, entry.isMissing ? undefined : (entry.value as T));
      } else {
        if (entry !== undefined) {
          this._drop(k.key, entry);
        }
        misses.push(k);
      }
    }
    if (misses.length > 0 && this._shared !== undefined) {
      const found = await this._readShared(misses);
      const left: CacheKey[] = [];
      misses.forEach((k, index) => {
        const raw = found[index];
        const entry = raw === undefined ? undefined : this._decode(k, raw);
        if (entry === undefined) {
          // A miss, or a text that is not an entry: the server answers it and the entry is written again.
          left.push(k);
          return;
        }
        const value = 'v' in entry ? (entry.v as T) : undefined;
        this._keepLocal(k, value);
        out.set(k.key, value);
      });
      misses = left;
    }
    const waits: Promise<unknown>[] = [];
    const own: CacheKey[] = [];
    for (const k of misses) {
      const flight = this._flights.get(k.key);
      if (flight === undefined) {
        own.push(k);
      } else {
        waits.push(flight.then((v) => void out.set(k.key, v as T | undefined)));
      }
    }
    if (own.length > 0) {
      // `fetch` runs inside a promise: a throw before its first await rejects `batch` too.
      const batch = (async () => fetch(own))().then(async (found) => {
        await this._keep(own.map((k) => [k, found.get(k.key)] as const));
        return found;
      });
      for (const k of own) {
        const one = batch.then((found) => found.get(k.key));
        this._flights.set(k.key, one);
        void one.then(
          () => this._flights.delete(k.key),
          () => this._flights.delete(k.key),
        );
      }
      waits.unshift(
        batch.then((found) => {
          own.forEach((k) => out.set(k.key, found.get(k.key)));
        }),
      );
    }
    // Every read gets its handler at once, also the joined ones: when the own read fails first,
    // a joined one that fails later never rejects with no one listening. The first failure is
    // thrown, the own read's before the joined ones.
    const settled = await Promise.allSettled(waits);
    const failed = settled.find((s): s is PromiseRejectedResult => s.status === 'rejected');
    if (failed !== undefined) {
      throw failed.reason;
    }
    return out;
  }

  /** Keeps values (`undefined` for a missing one) in both caches, listed under their subjects. */
  async put(entries: readonly (readonly [CacheKey, unknown])[]): Promise<void> {
    await this._keep(entries);
  }

  /**
   * Forgets every key of the subjects, in both caches. The local cache is always cleared; when the
   * shared one fails, the clear is skipped there with one warning (its keys expire with their time
   * to live), so a Redis outage never fails the change that cleared them.
   */
  async clear(subjects: readonly string[]): Promise<void> {
    for (const subject of subjects) {
      for (const key of this._subjects.get(subject) ?? []) {
        this._local.delete(key);
      }
      this._subjects.delete(subject);
    }
    if (this._shared === undefined || subjects.length === 0) {
      return;
    }
    try {
      await this._clearShared(this._shared, subjects);
    } catch (e) {
      log.warn('the shared text cache could not be cleared; its texts expire on their own', e, {
        subjects: subjects.length,
      });
    }
  }

  /** Forgets everything local. */
  forget(): void {
    this._local.clear();
    this._subjects.clear();
    this._flights.clear();
  }

  private async _keep(entries: readonly (readonly [CacheKey, unknown])[]): Promise<void> {
    for (const [k, value] of entries) {
      this._keepLocal(k, value);
    }
    if (this._shared === undefined || entries.length === 0) {
      return;
    }
    try {
      await this._writeShared(this._shared, entries);
    } catch (e) {
      log.warn('the shared text cache could not be written; the texts stay local', e, {
        keys: entries.length,
      });
    }
  }

  /**
   * The texts of the keys in the shared cache, by position; all missing, with a warning, when it
   * cannot be read, so the server answers them.
   */
  private async _readShared(keys: readonly CacheKey[]): Promise<readonly (string | undefined)[]> {
    if (this._shared === undefined) {
      return [];
    }
    try {
      return await this._shared.getMany(keys.map((k) => this._sharedKey(k.key)));
    } catch (e) {
      log.warn('the shared text cache could not be read; the texts are read from the server', e, {
        keys: keys.length,
      });
      return [];
    }
  }

  /** Deletes the keys listed under the subjects in the shared cache, with their lists. */
  private async _clearShared(shared: TextSharedCache, subjects: readonly string[]): Promise<void> {
    const sharedKeys: string[] = [];
    for (const subject of subjects) {
      const index = this._indexKey(subject);
      sharedKeys.push(index, ...(await shared.members(index)));
    }
    await shared.delete(sharedKeys);
  }

  /** Writes the entries to the shared cache and lists them under their subjects there. */
  private async _writeShared(
    shared: TextSharedCache,
    entries: readonly (readonly [CacheKey, unknown])[],
  ): Promise<void> {
    const found = entries.filter(([, v]) => v !== undefined);
    const missing = entries.filter(([, v]) => v === undefined);
    await shared.setMany(
      found.map(([k, v]) => [this._sharedKey(k.key), JSON.stringify({ v })] as const),
      this._ttls().foundTtlSeconds,
    );
    await shared.setMany(
      missing.map(([k]) => [this._sharedKey(k.key), JSON.stringify({ m: 1 })] as const),
      this._ttls().missingTtlSeconds,
    );
    const bySubject = new Map<string, string[]>();
    for (const [k] of entries) {
      bySubject.set(k.subject, [...(bySubject.get(k.subject) ?? []), this._sharedKey(k.key)]);
    }
    for (const [subject, keys] of bySubject) {
      await shared.addToSet(this._indexKey(subject), keys, this._ttls().foundTtlSeconds);
    }
  }

  /**
   * How long texts are kept (the leyyo `cas` rule): `I18N_CLIENT_FOUND_TTL_SECONDS` (600) and
   * `I18N_CLIENT_MISSING_TTL_SECONDS` (300), the defaults before the config is loaded.
   */
  private _ttls(): Pick<TextClientConfig, 'foundTtlSeconds' | 'missingTtlSeconds'> {
    return config.isLoaded ? config.get(TextClientConfig) : new TextClientConfig();
  }

  /**
   * The entry of a text of the shared cache; `undefined`, with a warning, for a text that is not
   * one (corrupt, or written by something else), so it is read again like a miss.
   */
  private _decode(k: CacheKey, raw: string): SharedEntry | undefined {
    let entry: unknown;
    try {
      entry = JSON.parse(raw);
    } catch {
      entry = undefined;
    }
    if (
      entry !== null &&
      typeof entry === 'object' &&
      !Array.isArray(entry) &&
      ('v' in entry || ('m' in entry && entry.m === 1))
    ) {
      return entry as SharedEntry;
    }
    log.warn('a cached text is not readable; it is read from the server again', { key: k.key });
    return undefined;
  }

  private _keepLocal(k: CacheKey, value: unknown): void {
    const isMissing = value === undefined;
    const ttls = this._ttls();
    const ttl = isMissing ? ttls.missingTtlSeconds : ttls.foundTtlSeconds;
    const before = this._local.get(k.key);
    if (before !== undefined) {
      this._drop(k.key, before);
    }
    this._local.set(k.key, {
      subject: k.subject,
      value,
      isMissing,
      expiresAt: Date.now() + ttl * 1000,
    });
    const keys = this._subjects.get(k.subject) ?? new Set<string>();
    keys.add(k.key);
    this._subjects.set(k.subject, keys);
    while (this._local.size > this._maxEntries) {
      this._evictOldest();
    }
  }

  /** Evicts the least recently used entry, counted and logged. */
  private _evictOldest(): void {
    const oldest = this._local.entries().next();
    if (oldest.done === true) {
      return;
    }
    const [key, entry] = oldest.value;
    this._drop(key, entry);
    this._evicted++;
    if (this._evicted === 1) {
      log.warn('the local text cache is full; the least recently used texts are evicted', {
        maxEntries: this._maxEntries,
      });
    }
    log.debug('a text was evicted from the local cache', { key, evicted: this._evicted });
  }

  /** Removes an entry from the local cache and from the list of its subject. */
  private _drop(key: string, entry: LocalEntry): void {
    this._local.delete(key);
    const keys = this._subjects.get(entry.subject);
    if (keys !== undefined) {
      keys.delete(key);
      if (keys.size === 0) {
        this._subjects.delete(entry.subject);
      }
    }
  }

  private _sharedKey(key: string): string {
    return `i18n:${key}`;
  }

  private _indexKey(subject: string): string {
    return `i18n-keys:${subject}`;
  }
}
