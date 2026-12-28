import type { I18nDoc, I18nPlain, I18nValue } from './types.ts';

/** Turns texts in every language into the texts of one language. */
export interface I18nResolver {
  /**
   * One text per key in a language, else its base language (`tr-TR` → `tr`), else the fallback
   * (the default language of the server); a key without any of them is left out.
   */
  plain(doc: I18nDoc, language: string, fallback?: string): I18nPlain;
}

class I18nResolverImpl implements I18nResolver {
  plain(doc: I18nDoc, language: string, fallback?: string): I18nPlain {
    const base = language.split('-')[0] ?? language;
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(doc)) {
      const text =
        this._own(value, language) ??
        this._own(value, base) ??
        (fallback === undefined ? undefined : this._own(value, fallback));
      if (text !== undefined) {
        out[key] = text;
      }
    }
    return out;
  }

  /** The text of a language, only when the value has it itself (never `toString` of its prototype). */
  private _own(value: I18nValue, language: string): string | undefined {
    return Object.hasOwn(value, language) ? value[language] : undefined;
  }
}

/** Texts of one language: `i18nResolver.plain(doc, 'tr', 'en')`. */
export const i18nResolver: I18nResolver = new I18nResolverImpl();
