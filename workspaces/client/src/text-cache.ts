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

/** Seconds a found text stays (the leyyo `cas` rule). */
const FOUND_TTL_SECONDS = 600;
/** Seconds a missing one stays. */
const MISSING_TTL_SECONDS = 300;

/** A key to read and the subject a change clears it by (a catalog, a bundle, a resource). */
export interface CacheKey {
  readonly key: string;
  readonly subject: string;
}

/** A value of the local cache; `isMissing` marks a name the server does not have. */
interface LocalEntry {
  readonly value: unknown;
  readonly isMissing: boolean;
  readonly expiresAt: number;
}

/** A value as the shared cache keeps it: `{ v }` found, `{ m: 1 }` missing. */
type SharedEntry = { readonly v: unknown } | { readonly m: 1 };

/**
 * Cache-aside with negative caching (the leyyo `cas` rule) for the texts of a service: the local
 * cache, then the shared one when given, then the text server. Keys that miss
 * both are read from the server once per process at a time; a failing read caches nothing. Every
 * key is listed under its subject, so a change clears every variation and language of it.
 */
export class TextCache {
  private readonly _local = new Map<string, LocalEntry>();
  private readonly _subjects = new Map<string, Set<string>>();
  private readonly _flights = new Map<string, Promise<unknown>>();
  private readonly _shared: TextSharedCache | undefined;

  constructor(shared: TextSharedCache | undefined) {
    this._shared = shared;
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
        out.set(k.key, entry.isMissing ? undefined : (entry.value as T));
      } else {
        misses.push(k);
      }
    }
    if (misses.length > 0 && this._shared !== undefined) {
      const found = await this._shared.getMany(misses.map((k) => this._sharedKey(k.key)));
      const left: CacheKey[] = [];
      misses.forEach((k, index) => {
        const raw = found[index];
        if (raw === undefined) {
          left.push(k);
          return;
        }
        const entry = JSON.parse(raw) as SharedEntry;
        const value = 'v' in entry ? (entry.v as T) : undefined;
        this._keepLocal(k, value);
        out.set(k.key, value);
      });
      misses = left;
    }
    const waits: Promise<void>[] = [];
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
      const batch = fetch(own).then(async (found) => {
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
      const found = await batch;
      own.forEach((k) => out.set(k.key, found.get(k.key)));
    }
    await Promise.all(waits);
    return out;
  }

  /** Keeps values (`undefined` for a missing one) in both caches, listed under their subjects. */
  async put(entries: readonly (readonly [CacheKey, unknown])[]): Promise<void> {
    await this._keep(entries);
  }

  /** Forgets every key of the subjects, in both caches. */
  async clear(subjects: readonly string[]): Promise<void> {
    const sharedKeys: string[] = [];
    for (const subject of subjects) {
      for (const key of this._subjects.get(subject) ?? []) {
        this._local.delete(key);
      }
      this._subjects.delete(subject);
      if (this._shared !== undefined) {
        const index = this._indexKey(subject);
        sharedKeys.push(index, ...(await this._shared.members(index)));
      }
    }
    if (this._shared !== undefined && sharedKeys.length > 0) {
      await this._shared.delete(sharedKeys);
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
    const found = entries.filter(([, v]) => v !== undefined);
    const missing = entries.filter(([, v]) => v === undefined);
    await this._shared.setMany(
      found.map(([k, v]) => [this._sharedKey(k.key), JSON.stringify({ v })] as const),
      FOUND_TTL_SECONDS,
    );
    await this._shared.setMany(
      missing.map(([k]) => [this._sharedKey(k.key), JSON.stringify({ m: 1 })] as const),
      MISSING_TTL_SECONDS,
    );
    const bySubject = new Map<string, string[]>();
    for (const [k] of entries) {
      bySubject.set(k.subject, [...(bySubject.get(k.subject) ?? []), this._sharedKey(k.key)]);
    }
    for (const [subject, keys] of bySubject) {
      await this._shared.addToSet(this._indexKey(subject), keys, FOUND_TTL_SECONDS);
    }
  }

  private _keepLocal(k: CacheKey, value: unknown): void {
    const isMissing = value === undefined;
    const ttl = isMissing ? MISSING_TTL_SECONDS : FOUND_TTL_SECONDS;
    this._local.set(k.key, { value, isMissing, expiresAt: Date.now() + ttl * 1000 });
    const keys = this._subjects.get(k.subject) ?? new Set<string>();
    keys.add(k.key);
    this._subjects.set(k.subject, keys);
  }

  private _sharedKey(key: string): string {
    return `i18n:${key}`;
  }

  private _indexKey(subject: string): string {
    return `i18n-keys:${subject}`;
  }
}
