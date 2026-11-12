import { describe, expect, it } from 'vitest';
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

describe('[4.1] files', () => {
  it('[4.1.1] a file is { version, name, type, data }, the version the major and minor of @leyyo/i18n', () => {
    expect(textCatalogFiles.version).toBe(pkg.version.split('.').slice(0, 2).join('.'));
    expect(textCatalogFiles.of(errors)).toEqual({
      version: textCatalogFiles.version,
      name: 'company.project#errors',
      type: 'errors',
      data: { OrderLockedError: { en: 'Order {{orderId}} is locked' } },
    });
  });

  it('[4.1.2] reading leaves out empty texts and keys without a text', () => {
    const file = {
      version: textCatalogFiles.version,
      name: 'company.project.TaskStatus',
      type: 'enum',
      data: { open: { en: 'Open', tr: '' }, closed: { en: '', tr: '' } },
    };
    expect(textCatalogFiles.read(file)).toEqual({
      name: 'company.project.TaskStatus',
      type: 'enum',
      values: { open: { en: 'Open' } },
    });
  });

  it('[4.1.3] another version, or a file that breaks the model, is refused', () => {
    const file = { ...textCatalogFiles.of(errors), version: '9.9' };
    expect(() => textCatalogFiles.read(file)).toThrow(TextFileVersionError);
    expect(() => textCatalogFiles.read({ ...file, version: undefined })).toThrow(
      TextFileVersionError,
    );
    const good = textCatalogFiles.of(errors);
    expect(() => textCatalogFiles.read({ ...good, type: 'ui' })).toThrow(InvalidTextError);
    expect(() => textCatalogFiles.read({ ...good, name: 'nofqn' })).toThrow(InvalidTextError);
    expect(() => textCatalogFiles.read({ ...good, data: { A: 'x' } })).toThrow(InvalidTextError);
  });
});

describe('[4.2] merge', () => {
  it('[4.2.1] adds only what the server lacks; an existing text stays', () => {
    const incoming: TextCatalog = {
      name: errors.name,
      type: 'errors',
      values: {
        OrderLockedError: { en: 'Changed', tr: 'Sipariş {{orderId}} kilitli' },
        OrderGoneError: { en: 'Order {{orderId}} is gone' },
      },
    };
    const merged = textCatalogFiles.merge(errors, incoming);
    expect(merged.catalog.values).toEqual({
      OrderLockedError: { en: 'Order {{orderId}} is locked', tr: 'Sipariş {{orderId}} kilitli' },
      OrderGoneError: { en: 'Order {{orderId}} is gone' },
    });
    expect(merged.added).toEqual(['OrderLockedError.tr', 'OrderGoneError.en']);
    expect(errors.values['OrderLockedError']).toEqual({ en: 'Order {{orderId}} is locked' });
  });

  it('[4.2.2] a catalog the server lacks is taken whole; a second merge adds nothing', () => {
    const first = textCatalogFiles.merge(undefined, errors);
    expect(first).toEqual({ catalog: errors, added: ['OrderLockedError.en'] });
    expect(textCatalogFiles.merge(first.catalog, errors).added).toEqual([]);
  });
});
