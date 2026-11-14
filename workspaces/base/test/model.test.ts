import { describe, expect, it } from 'vitest';
import {
  InvalidTextError,
  textCheck,
  textLanguages,
  textResolver,
  textTopics,
  type TextCatalog,
} from '@leyyo/i18n';

// A catalog as the text server produced it: names and texts only.
const task: TextCatalog = {
  name: 'company.project.Task#properties',
  type: 'properties',
  values: {
    id: { tr: 'Kimlik', en: 'Id' },
    code: { tr: 'Görev no', en: 'Task no' },
  },
};

describe('[2.1] checks', () => {
  it('[2.1.1] a catalog of the model passes as it is', () => {
    expect(textCheck.catalog(task)).toEqual(task);
    expect(textCheck.bundle({ name: 'company.project.web', catalogs: ['a.b', 'a.b'] })).toEqual({
      name: 'company.project.web',
      catalogs: ['a.b'],
    });
  });

  it('[2.1.2] a broken catalog names the path and the reason', () => {
    const cases: [unknown, string][] = [
      [{ ...task, name: 'Task' }, 'name'],
      [{ ...task, type: 'page' }, 'type'],
      [{ ...task, values: { code: { tr: 5 } } }, 'values.code.tr'],
      [{ ...task, values: { code: {} } }, 'values.code'],
      [{ ...task, inherits: ['company.global-ids'] }, 'inherits'],
      [{ ...task, values: { id: { $ref: 'company.global-ids', key: 'uuid' } } }, 'values.id'],
      [{ ...task, variations: [] }, 'variations'],
    ];
    for (const [value, path] of cases) {
      let error: unknown;
      try {
        textCheck.catalog(value);
      } catch (e) {
        error = e;
      }
      expect(error, path).toBeInstanceOf(InvalidTextError);
      expect((error as InvalidTextError).params['path'], path).toBe(path);
    }
  });

  it('[2.1.3] a resource has no type, no $ref and no variations', () => {
    const resource = {
      entity: 'company.project.Product',
      key: '42|01',
      values: { name: { tr: 'Bmw' } },
    };
    expect(textCheck.resource(resource)).toEqual(resource);
    expect(() => textCheck.resource({ ...resource, type: 'enum' })).toThrow(InvalidTextError);
    expect(() =>
      textCheck.resource({ ...resource, values: { name: { $ref: 'a.b', key: 'c' } } }),
    ).toThrow(InvalidTextError);
    expect(() => textCheck.resource({ ...resource, variations: [] })).toThrow(InvalidTextError);
  });

  it('[2.1.4] the variations of a read leave out the reserved keys and keep every value', () => {
    expect(
      textCheck.variations({
        language: 'tr',
        names: ['a'],
        limit: '5',
        tenant: ['acme', 'other'],
        device: 'mobile',
        empty: '',
      }),
    ).toEqual({ tenant: ['acme', 'other'], device: ['mobile'] });
  });

  it('[2.1.5] a text may hold locales: regions, scripts and custom ones of @leyyo/i18n-locale', () => {
    const values = {
      code: { pt: 'Código', 'pt-BR': 'Cód.', 'zh-Hant': '代碼', 'pt-BR-x-legal': 'Código legal' },
    };
    expect(textCheck.catalog({ ...task, values }).values).toEqual(values);
    expect(() => textCheck.catalog({ ...task, values: { code: { 'pt-BR-': 'x' } } })).toThrow(
      InvalidTextError,
    );
  });

  it('[2.1.6] a change is checked: names, languages and keys, never a key of the prototype', () => {
    const polluted = JSON.parse('{"k":{"__proto__":"x"}}') as unknown;
    const catalogs = { 'company.p.Task#properties': { code: { tr: 'Kod' } }, 'company.x': {} };
    expect(textCheck.catalogsChange({ catalogs })).toEqual({ catalogs });
    for (const bad of [
      null,
      {},
      { catalogs: null },
      { catalogs: { 'company.p.X': null } },
      { catalogs: { 'company.p.X': polluted } },
      { catalogs: { 'company.p.X': JSON.parse('{"__proto__":{"tr":"x"}}') as unknown } },
      { catalogs: { 'company.p.X': { constructor: { tr: 'x' } } } },
      { catalogs: { 'company.p.X': { k: { tr: 7 } } } },
      { catalogs: { __proto__x: {} } },
    ]) {
      expect(() => textCheck.catalogsChange(bad)).toThrow(InvalidTextError);
    }
    const values = { '3|01': { name: { tr: 'A' } }, '4|01': {} };
    expect(textCheck.resourcesChange({ entity: 'company.p.Product', values })).toEqual({
      entity: 'company.p.Product',
      values,
    });
    expect(() => textCheck.resourcesChange({ entity: 'company.p.Product' })).toThrow(
      InvalidTextError,
    );
    expect(() =>
      textCheck.resourcesChange({ entity: 'company.p.Product', values: { k: polluted } }),
    ).toThrow(InvalidTextError);
    expect(() => textCheck.resourcesChange({ values })).toThrow(InvalidTextError);
    expect(textCheck.bundleChange({ bundle: 'company.p.web', catalogs: ['company.p.A'] })).toEqual({
      bundle: 'company.p.web',
      catalogs: ['company.p.A'],
    });
    expect(() => textCheck.bundleChange({ bundle: 'company.p.web' })).toThrow(InvalidTextError);
    expect(() => textCheck.catalog({ ...task, values: { constructor: { tr: 'x' } } })).toThrow(
      InvalidTextError,
    );
    expect(Object.prototype).not.toHaveProperty('k');
  });
});

describe('[2.3] texts and topics', () => {
  it('[2.3.1] plain texts take the language, its base, then the fallback', () => {
    const doc = { a: { tr: 'A-tr', en: 'A-en' }, b: { en: 'B-en' }, c: { de: 'C-de' } };
    expect(textResolver.plain(doc, 'tr-TR', 'en')).toEqual({ a: 'A-tr', b: 'B-en' });
    expect(textResolver.plain(doc, 'tr')).toEqual({ a: 'A-tr' });
  });

  it('[2.3.3] a text of a language is only its own, never a member of the prototype', () => {
    const doc = { a: { en: 'A-en' } };
    expect(textResolver.plain(doc, 'toString')).toEqual({});
    expect(textResolver.plain(doc, 'constructor', 'hasOwnProperty')).toEqual({});
  });

  it('[2.3.4] an alias is only an own one; a name of the prototype gets the default', () => {
    const map = { publishable: ['tr', 'en'], default: 'en', aliases: { az: 'tr' } } as const;
    expect(textLanguages.resolve('az', map)).toBe('tr');
    expect(textLanguages.resolve('constructor', map)).toBe('en');
    expect(textLanguages.resolve('__proto__', map)).toBe('en');
    expect(textLanguages.resolve('toString', map)).toBe('en');
  });

  it('[2.3.2] topics are lowercase kebab-case segments of the name', () => {
    expect(textTopics.catalog('company.project.Task#properties')).toBe(
      'company.project.task.properties.i18n-catalog-changed',
    );
    expect(textTopics.catalog('company.project.TaskStatus')).toBe(
      'company.project.task-status.i18n-catalog-changed',
    );
    expect(textTopics.resource('urn:company:Product')).toBe(
      'urn.company.product.i18n-resources-changed',
    );
    expect(textTopics.bundle('company.project.web-ui')).toBe(
      'company.project.web-ui.i18n-bundle-changed',
    );
    expect(textTopics.putResource).toBe('i18n.put-resource');
  });
});
