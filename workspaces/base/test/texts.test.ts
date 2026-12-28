import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import {
  I18nChangedError,
  InvalidI18nError,
  LanguageNotEditableError,
  I18nCatalogTypeItems,
  I18nNotFoundError,
  I18nSourceModeItems,
  UnknownLanguageError,
  I18nFileVersionError,
} from '@leyyo/i18n';
import en from '../src/assets/i18n/en.json' with { type: 'json' };

// Every exported literal value and error class has an en text (the leyyo `txt` rule).
const texts = en as Record<string, Record<string, string> | undefined>;

describe('en texts', () => {
  test('[i18n-t50] every literal value has a text', () => {
    for (const value of I18nCatalogTypeItems) {
      assert.equal(typeof texts['leyyo.i18n.I18nCatalogType']?.[value], 'string', value);
    }
    for (const value of I18nSourceModeItems) {
      assert.equal(typeof texts['leyyo.i18n.I18nSourceMode']?.[value], 'string', value);
    }
  });

  test('[i18n-t51] every error class has a text', () => {
    for (const cls of [
      InvalidI18nError,
      LanguageNotEditableError,
      I18nChangedError,
      I18nNotFoundError,
      UnknownLanguageError,
      I18nFileVersionError,
    ]) {
      assert.equal(typeof texts['leyyo.i18n.error']?.[cls.name], 'string', cls.name);
    }
  });
});
