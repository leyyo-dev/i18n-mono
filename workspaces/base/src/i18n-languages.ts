import { DeveloperError, LanguageCodeItems, type LanguageCode } from '@leyyo/core';
import { LanguageNotEditableError } from './errors/language-not-editable.error.ts';
import { UnknownLanguageError } from './errors/unknown-language.error.ts';
import type { I18nDoc, I18nLanguageMap, I18nLanguages, I18nValue } from './types.ts';

/** What a check of a written text is about, for its errors. */
export interface I18nSubject {
  readonly kind: 'catalog' | 'resource';
  readonly name: string;
}

/** The languages of a text server that has none set: every code, English by default. */
const OPEN: I18nLanguages = {
  editable: LanguageCodeItems,
  publishable: LanguageCodeItems,
  default: 'en',
};

/**
 * The languages of a text server: which are written (`editable`), which are read (`publishable`,
 * a part of them), the default (one of those) and the aliases (a language read as another,
 * `{ az: 'tr' }`). A read never fails on its language: an unknown or unpublished one becomes its
 * alias or the default. A write fails on a language that is unknown or not editable, and the
 * default always gets a text: the first filled language, in the order of `editable`.
 */
export interface I18nLanguagesTool {
  /** The languages of a server that has none set: every code, English by default. */
  readonly open: I18nLanguages;
  /**
   * The settings, checked.
   * @throws {DeveloperError} `leyyo.i18n.languages.unknown` for a code that is not of ISO 639-1,
   * `.not-editable` for a publishable one that is not editable, `.default-not-published`,
   * `.alias-published` for an alias of a published language, `.alias-unpublished` for an alias
   * to a language that is not published.
   * @see ISO 639-1
   */
  check(settings: I18nLanguages): I18nLanguages;
  /**
   * The language a read gets: the given one when published (`tr-TR` taken as `tr`), its alias,
   * else the default; never an error.
   */
  resolve(requested: string | undefined, settings: I18nLanguages | I18nLanguageMap): LanguageCode;
  /** What clients need to resolve languages themselves. */
  map(settings: I18nLanguages): I18nLanguageMap;
  /**
   * A written text, checked and with the default filled from the first filled language.
   * @throws {UnknownLanguageError} for a language that is not a code of ISO 639-1.
   * @throws {LanguageNotEditableError} for a language that is not editable.
   * @see ISO 639-1
   */
  write(value: I18nValue, settings: I18nLanguages, subject: I18nSubject, path: string): I18nValue;
  /** Only the published languages of every text. */
  publish(doc: I18nDoc, settings: I18nLanguages): I18nDoc;
}

class I18nLanguagesToolImpl implements I18nLanguagesTool {
  readonly open = OPEN;

  check(settings: I18nLanguages): I18nLanguages {
    const codes = [
      ...settings.editable,
      ...settings.publishable,
      settings.default,
      ...Object.entries(settings.aliases ?? {}).flat(),
    ];
    for (const code of codes) {
      if (!this._isKnown(code)) {
        throw new DeveloperError(
          'leyyo.i18n.languages.unknown',
          'A language is not a code of ISO 639-1',
          {
            language: code,
            hint: 'The languages of a text server are the two-letter codes of ISO 639-1 (LanguageCodeItems of @leyyo/core); locales (pt-BR) are texts of their own, kept by @leyyo/i18n-locale.',
            fix: `Replace ${code} with a code of LanguageCodeItems, e.g. 'tr' for 'tr-TR'.`,
          },
        );
      }
    }
    for (const code of settings.publishable) {
      if (!settings.editable.includes(code)) {
        throw new DeveloperError(
          'leyyo.i18n.languages.not-editable',
          'A publishable language is not editable',
          {
            language: code,
            hint: 'A language is read only when it can be written: publishable is a part of editable.',
            fix: `Add ${code} to editable, or take it out of publishable.`,
          },
        );
      }
    }
    if (!settings.publishable.includes(settings.default)) {
      throw new DeveloperError(
        'leyyo.i18n.languages.default-not-published',
        'The default language is not publishable',
        {
          language: settings.default,
          hint: 'A read that matches no language gets the default, so the default must be read.',
          fix: `Add ${settings.default} to publishable, or pick a default among ${settings.publishable.join(', ')}.`,
        },
      );
    }
    for (const [alias, target] of Object.entries(settings.aliases ?? {})) {
      if (settings.publishable.includes(alias as LanguageCode)) {
        throw new DeveloperError(
          'leyyo.i18n.languages.alias-published',
          'An alias is a published language',
          {
            language: alias,
            hint: 'A published language is read as itself; an alias of it would never apply.',
            fix: `Remove ${alias} from aliases, or take it out of publishable.`,
          },
        );
      }
      if (!settings.publishable.includes(target)) {
        throw new DeveloperError(
          'leyyo.i18n.languages.alias-unpublished',
          'An alias leads to a language that is not publishable',
          {
            language: alias,
            target,
            hint: 'An alias is read as its target, so the target must be read.',
            fix: `Point ${alias} to one of ${settings.publishable.join(', ')}, or add ${target} to publishable.`,
          },
        );
      }
    }
    return settings;
  }

  resolve(requested: string | undefined, settings: I18nLanguages | I18nLanguageMap): LanguageCode {
    const code = (requested ?? '').trim().toLowerCase().split(/[-_]/)[0] ?? '';
    if ((settings.publishable as readonly string[]).includes(code)) {
      return code as LanguageCode;
    }
    const aliases = settings.aliases;
    // Only an own alias: `constructor` or `toString` of the prototype is never a language.
    const alias =
      aliases !== undefined && Object.hasOwn(aliases, code)
        ? aliases[code as LanguageCode]
        : undefined;
    return alias ?? settings.default;
  }

  map(settings: I18nLanguages): I18nLanguageMap {
    return {
      publishable: settings.publishable,
      default: settings.default,
      aliases: settings.aliases ?? {},
    };
  }

  write(value: I18nValue, settings: I18nLanguages, subject: I18nSubject, path: string): I18nValue {
    this._check(value, settings, subject, path);
    if (value[settings.default] !== undefined) {
      return value;
    }
    const first = settings.editable.find((code) => value[code] !== undefined);
    const text = first === undefined ? undefined : value[first];
    return text === undefined ? value : { ...value, [settings.default]: text };
  }

  /** The languages of a text: known and editable. */
  private _check(
    value: Readonly<Record<string, string>>,
    settings: I18nLanguages,
    subject: I18nSubject,
    path: string,
  ): void {
    for (const language of Object.keys(value)) {
      const params = { ...subject, path: `${path}.${language}`, language };
      if (!this._isKnown(language)) {
        throw new UnknownLanguageError(params);
      }
      if (!(settings.editable as readonly string[]).includes(language)) {
        throw new LanguageNotEditableError(params);
      }
    }
  }

  publish(doc: I18nDoc, settings: I18nLanguages): I18nDoc {
    if (settings.publishable === LanguageCodeItems) {
      return doc;
    }
    const out: Record<string, I18nValue> = {};
    for (const [key, value] of Object.entries(doc)) {
      out[key] = Object.fromEntries(
        Object.entries(value).filter(([code]) =>
          (settings.publishable as readonly string[]).includes(code),
        ),
      );
    }
    return out;
  }

  private _isKnown(code: string): boolean {
    return (LanguageCodeItems as readonly string[]).includes(code);
  }
}

/** The languages of a text server: `i18nLanguages.resolve('az', settings)` → `tr`. */
export const i18nLanguages: I18nLanguagesTool = new I18nLanguagesToolImpl();
