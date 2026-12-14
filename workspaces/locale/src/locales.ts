import {
  callLanguage,
  DeveloperError,
  type LanguagePolicy,
  languagePolicy,
  languageTags,
  testResets,
} from '@leyyo/core';
import { texts } from '@leyyo/common-i18n';

/** How a custom locale is registered: `locales.register('en-x-foo-bar', { parent: 'en' })`. */
export interface LocaleOptions {
  /**
   * The locale its texts fall back to, a standard tag or a custom one registered before
   * (`en`); without it the tag's own standard part (`pt-BR` for `pt-BR-x-legal`).
   */
  readonly parent?: string;
  /**
   * Other spellings callers send in `Accept-Language` (`en-Foo-Bar`); they never reach texts,
   * the call or `Content-Language`, which carry the registered tag.
   */
  readonly aliases?: readonly string[];
}

/** The settings of the locales, given once at startup: `locales.configure({ allowed: [...] })`. */
export interface LocaleSettings {
  /**
   * The locales the application speaks, standard or registered (`['en', 'tr', 'pt-BR']`); a
   * caller gets the closest of them. Without it every standard and registered locale is taken as
   * the caller asks for it.
   */
  readonly allowed?: readonly string[];
}

/** The locale chosen for a call, and its language. */
export interface LocaleMatch {
  /** The canonical tag: `zh-Hant-TW`, `en-x-foo-bar`. */
  readonly locale: string;
  /** Its language subtag, the language of leyyo/core: `zh`, `en`. */
  readonly language: string;
}

/**
 * The locales of the application: regions, scripts and custom locales over the languages of
 * leyyo/core. Standard BCP 47 tags (`pt-BR`, `zh-Hant`, `sr-Latn-RS`) are taken without
 * registering, canonical (language lowercase, script title case, region uppercase, private-use
 * lowercase). A custom locale is a tag with a private-use part, `en-x-foo-bar`, registered once at
 * startup; nothing is registered after the first call.
 * @see BCP 47
 */
export interface Locales {
  /** The registered custom locales, canonical, in the order of registration. */
  readonly registered: readonly string[];
  /** The allowed locales, canonical; `undefined` when every locale is taken. */
  readonly allowed: readonly string[] | undefined;
  /**
   * Registers a custom locale at startup; answers its canonical tag.
   * @throws {DeveloperError} `leyyo.i18n.invalid-locale` for a tag without a private-use part
   * (`en-Foo-Bar`; the fix gives `en-x-foo-bar`), `leyyo.i18n.duplicate-locale` for a tag
   * registered before in any spelling, `leyyo.i18n.invalid-locale-alias` and
   * `leyyo.i18n.duplicate-locale-alias` for an alias that is malformed, taken or a registered
   * tag, `leyyo.i18n.unknown-locale` for a parent that is neither standard nor registered,
   * `leyyo.i18n.locale-late` after the first call.
   */
  register(tag: string, options?: LocaleOptions): string;
  /**
   * Adds an alias at startup: a tag callers send that stands for `target`, a standard tag or a
   * registered custom locale (`locales.alias('zh-TW', 'zh-Hant-TW')`). It is matched in any case
   * on incoming tags (`Accept-Language`, `accept`); texts, the call and `Content-Language` carry
   * only the target. One table with the aliases of `register`. Answers the target, canonical.
   * @throws {DeveloperError} `leyyo.i18n.unknown-locale` for a target that is neither standard nor
   * registered, `leyyo.i18n.invalid-locale-alias` for a malformed alias,
   * `leyyo.i18n.duplicate-locale-alias` for an alias that is taken, a registered tag or its own
   * target, `leyyo.i18n.locale-late` after the first call.
   */
  alias(alias: string, target: string): string;
  /**
   * Sets the settings at startup.
   * @throws {DeveloperError} `leyyo.i18n.unknown-locale` for an allowed locale that is neither
   * standard nor registered, `leyyo.i18n.locale-late` after the first call.
   */
  configure(settings: LocaleSettings): void;
  /**
   * Makes the locales the language policy of leyyo/core (`languagePolicy.use`), so
   * `callLanguage.set` and every transport take them, and the fallback chain of the texts of
   * `@leyyo/common-i18n` (`texts.useFallback`), after checking that every language of the text
   * files is a canonical tag, and a custom one is registered.
   * @throws {DeveloperError} `leyyo.i18n.locale-file` for a text file of another name,
   * `leyyo.core.language-policy.repeated` when another policy is in use.
   */
  attach(): void;
  /**
   * The tag a call may carry for `tag`: `find`'s answer, cut to its closest allowed form (its
   * shorter forms or its parents) when locales are allowed; `undefined` when there is none. The
   * `accept` of the language policy.
   */
  accept(tag: string): string | undefined;
  /**
   * The canonical tag a caller's tag stands for: an alias's locale, a standard tag canonical, a
   * registered custom one; an unregistered custom tag gives its standard part. `undefined` for a
   * malformed tag.
   */
  find(tag: string): string | undefined;
  /**
   * The locales a text of `locale` is looked for in, best first: the locale, its parent's chain
   * (a registered parent) or its shorter forms (`pt-BR-x-legal` → `pt-BR` → `pt`), then the
   * default locale of the application (`callLanguage.defaultLocale`).
   */
  chain(locale: string): readonly string[];
  /**
   * The locale an `Accept-Language` value gets: the closest allowed locale to the caller's
   * choices, by `q` and then by order (the lookup of RFC 4647: the tag, its shorter forms; then a
   * locale of the same language and script); `undefined` when the caller asks for nothing the
   * service speaks, as the `negotiate` of the language policy of leyyo/core: the caller then
   * applies its default (`callLanguage.default`). Tags are matched in any case; `q=0`, `*`,
   * malformed tags and entries with a malformed weight are left out, and the extensions of a tag
   * (`-u-ca-buddhist`, `-t-...`) are dropped: a calendar or a collation is no locale of texts.
   * @see RFC 9110 (`Accept-Language`, `qvalue`)
   * @see RFC 4647 (lookup)
   */
  negotiate(header: string | undefined): LocaleMatch | undefined;
  /**
   * The locale `Intl` formats `locale` with: a registered parent's, else its standard part
   * (`pt-BR` for `pt-BR-x-legal`).
   */
  format(locale: string): string;
  /** Forgets every locale and setting, and the fallback chain of the texts. Only for tests. */
  $testReset(): void;
}

/** A registered custom locale. */
interface CustomLocale {
  readonly tag: string;
  readonly parent: string | undefined;
}

/** A subtag of a private-use part, and of an alias. */
const SUBTAG = /^[a-z0-9]{1,8}$/i;
const PRIVATE_USE = '-x-';

class LocalesImpl implements Locales {
  private _customs = new Map<string, CustomLocale>();
  private _aliases = new Map<string, string>();
  private _allowed: readonly string[] | undefined;
  private _isSealed = false;
  private _isAttached = false;
  /** The language policy of leyyo/core the locales give once attached. */
  private readonly _policy: LanguagePolicy = {
    accept: (tag) => this.accept(tag),
    negotiate: (header) => this.negotiate(header)?.locale,
    languageOf: (tag) => new Intl.Locale(tag).language,
  };

  get registered(): readonly string[] {
    return [...this._customs.keys()];
  }

  get allowed(): readonly string[] | undefined {
    return this._allowed;
  }

  register(tag: string, options: LocaleOptions = {}): string {
    this._open(`locales.register('${tag}')`);
    const canonical = this._custom(tag);
    if (this._customs.has(canonical) || this._aliases.has(canonical.toLowerCase())) {
      throw new DeveloperError(
        'leyyo.i18n.duplicate-locale',
        `The locale ${canonical} is registered already`,
        {
          locale: tag,
          canonical,
          hint: 'A locale has one registration; spellings of the same tag are the same locale, and a second one would silently replace the first.',
          fix: `Register ${canonical} once, with all its aliases: locales.register('${canonical}', { aliases: [...] }).`,
        },
      );
    }
    const parent = options.parent === undefined ? undefined : this._known(options.parent, tag);
    const aliases = (options.aliases ?? []).map((a) => this._alias(a, canonical));
    this._customs.set(canonical, { tag: canonical, parent });
    for (const alias of aliases) {
      this._aliases.set(alias, canonical);
    }
    return canonical;
  }

  alias(alias: string, target: string): string {
    this._open(`locales.alias('${alias}', '${target}')`);
    const canonical = this._known(target, alias);
    this._aliases.set(this._alias(alias, canonical), canonical);
    return canonical;
  }

  configure(settings: LocaleSettings): void {
    this._open('locales.configure(...)');
    this._allowed =
      settings.allowed === undefined
        ? undefined
        : [...new Set(settings.allowed.map((a) => this._known(a, a)))];
  }

  attach(): void {
    for (const language of texts.languages) {
      const canonical = this._parse(language);
      const isRegistered =
        canonical !== undefined &&
        (!canonical.includes(PRIVATE_USE) || this._customs.has(canonical));
      if (canonical !== language || !isRegistered) {
        throw new DeveloperError(
          'leyyo.i18n.locale-file',
          `The texts of ${language} are never found: ${language} is not the canonical tag of a known locale`,
          {
            language,
            hint: 'Texts are found by the canonical tag of a locale (pt-BR, zh-Hant, en-x-foo-bar), so a text file is named after it; a custom locale is registered first.',
            fix:
              canonical === undefined
                ? `Name the file after a BCP 47 tag, e.g. assets/i18n/pt-BR.json.`
                : canonical === language
                  ? `Register the locale before attaching: locales.register('${canonical}', { parent: '...' }).`
                  : `Rename assets/i18n/${language}.json to ${canonical}.json.`,
          },
        );
      }
    }
    languagePolicy.use(this._policy);
    texts.useFallback((language) => this.chain(language));
    this._isAttached = true;
  }

  accept(tag: string): string | undefined {
    this._isSealed = true;
    const found = this.find(tag);
    const allowed = this._allowed;
    return found === undefined || allowed === undefined
      ? found
      : this._own(found).find((t) => allowed.includes(t));
  }

  find(tag: string): string | undefined {
    const alias = this._aliases.get(this._spelling(tag));
    if (alias !== undefined) {
      return alias;
    }
    const canonical = this._parse(tag);
    if (!canonical?.includes(PRIVATE_USE)) {
      return canonical;
    }
    return this._customs.has(canonical) ? canonical : this._standard(canonical);
  }

  chain(locale: string): readonly string[] {
    this._isSealed = true;
    const found = this.find(locale);
    const own = found === undefined ? this._shorter(locale) : this._own(found);
    return [...new Set([...own, ...this._own(callLanguage.defaultLocale)])];
  }

  negotiate(header: string | undefined): LocaleMatch | undefined {
    this._isSealed = true;
    const requested = header === undefined ? [] : this._requested(header);
    const locale = this._closest(requested);
    return locale === undefined
      ? undefined
      : { locale, language: new Intl.Locale(locale).language };
  }

  format(locale: string): string {
    const found = this.find(locale) ?? locale;
    const parent = this._customs.get(found)?.parent;
    return parent === undefined ? this._standard(found) : this.format(parent);
  }

  $testReset(): void {
    this._customs = new Map();
    this._aliases = new Map();
    this._allowed = undefined;
    this._isSealed = false;
    if (this._isAttached) {
      texts.useFallback(undefined);
      languagePolicy.$testReset();
      this._isAttached = false;
    }
  }

  /** The chain of a known locale without the default: its parent's, else its shorter forms. */
  private _own(locale: string): readonly string[] {
    const parent = this._customs.get(locale)?.parent;
    return parent === undefined ? this._shorter(locale) : [locale, ...this._own(parent)];
  }

  /**
   * The tag and its shorter forms, as the lookup of RFC 4647 cuts them: the last subtag, and a
   * single-letter one left at the end (`pt-BR-x-legal` → `pt-BR` → `pt`).
   * @see RFC 4647
   */
  private _shorter(tag: string): readonly string[] {
    const parts = tag.split('-');
    const out: string[] = [];
    while (parts.length > 0) {
      out.push(parts.join('-'));
      parts.pop();
      while (parts.length > 0 && (parts.at(-1)?.length ?? 0) <= 1) {
        parts.pop();
      }
    }
    return out;
  }

  /**
   * The closest allowed locale to the requested ones, by their order: the lookup of RFC 4647
   * (the tag, then its shorter forms), then an allowed locale of the same language; a candidate
   * written in another script than the caller's (`zh` and `zh-Hans` for `zh-TW`, which is
   * `zh-Hant`) is never taken, as the parent locales of CLDR never cross a script.
   * @see RFC 4647
   * @see Unicode TR35 (CLDR)
   */
  private _closest(requested: readonly string[]): string | undefined {
    const allowed = this._allowed;
    if (allowed === undefined) {
      return requested[0];
    }
    for (const tag of requested) {
      const script = this._scriptOf(tag);
      const isReadable = (t: string): boolean => {
        const other = this._scriptOf(t);
        return script === undefined || other === undefined || other === script;
      };
      const near =
        this._own(tag).find((t) => allowed.includes(t) && isReadable(t)) ??
        allowed.find((a) => this._languageOf(a) === this._languageOf(tag) && isReadable(a));
      if (near !== undefined) {
        return near;
      }
    }
    return undefined;
  }

  /**
   * The likely script of a tag (`Hant` for `zh-TW`, `Hans` for `zh`); `undefined` when unknown.
   * @see Unicode TR35 (CLDR)
   */
  private _scriptOf(tag: string): string | undefined {
    try {
      return new Intl.Locale(this._standard(tag)).maximize().script;
    } catch {
      return undefined;
    }
  }

  /**
   * The locales of an `Accept-Language` value, best first (by `q`, then by order), each as
   * `find` gives it without its extensions; malformed tags, `*`, `q=0` and entries whose weight
   * is not a `qvalue` (`q=2`, `q=abc`, `q=`) are left out. The `q` parameter is matched in any
   * case.
   * @see RFC 9110
   */
  private _requested(header: string): readonly string[] {
    const tags = languageTags
      .rangesOf(header)
      .map((r) => this.find(this._withoutExtensions(r.tag) ?? r.tag))
      .filter((t): t is string => t !== undefined);
    return [...new Set(tags)];
  }

  /**
   * A tag, canonical, without its extensions (`en-US-u-ca-buddhist` → `en-US`), its private-use
   * part kept (`en-u-nu-thai-x-foo-bar` → `en-x-foo-bar`); `undefined` when it is malformed (an
   * alias such as `en-Foo-Bar` is then found by its own spelling).
   * @see BCP 47
   */
  private _withoutExtensions(tag: string): string | undefined {
    const canonical = this._parse(tag);
    if (canonical === undefined) {
      return undefined;
    }
    const at = canonical.indexOf(PRIVATE_USE);
    const base = new Intl.Locale(at < 0 ? canonical : canonical.slice(0, at)).baseName;
    return `${base}${at < 0 ? '' : canonical.slice(at)}`;
  }

  /**
   * The canonical tag of a custom locale.
   * @throws {DeveloperError} `leyyo.i18n.invalid-locale` for a tag without a private-use part.
   * @see BCP 47
   */
  /**
   * A custom tag for a standard one that was meant as a name: the language and a region right
   * after it stay, the other parts become the private-use part, as they were likely meant as one
   * name (`en-Velo-partner` → `en-x-velo-partner`, `tr-TR-ist` → `tr-TR-x-ist`); with nothing
   * else, a placeholder name (`pt-BR` → `pt-BR-x-name`).
   */
  private _customOf(canonical: string): string {
    const [language = canonical, ...rest] = canonical.split('-');
    const isRegion = /^([A-Za-z]{2}|\d{3})$/.test(rest[0] ?? '');
    const head = isRegion ? `${language}-${rest[0] ?? ''}` : language;
    const tail = isRegion ? rest.slice(1) : rest;
    return `${head}-x-${tail.length === 0 ? 'name' : tail.join('-').toLowerCase()}`;
  }

  private _custom(tag: string): string {
    const canonical = this._parse(tag);
    if (canonical?.includes(PRIVATE_USE) === true) {
      return canonical;
    }
    const suggested = canonical === undefined ? this._suggest(tag) : undefined;
    throw new DeveloperError(
      'leyyo.i18n.invalid-locale',
      canonical === undefined
        ? `The locale ${tag} is not a BCP 47 tag`
        : `The locale ${tag} is standard and needs no registration`,
      {
        locale: tag,
        hint: 'Standard BCP 47 tags (pt-BR, zh-Hant) are taken without registering; anything else is a custom locale, written with a private-use part after -x-, so no standard tag can ever mean it.',
        fix:
          canonical !== undefined
            ? `Use '${canonical}' without registering it, or register a custom locale: locales.register('${this._customOf(canonical)}').`
            : suggested !== undefined
              ? `Register it as '${suggested}' and keep '${tag}' as an alias: locales.register('${suggested}', { aliases: ['${tag}'] }).`
              : `Write it as a language and a private-use part: locales.register('en-x-name').`,
      },
    );
  }

  /** The `-x-` form of a malformed tag (`en-Foo-Bar` → `en-x-foo-bar`), when there is one. */
  private _suggest(tag: string): string | undefined {
    const parts = tag.trim().split(/[-_]/);
    for (let size = parts.length - 1; size >= 1; size--) {
      const head = this._parse(parts.slice(0, size).join('-'));
      const rest = parts.slice(size);
      if (head !== undefined && rest.every((p) => SUBTAG.test(p))) {
        const joiner = head.includes(PRIVATE_USE) ? '-' : PRIVATE_USE;
        return this._parse(`${head}${joiner}${rest.join('-')}`);
      }
    }
    return undefined;
  }

  /**
   * The canonical tag of a standard or a registered locale.
   * @throws {DeveloperError} `leyyo.i18n.unknown-locale` otherwise.
   * @see BCP 47
   */
  private _known(tag: string, of: string): string {
    const canonical = this._parse(tag);
    if (
      canonical !== undefined &&
      (!canonical.includes(PRIVATE_USE) || this._customs.has(canonical))
    ) {
      return canonical;
    }
    throw new DeveloperError('leyyo.i18n.unknown-locale', `The locale ${tag} is not known`, {
      locale: tag,
      of,
      hint: 'A parent, an allowed locale or the target of an alias is a standard BCP 47 tag or a custom locale registered before it.',
      fix:
        canonical === undefined
          ? `Write ${tag} as a BCP 47 tag, e.g. 'pt-BR'.`
          : `Register ${canonical} first: locales.register('${canonical}', { parent: '...' }).`,
    });
  }

  /**
   * An alias in its compared spelling (lower case, dashes).
   * @throws {DeveloperError} `leyyo.i18n.invalid-locale-alias`, `leyyo.i18n.duplicate-locale-alias`.
   */
  private _alias(alias: string, of: string): string {
    const spelling = this._spelling(alias);
    if (!spelling.split('-').every((p) => SUBTAG.test(p))) {
      throw new DeveloperError(
        'leyyo.i18n.invalid-locale-alias',
        `The alias ${alias} of ${of} is not a tag`,
        {
          alias,
          locale: of,
          hint: 'An alias is a spelling callers send in Accept-Language: subtags of 1 to 8 letters or digits.',
          fix: `Write it as callers send it, e.g. '${of.replace(PRIVATE_USE, '-')}'.`,
        },
      );
    }
    const registered = this._parse(alias);
    if (
      this._aliases.has(spelling) ||
      spelling === of.toLowerCase() ||
      (registered !== undefined && this._customs.has(registered))
    ) {
      throw new DeveloperError(
        'leyyo.i18n.duplicate-locale-alias',
        `The alias ${alias} of ${of} is taken`,
        {
          alias,
          locale: of,
          taken: this._aliases.get(spelling) ?? registered ?? of,
          hint: 'An alias leads to one locale and is never a registered tag or its own locale, so a caller always gets the same locale for it.',
          fix: `Give ${alias} once, to one locale other than itself, and never register it as a tag.`,
        },
      );
    }
    return spelling;
  }

  /**
   * Fails after the first call.
   * @throws {DeveloperError} `leyyo.i18n.locale-late`.
   */
  private _open(action: string): void {
    if (this._isSealed) {
      throw new DeveloperError('leyyo.i18n.locale-late', `${action} came after the first call`, {
        action,
        hint: 'Locales are set at startup: calls already answered with the locales of that time, and a change would make calls disagree.',
        fix: `Run ${action} at startup, before the server listens and before the first text is looked up.`,
      });
    }
  }

  /**
   * The canonical tag of a BCP 47 tag (`_` taken as `-`); `undefined` when it is malformed.
   * @see BCP 47
   */
  private _parse(tag: string): string | undefined {
    try {
      return new Intl.Locale(tag.trim().replace(/_/g, '-')).toString();
    } catch {
      return undefined;
    }
  }

  /** The spelling aliases are compared in: lower case, dashes. */
  private _spelling(tag: string): string {
    return tag.trim().replace(/_/g, '-').toLowerCase();
  }

  /** The tag without its private-use part. */
  private _standard(tag: string): string {
    const at = tag.indexOf(PRIVATE_USE);
    return at < 0 ? tag : tag.slice(0, at);
  }

  private _languageOf(tag: string): string {
    return tag.split('-')[0] ?? tag;
  }
}

/**
 * The locales of the application: `locales.register('en-x-foo-bar', { parent: 'en' })`,
 * `locales.configure({ allowed: ['en', 'pt-BR'] })`, `locales.attach()` at startup.
 */
export const locales: Locales = new LocalesImpl();

// Back to the start in a test: testResets.$testRun() of @leyyo/core.
testResets.register('leyyo.i18n.locales', () => {
  locales.$testReset();
});
