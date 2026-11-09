import type { TextDoc, TextPlain } from './types.ts';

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
        value[language] ?? value[base] ?? (fallback === undefined ? undefined : value[fallback]);
      if (text !== undefined) {
        out[key] = text;
      }
    }
    return out;
  }
}

/** Texts of one language: `textResolver.plain(doc, 'tr', 'en')`. */
export const textResolver: TextResolver = new TextResolverImpl();
