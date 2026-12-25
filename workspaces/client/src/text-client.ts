import { BaseError, config, DeveloperError, logger, testResets } from '@leyyo/core';
import type { RemoteTextSource } from '@leyyo/common-i18n';
import {
  textCheck,
  textLanguages,
  TextSourceModeItems,
  type TextBundleChange,
  type TextCatalogsChange,
  type TextDoc,
  type TextLanguageMap,
  type TextPlain,
  type TextResourcesChange,
  type TextSourceMode,
  type TextValue,
  type TextVariations,
} from '@leyyo/i18n';
import type { TextQuery, TextReader, TextSender } from './channels.ts';
import { TextCache, type CacheKey, type TextSharedCache } from './text-cache.ts';
import { TextClientConfig } from './config/text-client.config.ts';
import { ContextVariations } from './context-variations.ts';

const log = logger.named('leyyo.i18n.TextClient');

/** Query keys the text server keeps for itself; a variation never has one. */
/** How long the last languages serve after a failed read before the server is asked again (30 s). */
const LANGUAGES_RETRY_MS = 30_000;
const RESERVED = new Set(['language', 'lang', 'names', 'limit', 'offset']);

/** Options of `textClient.configure`. */
export interface TextClientOptions {
  /** Where resources come from: `server` reads them, `app` owns and sends them. */
  readonly mode: TextSourceMode;
  /** How the server is read: `httpTextReader('texts')` of `@leyyo/i18n-http`. */
  readonly reader: TextReader;
  /**
   * How resources are sent in the `app` mode: `httpTextSender(...)` of `@leyyo/i18n-http` or
   * `brokerTextSender(...)` of `@leyyo/i18n-broker`.
   */
  readonly sender?: TextSender;
  /**
   * A cache shared by the pods under the local one: `textCacheOf('main')` of `@leyyo/i18n-cache`;
   * only the local cache without it.
   */
  readonly cache?: TextSharedCache;
  /**
   * The entries the local cache of the pod keeps at most, 50,000 by default
   * (`TEXT_CACHE_MAX_LOCAL_ENTRIES`): a key per language, catalog or resource key and variation.
   * Past it the least recently read entries are evicted (counted, the first one warned of), so
   * texts of rarely read resources are read again from the shared cache or the server.
   */
  readonly maxLocalEntries?: number;
  /**
   * The variations of a read that gives none, from the fields of the running call: each dimension
   * names a field of a `defineAslRules` set, a field of a DTO in it by a dotted path
   * (`{ tenant: 'tenant', device: 'client.device' }`), read once per call; a call without the
   * field reads without that dimension. A `pii`, `secret` or `isUnbounded` field (an id: every
   * value would be a variation of its own) or an unknown one fails `configure`
   * (`leyyo.i18n.client.invalid-variation-field`). A function (`() => ({ tenant: [...] })`) is
   * for what no field holds. The dimensions are the application's; none by default (i18n-141).
   */
  readonly variations?: (() => TextVariations) | Readonly<Record<string, string>>;
}

/**
 * What listens to the bundles of a live source; `text-hub.ts` sets it when it loads, so the client
 * does not import it. Returns what stops the listening.
 */
let liveListener: ((bundles: readonly string[]) => () => void) | undefined;

/**
 * Sets what listens to the bundles of a live source; `textHub` does it.
 * @internal
 */
export function useLiveListener(listener: (bundles: readonly string[]) => () => void): void {
  liveListener = listener;
}

/** Options of `textClient.source`. */
export interface TextSourceOptions {
  /**
   * Listens to the bundles through the hub (`textHub`) and loads the texts again when one of their
   * catalogs, or a bundle, changes (a webhook brings them too), so new error texts and labels show
   * without a restart; off by default.
   */
  readonly isLive?: boolean;
}

/**
 * What `textClient.forget` clears, by name: catalogs, bundles, or resources of an entity. A
 * webhook of `@leyyo/i18n-webhook` carries only these names; the texts are read again from the
 * server when they are next used.
 */
export interface TextForget {
  readonly catalogs?: readonly string[];
  readonly bundles?: readonly string[];
  readonly resources?: { readonly entity: string; readonly keys: readonly string[] };
}

/** The parts of an entity's texts by their catalog suffix, as the `txt` rule names them. */
const ENTITY_PARTS: Readonly<Record<string, string>> = {
  meta: 'meta',
  properties: 'property',
  actions: 'actions',
};

/** Texts of one language by root, a part below it, then key. */
type Entries = Record<string, Record<string, string | Record<string, string>>>;

/**
 * The texts of a service, read from a text server through cache-aside (`cas` rule): the
 * local cache, the shared one when given (`@leyyo/i18n-cache`), then the server through the
 * reader. Without a language a text comes in
 * every published language (`TextDoc`), with one as a plain text: the language is resolved as the
 * server resolves it (an unpublished one becomes its alias or the default, never an error). A name the server does not have is left
 * out of the answer. Changes come from a broker (`@leyyo/i18n-broker`) or a webhook
 * (`@leyyo/i18n-webhook`), which call the `apply*` methods.
 */
export interface TextClient {
  /** The source mode; `undefined` before `configure`. */
  readonly mode: TextSourceMode | undefined;
  /**
   * Sets the client up; called once at start, again only in tests.
   * @throws {DeveloperError} `leyyo.i18n.client.invalid-mode` for a mode that is not `server` or
   * `app`, `leyyo.i18n.client.invalid-max-local-entries` for a `maxLocalEntries` that is not a
   * whole number of 1 or more.
   */
  configure(options: TextClientOptions): void;
  /** The catalogs of the bundles, flattened, in every language. */
  bundleValues(
    bundles: readonly string[],
    variations?: TextVariations,
  ): Promise<Record<string, TextDoc>>;
  /** The catalogs of the bundles, flattened, in a language. */
  bundlePlain(
    bundles: readonly string[],
    language: string,
    variations?: TextVariations,
  ): Promise<Record<string, TextPlain>>;
  /** The catalogs, in every language. */
  catalogValues(
    catalogs: readonly string[],
    variations?: TextVariations,
  ): Promise<Record<string, TextDoc>>;
  /** The catalogs, in a language. */
  catalogPlain(
    catalogs: readonly string[],
    language: string,
    variations?: TextVariations,
  ): Promise<Record<string, TextPlain>>;
  /**
   * The resources of an entity by key, in every language (the `server` mode).
   * @throws {DeveloperError} `leyyo.i18n.client.wrong-mode` in the `app` mode.
   */
  resourceValues(
    entity: string,
    keys: readonly string[],
    variations?: TextVariations,
  ): Promise<Record<string, TextDoc>>;
  /** The resources of an entity by key, in a language; the errors of `resourceValues`. */
  resourcePlain(
    entity: string,
    keys: readonly string[],
    language: string,
    variations?: TextVariations,
  ): Promise<Record<string, TextPlain>>;
  /**
   * Sends a resource the service owns to the text server through the sender (the `app` mode).
   * @throws {DeveloperError} `leyyo.i18n.client.wrong-mode` in the `server` mode, and
   * `leyyo.i18n.client.no-sender` without a sender.
   */
  sendResource(
    entity: string,
    key: string,
    values: Readonly<Record<string, TextValue>>,
  ): Promise<void>;
  /**
   * The bundles as a text source of `@leyyo/common-i18n`, without variations:
   * `texts.useRemote(textClient.source(['company.project.web-ui'], { isLive: true }))`. A
   * catalog becomes the root the leyyo `txt` rule gives it, so `errorTexts` and `texts.find` see
   * it: `{project}#errors` the root `{project}.error` (a text per error class), an entity's
   * `#meta`, `#properties` and `#actions` the entity's root under `meta`, `property` and
   * `actions`; any other catalog (an enum, a project's own texts) its own name.
   */
  source(bundles: readonly string[], options?: TextSourceOptions): RemoteTextSource;
  /**
   * Calls the listener after a change of catalogs or a bundle was applied, with their names; a
   * listener that fails is logged. Returns a function that removes it.
   */
  onChange(listener: (names: readonly string[]) => Promise<void> | void): () => void;
  /**
   * Applies catalogs that changed: kept as the read without variations, the rest cleared.
   * @throws {InvalidTextError} of `@leyyo/i18n` when the change breaks the model
   * (`textCheck.catalogsChange`); nothing is applied then.
   */
  applyCatalogs(change: TextCatalogsChange): Promise<void>;
  /**
   * Applies resources that changed, the same way.
   * @throws {InvalidTextError} when the change breaks the model (`textCheck.resourcesChange`).
   */
  applyResources(change: TextResourcesChange): Promise<void>;
  /**
   * Applies a bundle that changed: its catalogs now.
   * @throws {InvalidTextError} when the change breaks the model (`textCheck.bundleChange`).
   */
  applyBundle(change: TextBundleChange): Promise<void>;
  /**
   * Clears what changed, by name, from the local cache and the shared one, so the next read takes
   * the texts from the server; then calls the `onChange` listeners with the catalogs and bundles.
   * Nothing is applied from the change itself, so a late or repeated notice never brings back
   * older texts.
   */
  forget(change: TextForget): Promise<void>;
  /** The catalogs of a bundle, read once and kept; empty for a bundle that does not exist. */
  bundleCatalogs(bundle: string): Promise<readonly string[]>;
  /** Forgets the setup and the local cache. Only for tests. */
  $testReset(): void;
}

/** A key of the caches, safe for any name or resource key. */
const keyOf = (...parts: readonly string[]): string => JSON.stringify(parts);

class TextClientImpl implements TextClient {
  private _options: TextClientOptions | undefined;
  /** The variations read from the call's fields, when the setup names them. */
  private _contextVariations: ContextVariations | undefined;
  private _cache: TextCache | undefined;
  private _languages:
    { readonly map: Promise<TextLanguageMap>; readonly until: number } | undefined;
  private _listeners: ((names: readonly string[]) => Promise<void> | void)[] = [];

  get mode(): TextSourceMode | undefined {
    return this._options?.mode;
  }

  configure(options: TextClientOptions): void {
    if (!(TextSourceModeItems as readonly string[]).includes(options.mode)) {
      throw new DeveloperError(
        'leyyo.i18n.client.invalid-mode',
        'The text source mode is not known',
        {
          mode: options.mode,
          hint: 'A service reads its resources from the text server (server) or owns them (app).',
          fix: "Give mode 'server' or 'app': textClient.configure({ mode: 'server', reader }).",
        },
      );
    }
    // Checked before anything is set: a wrong field fails the setup as a whole.
    const contextVariations =
      options.variations === undefined || typeof options.variations === 'function'
        ? undefined
        : new ContextVariations(options.variations);
    const cache = new TextCache(
      options.cache,
      options.maxLocalEntries ?? this._env().maxLocalEntries,
    );
    this._options = options;
    this._contextVariations = contextVariations;
    this._cache = cache;
    this._languages = undefined;
  }

  async bundleValues(
    bundles: readonly string[],
    variations?: TextVariations,
  ): Promise<Record<string, TextDoc>> {
    return this.catalogValues(await this._catalogsOf(bundles), variations);
  }

  async bundlePlain(
    bundles: readonly string[],
    language: string,
    variations?: TextVariations,
  ): Promise<Record<string, TextPlain>> {
    return this.catalogPlain(await this._catalogsOf(bundles), language, variations);
  }

  async catalogValues(
    catalogs: readonly string[],
    variations?: TextVariations,
  ): Promise<Record<string, TextDoc>> {
    const vary = this._variations(variations);
    return this._read(
      catalogs,
      (name) => ({ key: keyOf('doc', name, vary.key), subject: keyOf('catalog', name) }),
      (names) => this._setup().reader.catalogs(names, vary.query),
    );
  }

  async catalogPlain(
    catalogs: readonly string[],
    language: string,
    variations?: TextVariations,
  ): Promise<Record<string, TextPlain>> {
    const vary = this._variations(variations);
    const resolved = await this._language(language);
    return this._read(
      catalogs,
      (name) => ({
        key: keyOf('plain', resolved, name, vary.key),
        subject: keyOf('catalog', name),
      }),
      (names) => this._setup().reader.catalogTexts(names, resolved, vary.query),
    );
  }

  async resourceValues(
    entity: string,
    keys: readonly string[],
    variations?: TextVariations,
  ): Promise<Record<string, TextDoc>> {
    this._mode('server', 'resourceValues');
    const vary = this._variations(variations);
    return this._read(
      keys,
      (key) => ({
        key: keyOf('resource-doc', entity, key, vary.key),
        subject: keyOf('resource', entity, key),
      }),
      (picked) => this._setup().reader.resources(entity, picked, vary.query),
    );
  }

  async resourcePlain(
    entity: string,
    keys: readonly string[],
    language: string,
    variations?: TextVariations,
  ): Promise<Record<string, TextPlain>> {
    this._mode('server', 'resourcePlain');
    const vary = this._variations(variations);
    const resolved = await this._language(language);
    return this._read(
      keys,
      (key) => ({
        key: keyOf('resource-plain', resolved, entity, key, vary.key),
        subject: keyOf('resource', entity, key),
      }),
      (picked) => this._setup().reader.resourceTexts(entity, picked, resolved, vary.query),
    );
  }

  async sendResource(
    entity: string,
    key: string,
    values: Readonly<Record<string, TextValue>>,
  ): Promise<void> {
    this._mode('app', 'sendResource');
    const sender = this._setup().sender;
    if (sender === undefined) {
      throw new DeveloperError('leyyo.i18n.client.no-sender', 'The text client has no sender', {
        hint: 'In the app mode the service sends its resources to the text server, over HTTP or a broker; the client needs one of them.',
        fix: "Give a sender: textClient.configure({ mode: 'app', reader, sender: httpTextSender('texts') }).",
      });
    }
    await sender.send({ entity, key, values });
  }

  source(bundles: readonly string[], options: TextSourceOptions = {}): RemoteTextSource {
    const load = async (): Promise<Record<string, Entries>> => {
      const docs = await this.catalogValues(await this._catalogsOf(bundles), {});
      // Every level has no prototype: a name from the server (`__proto__`) is only a key here.
      const byLanguage: Record<string, Entries> = Object.create(null) as Record<string, Entries>;
      for (const [catalog, doc] of Object.entries(docs)) {
        const [root, part] = this._rootOf(catalog);
        for (const [key, value] of Object.entries(doc)) {
          for (const [language, text] of Object.entries(value)) {
            const roots = (byLanguage[language] ??= this._bare());
            const entries = (roots[root] ??= this._bare());
            if (part === undefined) {
              entries[key] = text;
            } else {
              const group = entries[part];
              (typeof group === 'object' ? group : (entries[part] = this._bare()))[key] = text;
            }
          }
        }
      }
      return byLanguage;
    };
    const name = `text server ${bundles.join(', ')}`;
    if (options.isLive !== true) {
      return { name, load };
    }
    return {
      name,
      load,
      watch: (changed) => {
        // The changes of the bundles come through the hub; the source only hears that they came.
        const stopListening = liveListener?.(bundles);
        const stopChange = this.onChange(async (names) => {
          const own = await this._catalogsOf(bundles);
          if (names.some((n) => bundles.includes(n) || own.includes(n))) {
            changed();
          }
        });
        return () => {
          stopChange();
          stopListening?.();
        };
      },
    };
  }

  onChange(listener: (names: readonly string[]) => Promise<void> | void): () => void {
    this._listeners.push(listener);
    return () => {
      this._listeners = this._listeners.filter((l) => l !== listener);
    };
  }

  async applyCatalogs(given: TextCatalogsChange): Promise<void> {
    const change = textCheck.catalogsChange(given);
    const names = Object.keys(change.catalogs);
    const cache = await this._caches();
    await cache.clear(names.map((n) => keyOf('catalog', n)));
    await cache.put(
      Object.entries(change.catalogs).map(([name, doc]) => [
        { key: keyOf('doc', name, ''), subject: keyOf('catalog', name) },
        Object.keys(doc).length === 0 ? undefined : doc,
      ]),
    );
    await this._changed(names);
  }

  async applyResources(given: TextResourcesChange): Promise<void> {
    const change = textCheck.resourcesChange(given);
    const cache = await this._caches();
    const keys = Object.keys(change.values);
    await cache.clear(keys.map((k) => keyOf('resource', change.entity, k)));
    await cache.put(
      Object.entries(change.values).map(([key, doc]) => [
        {
          key: keyOf('resource-doc', change.entity, key, ''),
          subject: keyOf('resource', change.entity, key),
        },
        Object.keys(doc).length === 0 ? undefined : doc,
      ]),
    );
  }

  async applyBundle(given: TextBundleChange): Promise<void> {
    const change = textCheck.bundleChange(given);
    const cache = await this._caches();
    const subject = keyOf('bundle', change.bundle);
    await cache.clear([subject]);
    await cache.put([
      [
        { key: keyOf('bundle', change.bundle), subject },
        change.catalogs.length === 0 ? undefined : change.catalogs,
      ],
    ]);
    await this._changed([change.bundle]);
  }

  async forget(change: TextForget): Promise<void> {
    const catalogs = change.catalogs ?? [];
    const bundles = change.bundles ?? [];
    const resources = change.resources;
    const cache = await this._caches();
    await cache.clear([
      ...catalogs.map((n) => keyOf('catalog', n)),
      ...bundles.map((b) => keyOf('bundle', b)),
      ...(resources?.keys ?? []).map((k) => keyOf('resource', resources?.entity ?? '', k)),
    ]);
    const names = [...catalogs, ...bundles];
    if (names.length > 0) {
      await this._changed(names);
    }
  }

  async bundleCatalogs(bundle: string): Promise<readonly string[]> {
    return (await this._bundles([bundle]))[bundle] ?? [];
  }

  $testReset(): void {
    this._cache?.forget();
    this._options = undefined;
    this._contextVariations = undefined;
    this._cache = undefined;
    this._languages = undefined;
    this._listeners = [];
  }

  /** The catalogs of the bundles, flattened, each once. */
  private async _catalogsOf(bundles: readonly string[]): Promise<string[]> {
    const found = await this._bundles(bundles);
    return [...new Set(Object.values(found).flat())];
  }

  /**
   * The catalogs of each bundle. A bundle not in the cache is read whole, without variations, and
   * its catalogs are kept too, since the server gives them anyway.
   */
  private async _bundles(bundles: readonly string[]): Promise<Record<string, string[]>> {
    const cache = await this._caches();
    const found = await cache.read<string[]>(
      [...new Set(bundles)].map((b) => ({ key: keyOf('bundle', b), subject: keyOf('bundle', b) })),
      async (missing) => {
        const out = new Map<string, string[]>();
        for (const k of missing) {
          const bundle = (JSON.parse(k.key) as string[])[1] ?? '';
          const docs = new Map(Object.entries(await this._setup().reader.bundles([bundle], {})));
          await cache.put(
            [...docs].map(([name, doc]) => [
              { key: keyOf('doc', name, ''), subject: keyOf('catalog', name) },
              doc,
            ]),
          );
          if (docs.size > 0) {
            out.set(k.key, [...docs.keys()]);
          }
        }
        return out;
      },
    );
    const out: Record<string, string[]> = {};
    for (const bundle of bundles) {
      const catalogs = found.get(keyOf('bundle', bundle));
      if (catalogs !== undefined) {
        out[bundle] = catalogs;
      }
    }
    return out;
  }

  /** Reads names through the caches; a name the server does not have is left out. */
  private async _read<T>(
    names: readonly string[],
    key: (name: string) => CacheKey,
    fetch: (names: readonly string[]) => Promise<Readonly<Record<string, T>>>,
  ): Promise<Record<string, T>> {
    const unique = [...new Set(names)];
    const keys = unique.map(key);
    const nameOf = new Map(keys.map((k, index) => [k.key, unique[index] ?? '']));
    const cache = await this._caches();
    const found = await cache.read<T>(keys, async (missing) => {
      const fetched = await fetch(missing.map((k) => nameOf.get(k.key) ?? ''));
      return new Map(
        missing.flatMap((k) => {
          const value = fetched[nameOf.get(k.key) ?? ''];
          return value === undefined ? [] : [[k.key, value] as const];
        }),
      );
    });
    const out: Record<string, T> = {};
    for (const k of keys) {
      const value = found.get(k.key);
      if (value !== undefined) {
        out[nameOf.get(k.key) ?? ''] = value;
      }
    }
    return out;
  }

  /** The variations of a read, given or from the setup, as a query and as a cache key. */
  private _variations(given: TextVariations | undefined): {
    readonly query: TextQuery;
    readonly key: string;
  } {
    const variations = given ?? this._fromSetup() ?? {};
    const query: Record<string, string[]> = {};
    for (const dimension of Object.keys(variations).sort()) {
      if (RESERVED.has(dimension)) {
        throw new DeveloperError(
          'leyyo.i18n.client.reserved-variation',
          'A variation dimension is a reserved query key',
          {
            dimension,
            hint: 'The text server reads language, lang, names, limit and offset itself; a dimension of that name would be taken for them.',
            fix: `Rename the dimension ${dimension}, e.g. to ${dimension}-code, in the variations and in the catalogs.`,
          },
        );
      }
      const values = [...new Set(variations[dimension] ?? [])].sort();
      if (values.length > 0) {
        query[dimension] = values;
      }
    }
    return { query, key: Object.keys(query).length === 0 ? '' : JSON.stringify(query) };
  }

  /**
   * The language a plain read gets, as the server resolves it (published, its alias, else the
   * default), so `az` and `tr` share their cache. The server's languages are read once and again
   * after 10 minutes; a failed first read is not kept, a later one leaves the languages read last
   * (i18n-t145).
   */
  private async _language(requested: string): Promise<string> {
    const now = Date.now();
    if (this._languages === undefined || this._languages.until <= now) {
      const before = this._languages?.map;
      const { languagesTtlMs } = this._env();
      const reading = this._setup().reader.languages();
      const held: { map: Promise<TextLanguageMap>; until: number } = {
        map: reading,
        until: now + languagesTtlMs,
      };
      this._languages = held;
      if (before === undefined) {
        reading.catch(() => {
          if (this._languages === held) {
            this._languages = undefined;
          }
        });
      } else {
        // The languages hardly change: the old ones serve while the server is down, and it is asked
        // again soon, not at every read.
        held.map = reading.catch((e: unknown) => {
          held.until = Date.now() + Math.min(languagesTtlMs, LANGUAGES_RETRY_MS);
          log.warn('the languages of the text server could not be read; the last ones are used', e);
          return before;
        });
      }
    }
    return textLanguages.resolve(requested, await this._languages.map);
  }

  /**
   * The root of a catalog in the texts of `@leyyo/common-i18n` and the part below it: `X#errors`
   * is `X.error`, `X#properties` is `X` under `property`, any other catalog its own name.
   */
  private _rootOf(catalog: string): readonly [string, string | undefined] {
    const at = catalog.lastIndexOf('#');
    if (at < 0) {
      return [catalog, undefined];
    }
    const model = catalog.slice(0, at);
    const suffix = catalog.slice(at + 1);
    if (suffix === 'errors') {
      return [`${model}.error`, undefined];
    }
    return [model, Object.hasOwn(ENTITY_PARTS, suffix) ? (ENTITY_PARTS[suffix] ?? suffix) : suffix];
  }

  /** An object without a prototype, for keys that come from the server. */
  private _bare<T>(): Record<string, T> {
    return Object.create(null) as Record<string, T>;
  }

  /** Tells the listeners of a change; one that fails is logged. */
  private async _changed(names: readonly string[]): Promise<void> {
    for (const listener of this._listeners) {
      try {
        await listener(names);
      } catch (e) {
        log.error('a text change listener failed', BaseError.cast(e), { names: names.join(', ') });
      }
    }
  }

  private _mode(mode: TextSourceMode, method: string): void {
    const current = this._setup().mode;
    if (current !== mode) {
      throw new DeveloperError(
        'leyyo.i18n.client.wrong-mode',
        'The method does not fit the text source mode',
        {
          method,
          mode: current,
          hint:
            current === 'app'
              ? 'In the app mode the service owns its resources; it sends them and never reads them from the text server.'
              : 'In the server mode the text server owns the resources; the service reads them and never sends them.',
          fix:
            current === 'app'
              ? 'Read the resources from your own store, or configure the client with mode: server.'
              : 'Write the resources on the text server, or configure the client with mode: app.',
        },
      );
    }
  }

  /** The variations the setup gives a read: its function, or the fields of the call. */
  private _fromSetup(): TextVariations | undefined {
    const given = this._setup().variations;
    if (typeof given === 'function') {
      return given();
    }
    return this._contextVariations?.read();
  }

  private _setup(): TextClientOptions {
    if (this._options === undefined) {
      throw new DeveloperError(
        'leyyo.i18n.client.not-configured',
        'The text client is not set up',
        {
          hint: 'The client needs its source mode and the HTTP client of the text server before a read.',
          fix: "Call textClient.configure({ mode: 'server', reader: httpTextReader('texts') }) at start.",
        },
      );
    }
    return this._options;
  }

  /** The settings of `I18N_CLIENT_*`; their defaults before the config is loaded. */
  private _env(): TextClientConfig {
    return config.isLoaded ? config.get(TextClientConfig) : new TextClientConfig();
  }

  private _caches(): Promise<TextCache> {
    const setup = this._setup();
    this._cache ??= new TextCache(
      setup.cache,
      setup.maxLocalEntries ?? this._env().maxLocalEntries,
    );
    return Promise.resolve(this._cache);
  }
}

/** The text client of the process: `textClient.configure({ mode: 'server', reader })`. */
export const textClient: TextClient = new TextClientImpl();

// Back to the start in a test: testResets.$testRun() of @leyyo/core.
testResets.register('leyyo.i18n.text-client', () => {
  textClient.$testReset();
});
