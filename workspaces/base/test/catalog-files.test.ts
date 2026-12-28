import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import {
  InvalidI18nError,
  i18nCatalogFiles,
  I18nFileVersionError,
  type I18nCatalog,
} from '@leyyo/i18n';
import pkg from '../package.json' with { type: 'json' };

const errors: I18nCatalog = {
  name: 'company.project#errors',
  type: 'errors',
  values: { OrderLockedError: { en: 'Order {{orderId}} is locked' } },
};

describe('files', () => {
  test('[i18n-t33] a file is { version, name, type, data }, the version the major and minor of @leyyo/i18n', () => {
    assert.equal(i18nCatalogFiles.version, pkg.version.split('.').slice(0, 2).join('.'));
    testMatch.same(i18nCatalogFiles.of(errors), {
      version: i18nCatalogFiles.version,
      name: 'company.project#errors',
      type: 'errors',
      data: { OrderLockedError: { en: 'Order {{orderId}} is locked' } },
    });
  });

  test('[i18n-t34] reading leaves out empty texts and keys without a text', () => {
    const file = {
      version: i18nCatalogFiles.version,
      name: 'company.project.TaskStatus',
      type: 'enum',
      data: { open: { en: 'Open', tr: '' }, closed: { en: '', tr: '' } },
    };
    testMatch.same(i18nCatalogFiles.read(file), {
      name: 'company.project.TaskStatus',
      type: 'enum',
      values: { open: { en: 'Open' } },
    });
  });

  test('[i18n-t35] another version, or a file that breaks the model, is refused', () => {
    const file = { ...i18nCatalogFiles.of(errors), version: '9.9' };
    assert.throws(() => i18nCatalogFiles.read(file), I18nFileVersionError);
    assert.throws(
      () => i18nCatalogFiles.read({ ...file, version: undefined }),
      I18nFileVersionError,
    );
    const good = i18nCatalogFiles.of(errors);
    assert.throws(() => i18nCatalogFiles.read({ ...good, type: 'ui' }), InvalidI18nError);
    assert.throws(() => i18nCatalogFiles.read({ ...good, name: 'nofqn' }), InvalidI18nError);
    assert.throws(() => i18nCatalogFiles.read({ ...good, data: { A: 'x' } }), InvalidI18nError);
  });
});

describe('merge', () => {
  test('[i18n-t36] adds only what the server lacks; an existing text stays', () => {
    const incoming: I18nCatalog = {
      name: errors.name,
      type: 'errors',
      values: {
        OrderLockedError: { en: 'Changed', tr: 'Sipariş {{orderId}} kilitli' },
        OrderGoneError: { en: 'Order {{orderId}} is gone' },
      },
    };
    const merged = i18nCatalogFiles.merge(errors, incoming);
    testMatch.same(merged.catalog.values, {
      OrderLockedError: { en: 'Order {{orderId}} is locked', tr: 'Sipariş {{orderId}} kilitli' },
      OrderGoneError: { en: 'Order {{orderId}} is gone' },
    });
    testMatch.same(merged.added, ['OrderLockedError.tr', 'OrderGoneError.en']);
    testMatch.same(errors.values['OrderLockedError'], { en: 'Order {{orderId}} is locked' });
  });

  test('[i18n-t37] a catalog the server lacks is taken whole; a second merge adds nothing', () => {
    const first = i18nCatalogFiles.merge(undefined, errors);
    testMatch.same(first, { catalog: errors, added: ['OrderLockedError.en'] });
    testMatch.same(i18nCatalogFiles.merge(first.catalog, errors).added, []);
  });
});
