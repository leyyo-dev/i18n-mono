import { describe, expect, it } from 'vitest';
import {
  InvalidTextError,
  TextCatalogTypeItems,
  TextCycleError,
  TextNotFoundError,
} from '@leyyo/i18n';
import en from '../src/assets/i18n/en.json' with { type: 'json' };

// Every exported literal value and error class has an en text (the leyyo `txt` rule).
const texts = en as Record<string, Record<string, string> | undefined>;

describe('[3.1] en texts', () => {
  it('[3.1.1] every literal value has a text', () => {
    for (const value of TextCatalogTypeItems) {
      expect(texts['leyyo.i18n.TextCatalogType']?.[value], value).toBeTypeOf('string');
    }
  });

  it('[3.1.2] every error class has a text', () => {
    for (const cls of [InvalidTextError, TextCycleError, TextNotFoundError]) {
      expect(texts['leyyo.i18n.error']?.[cls.name], cls.name).toBeTypeOf('string');
    }
  });
});
