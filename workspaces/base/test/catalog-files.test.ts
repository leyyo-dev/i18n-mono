import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import {
  InvalidTextError,
  textCatalogFiles,
  TextFileVersionError,
  type TextCatalog,
} from '@leyyo/i18n';
import pkg from '../package.json' with { type: 'json' };

const errors: TextCatalog = {
  name: 'company.project#errors',
  type: 'errors',
  values: { OrderLockedError: { en: 'Order {{orderId}} is locked' } },
};

describe('files', () => {
  test('[i18n-t33] a file is { version, name, type, data }, the version the major and minor of @leyyo/i18n', () => {
    assert.equal(textCatalogFiles.version, pkg.version.split('.').slice(0, 2).join('.'));
    testMatch.same(textCatalogFiles.of(errors), {
      version: textCatalogFiles.version,
      name: 'company.project#errors',
      type: 'errors',
      data: { OrderLockedError: { en: 'Order {{orderId}} is locked' } },
    });
  });

  test('[i18n-t34] reading leaves out empty texts and keys without a text', () => {
    const file = {
      version: textCatalogFiles.version,
      name: 'company.project.TaskStatus',
      type: 'enum',
      data: { open: { en: 'Open', tr: '' }, closed: { en: '', tr: '' } },
    };
    testMatch.same(textCatalogFiles.read(file), {
      name: 'company.project.TaskStatus',
      type: 'enum',
      values: { open: { en: 'Open' } },
    });
  });

  test('[i18n-t35] another version, or a file that breaks the model, is refused', () => {
    const file = { ...textCatalogFiles.of(errors), version: '9.9' };
    assert.throws(() => textCatalogFiles.read(file), TextFileVersionError);
    assert.throws(
      () => textCatalogFiles.read({ ...file, version: undefined }),
      TextFileVersionError,
    );
    const good = textCatalogFiles.of(errors);
    assert.throws(() => textCatalogFiles.read({ ...good, type: 'ui' }), InvalidTextError);
    assert.throws(() => textCatalogFiles.read({ ...good, name: 'nofqn' }), InvalidTextError);
    assert.throws(() => textCatalogFiles.read({ ...good, data: { A: 'x' } }), InvalidTextError);
  });
});

describe('merge', () => {
  test('[i18n-t36] adds only what the server lacks; an existing text stays', () => {
    const incoming: TextCatalog = {
      name: errors.name,
      type: 'errors',
      values: {
        OrderLockedError: { en: 'Changed', tr: 'Sipariş {{orderId}} kilitli' },
        OrderGoneError: { en: 'Order {{orderId}} is gone' },
      },
    };
    const merged = textCatalogFiles.merge(errors, incoming);
    testMatch.same(merged.catalog.values, {
      OrderLockedError: { en: 'Order {{orderId}} is locked', tr: 'Sipariş {{orderId}} kilitli' },
      OrderGoneError: { en: 'Order {{orderId}} is gone' },
    });
    testMatch.same(merged.added, ['OrderLockedError.tr', 'OrderGoneError.en']);
    testMatch.same(errors.values['OrderLockedError'], { en: 'Order {{orderId}} is locked' });
  });

  test('[i18n-t37] a catalog the server lacks is taken whole; a second merge adds nothing', () => {
    const first = textCatalogFiles.merge(undefined, errors);
    testMatch.same(first, { catalog: errors, added: ['OrderLockedError.en'] });
    testMatch.same(textCatalogFiles.merge(first.catalog, errors).added, []);
  });
});
