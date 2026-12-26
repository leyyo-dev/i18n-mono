import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch, testTool } from '@leyyo/core/testing';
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

describe('checks', () => {
  test('[i18n-t38] a catalog of the model passes as it is', () => {
    testMatch.same(textCheck.catalog(task), task);
    testMatch.same(textCheck.bundle({ name: 'company.project.web', catalogs: ['a.b', 'a.b'] }), {
      name: 'company.project.web',
      catalogs: ['a.b'],
    });
  });

  test('[i18n-t39] a broken catalog names the path and the reason', () => {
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
      const error = testTool.errorOf(() => textCheck.catalog(value));
      assert.ok(error instanceof InvalidTextError, path);
      assert.equal(error.params['path'], path, path);
    }
  });

  test('[i18n-t40] a resource has no type, no $ref and no variations', () => {
    const resource = {
      entity: 'company.project.Product',
      key: '42|01',
      values: { name: { tr: 'Bmw' } },
    };
    testMatch.same(textCheck.resource(resource), resource);
    assert.throws(() => textCheck.resource({ ...resource, type: 'enum' }), InvalidTextError);
    assert.throws(
      () => textCheck.resource({ ...resource, values: { name: { $ref: 'a.b', key: 'c' } } }),
      InvalidTextError,
    );
    assert.throws(() => textCheck.resource({ ...resource, variations: [] }), InvalidTextError);
  });

  test('[i18n-t41] the variations of a read leave out the reserved keys and keep every value', () => {
    testMatch.same(
      textCheck.variations({
        language: 'tr',
        names: ['a'],
        limit: '5',
        tenant: ['acme', 'other'],
        device: 'mobile',
        empty: '',
      }),
      { tenant: ['acme', 'other'], device: ['mobile'] },
    );
  });

  test('[i18n-t42] a text may hold locales: regions, scripts and custom ones of @leyyo/i18n-locale', () => {
    const values = {
      code: { pt: 'Código', 'pt-BR': 'Cód.', 'zh-Hant': '代碼', 'pt-BR-x-legal': 'Código legal' },
    };
    testMatch.same(textCheck.catalog({ ...task, values }).values, values);
    assert.throws(
      () => textCheck.catalog({ ...task, values: { code: { 'pt-BR-': 'x' } } }),
      InvalidTextError,
    );
  });

  test('[i18n-t43] a change is checked: names, languages and keys, never a key of the prototype', () => {
    const polluted = JSON.parse('{"k":{"__proto__":"x"}}') as unknown;
    const catalogs = { 'company.p.Task#properties': { code: { tr: 'Kod' } }, 'company.x': {} };
    testMatch.same(textCheck.catalogsChange({ catalogs }), { catalogs });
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
      assert.throws(() => textCheck.catalogsChange(bad), InvalidTextError);
    }
    const values = { '3|01': { name: { tr: 'A' } }, '4|01': {} };
    testMatch.same(textCheck.resourcesChange({ entity: 'company.p.Product', values }), {
      entity: 'company.p.Product',
      values,
    });
    assert.throws(
      () => textCheck.resourcesChange({ entity: 'company.p.Product' }),
      InvalidTextError,
    );
    assert.throws(
      () => textCheck.resourcesChange({ entity: 'company.p.Product', values: { k: polluted } }),
      InvalidTextError,
    );
    assert.throws(() => textCheck.resourcesChange({ values }), InvalidTextError);
    testMatch.same(textCheck.bundleChange({ bundle: 'company.p.web', catalogs: ['company.p.A'] }), {
      bundle: 'company.p.web',
      catalogs: ['company.p.A'],
    });
    assert.throws(() => textCheck.bundleChange({ bundle: 'company.p.web' }), InvalidTextError);
    assert.throws(
      () => textCheck.catalog({ ...task, values: { constructor: { tr: 'x' } } }),
      InvalidTextError,
    );
    assert.ok(!('k' in Object.prototype));
  });
});

describe('texts and topics', () => {
  test('[i18n-t44] plain texts take the language, its base, then the fallback', () => {
    const doc = { a: { tr: 'A-tr', en: 'A-en' }, b: { en: 'B-en' }, c: { de: 'C-de' } };
    testMatch.same(textResolver.plain(doc, 'tr-TR', 'en'), { a: 'A-tr', b: 'B-en' });
    testMatch.same(textResolver.plain(doc, 'tr'), { a: 'A-tr' });
  });

  test('[i18n-t45] a text of a language is only its own, never a member of the prototype', () => {
    const doc = { a: { en: 'A-en' } };
    testMatch.same(textResolver.plain(doc, 'toString'), {});
    testMatch.same(textResolver.plain(doc, 'constructor', 'hasOwnProperty'), {});
  });

  test('[i18n-t46] an alias is only an own one; a name of the prototype gets the default', () => {
    const map = { publishable: ['tr', 'en'], default: 'en', aliases: { az: 'tr' } } as const;
    assert.equal(textLanguages.resolve('az', map), 'tr');
    assert.equal(textLanguages.resolve('constructor', map), 'en');
    assert.equal(textLanguages.resolve('__proto__', map), 'en');
    assert.equal(textLanguages.resolve('toString', map), 'en');
  });

  test('[i18n-t47] topics are lowercase kebab-case segments of the name', () => {
    assert.equal(
      textTopics.catalog('company.project.Task#properties'),
      'company.project.task.properties.i18n-catalog-changed',
    );
    assert.equal(
      textTopics.catalog('company.project.TaskStatus'),
      'company.project.task-status.i18n-catalog-changed',
    );
    assert.equal(
      textTopics.resource('urn:company:Product'),
      'urn.company.product.i18n-resources-changed',
    );
    assert.equal(
      textTopics.bundle('company.project.web-ui'),
      'company.project.web-ui.i18n-bundle-changed',
    );
    assert.equal(textTopics.putResource, 'leyyo.i18n.put-resource');
  });
});
