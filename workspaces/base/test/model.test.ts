import { describe, expect, it } from 'vitest';
import {
  InvalidTextError,
  textCheck,
  TextCycleError,
  TextNotFoundError,
  textResolver,
  textTopics,
  type TextCatalog,
  type TextCatalogLoader,
  type TextResource,
} from '@leyyo/i18n';

/** One value per dimension, as the variations of a read. */
const variationsOf = (criteria: Record<string, string>): Record<string, string[]> =>
  Object.fromEntries(Object.entries(criteria).map(([k, v]) => [k, [v]]));

/** A catalog resolved, then its plain texts in a language. */
const resolveCatalog = async (
  name: string,
  language: string,
  criteria: Record<string, string>,
  loader: TextCatalogLoader,
): Promise<Record<string, string>> =>
  textResolver.plain(await textResolver.catalog(name, variationsOf(criteria), loader), language);

/** A resource resolved, then its plain texts in a language. */
const resolveResource = (
  resource: TextResource,
  language: string,
  criteria: Record<string, string>,
): Record<string, string> =>
  textResolver.plain(textResolver.resource(resource, variationsOf(criteria)), language);

/** A loader over a list of catalogs. */
const loaderOf =
  (...catalogs: TextCatalog[]) =>
  (name: string): Promise<TextCatalog | undefined> =>
    Promise.resolve(catalogs.find((c) => c.name === name));

const systemProperties: TextCatalog = {
  name: 'company.global-system-properties',
  type: 'properties',
  values: {
    createdAt: { tr: 'Oluşturulma', en: 'Created at' },
    code: { tr: 'Kod', en: 'Code' },
  },
};
const ids: TextCatalog = {
  name: 'company.global-ids',
  type: 'properties',
  values: { uuid: { tr: 'Kimlik', en: 'Id' } },
};
const task: TextCatalog = {
  name: 'company.project.Task#properties',
  type: 'properties',
  inherits: ['company.global-system-properties'],
  values: {
    id: { $ref: 'company.global-ids', key: 'uuid' },
    code: { tr: 'Görev no', en: 'Task no' },
  },
  variations: [
    {
      criteria: { country: ['TR', 'AZ'], device: ['mobile'] },
      values: { id: { az: 'Numero' }, code: { tr: 'Numara' } },
    },
    { criteria: { tenant: ['acme'] }, values: { code: { tr: 'İş no' } } },
  ],
};
const load = loaderOf(systemProperties, ids, task);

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
      [{ ...task, values: { id: { $ref: 'company.global-ids' } } }, 'values.id.key'],
      [{ ...task, values: { code: { tr: 5 } } }, 'values.code.tr'],
      [{ ...task, values: { code: {} } }, 'values.code'],
      [
        { ...task, variations: [{ criteria: { lang: ['tr'] }, values: {} }] },
        'variations[0].criteria.lang',
      ],
      [
        { ...task, variations: [{ criteria: { country: [] }, values: {} }] },
        'variations[0].criteria.country',
      ],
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

  it('[2.1.3] a resource has no type, no inherits and no $ref', () => {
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
});

describe('[2.2] resolution', () => {
  it('[2.2.1] inherits, own values and $ref, in a language', async () => {
    expect(await resolveCatalog(task.name, 'tr', {}, load)).toEqual({
      createdAt: 'Oluşturulma',
      code: 'Görev no',
      id: 'Kimlik',
    });
  });

  it('[2.2.2] a variation applies when every dimension it names matches; later ones win', async () => {
    const mobileTr = await resolveCatalog(
      task.name,
      'tr',
      { country: 'TR', device: 'mobile' },
      load,
    );
    expect(mobileTr['code']).toBe('Numara');
    const desktopTr = await resolveCatalog(
      task.name,
      'tr',
      { country: 'TR', device: 'desktop' },
      load,
    );
    expect(desktopTr['code']).toBe('Görev no');
    const onlyCountry = await resolveCatalog(task.name, 'tr', { country: 'TR' }, load);
    expect(onlyCountry['code']).toBe('Görev no');
    const both = await resolveCatalog(
      task.name,
      'tr',
      { country: 'AZ', device: 'mobile', tenant: 'acme' },
      load,
    );
    expect(both['code']).toBe('İş no');
    const azMobile = await resolveCatalog(
      task.name,
      'az',
      { country: 'AZ', device: 'mobile' },
      load,
    );
    expect(azMobile['id']).toBe('Numero');
    expect(azMobile['code']).toBeUndefined();
  });

  it('[2.2.3] a language falls back to its base language', async () => {
    expect((await resolveCatalog(task.name, 'en-GB', {}, load))['code']).toBe('Task no');
  });

  it('[2.2.4] a missing catalog, a missing key of a $ref and a circle are refused', async () => {
    await expect(resolveCatalog('company.none', 'tr', {}, load)).rejects.toBeInstanceOf(
      TextNotFoundError,
    );
    const broken = { ...task, values: { id: { $ref: 'company.global-ids', key: 'none' } } };
    await expect(
      resolveCatalog(task.name, 'tr', {}, loaderOf(systemProperties, ids, broken)),
    ).rejects.toBeInstanceOf(TextNotFoundError);
    const a: TextCatalog = {
      name: 'company.a',
      type: 'catalog',
      inherits: ['company.b'],
      values: {},
    };
    const b: TextCatalog = {
      name: 'company.b',
      type: 'catalog',
      inherits: ['company.a'],
      values: {},
    };
    const error: unknown = await textResolver
      .catalog('company.a', {}, loaderOf(a, b))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TextCycleError);
    expect((error as TextCycleError).params['chain']).toBe('company.a → company.b → company.a');
  });

  it('[2.2.5] a resource takes its variations too', () => {
    const resource = {
      entity: 'company.project.Product',
      key: '3425678|03',
      values: { name: { tr: 'Bmw 316 XU', en: 'Bmw 316 XU' } },
      variations: [{ criteria: { device: ['mobile'] }, values: { name: { tr: 'Bmw 316' } } }],
    };
    expect(resolveResource(resource, 'tr', { device: 'mobile' })).toEqual({
      name: 'Bmw 316',
    });
    expect(resolveResource(resource, 'en', { device: 'mobile' })).toEqual({
      name: 'Bmw 316 XU',
    });
  });
});

describe('[2.3] reads of several values', () => {
  it('[2.3.1] a catalog resolves in every language; a variation matches any given value', async () => {
    const doc = await textResolver.catalog(task.name, { device: ['tablet', 'mobile'] }, load);
    expect(doc['createdAt']).toEqual({ tr: 'Oluşturulma', en: 'Created at' });
    expect(textResolver.plain(doc, 'tr-TR')).toEqual(
      await resolveCatalog(task.name, 'tr', { device: 'mobile' }, load),
    );
  });

  it('[2.3.2] topics are lowercase kebab-case segments of the name', () => {
    expect(textTopics.catalog('company.project.Task#properties')).toBe(
      'i18n.company.project.task.properties.catalogs-changed',
    );
    expect(textTopics.catalog('company.project.TaskStatus')).toBe(
      'i18n.company.project.task-status.catalogs-changed',
    );
    expect(textTopics.resource('urn:company:Product')).toBe(
      'i18n.urn.company.product.resources-changed',
    );
    expect(textTopics.bundle('company.project.web-ui')).toBe(
      'i18n.company.project.web-ui.bundles-changed',
    );
    expect(textTopics.putResource).toBe('i18n.put-resource');
  });
});
