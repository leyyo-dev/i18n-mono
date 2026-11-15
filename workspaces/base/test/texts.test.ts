import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  InvalidTextError,
  LanguageNotEditableError,
  TextCatalogTypeItems,
  TextNotFoundError,
  TextSourceModeItems,
  UnknownLanguageError,
  TextFileVersionError,
} from '@leyyo/i18n';
import en from '../src/assets/i18n/en.json' with { type: 'json' };

// Every exported literal value and error class has an en text (the leyyo `txt` rule).
const texts = en as Record<string, Record<string, string> | undefined>;

describe('[3.1] en texts', () => {
  test('[3.1.1] every literal value has a text', () => {
    for (const value of TextCatalogTypeItems) {
      assert.equal(typeof texts['leyyo.i18n.TextCatalogType']?.[value], 'string', value);
    }
    for (const value of TextSourceModeItems) {
      assert.equal(typeof texts['leyyo.i18n.TextSourceMode']?.[value], 'string', value);
    }
  });

  test('[3.1.2] every error class has a text', () => {
    for (const cls of [
      InvalidTextError,
      LanguageNotEditableError,
      TextNotFoundError,
      UnknownLanguageError,
      TextFileVersionError,
    ]) {
      assert.equal(typeof texts['leyyo.i18n.error']?.[cls.name], 'string', cls.name);
    }
  });
});
