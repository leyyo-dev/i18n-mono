import type { TextDoc, TextPlain, TextValue } from './types.ts';

/** Turns texts in every language into the texts of one language. */
export interface TextResolver {
  /**
   * One text per key in a language, else its base language (`tr-TR` → `tr`), else the fallback
   * (the default language of the server); a key without any of them is left out.
   */
  plain(doc: TextDoc, language: string, fallback?: string): TextPlain;
}

class TextResolverImpl implements TextResolver {
  plain(doc: TextDoc, language: string, fallback?: string): TextPlain {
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
  private _own(value: TextValue, language: string): string | undefined {
    return Object.hasOwn(value, language) ? value[language] : undefined;
  }
}

/** Texts of one language: `textResolver.plain(doc, 'tr', 'en')`. */
export const textResolver: TextResolver = new TextResolverImpl();
