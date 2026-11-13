import { InvalidTextError } from './errors.ts';
import { TextCatalogTypeItems, type TextCatalogType } from './text-catalog-type.ts';
import type { TextBundle, TextCatalog, TextVariations, TextResource, TextValue } from './types.ts';

/** Keys a read never takes as criteria: the language and the paging of a list. */
const RESERVED_QUERY: ReadonlySet<string> = new Set([
  'language',
  'lang',
  'names',
  'limit',
  'offset',
]);
/** A catalog name: an FQN, a part after `#` (`company.project.Task#properties`). */
const CATALOG_NAME = /^[A-Za-z_][\w-]*(\.[A-Za-z_][\w-]*)+(#[a-z][a-z0-9-]*)?$/;
/** A language or a locale: `tr`, `en`, `tr-TR`, `zh-Hant`, `en-x-foo-bar` (`@leyyo/i18n-locale`). */
const LANGUAGE = /^[a-z]{2,3}(-[A-Za-z0-9]{1,8})*$/;

/** What a check is about, for its errors. */
interface Subject {
  readonly kind: 'catalog' | 'bundle' | 'resource';
  readonly name: string;
}

/**
 * Checks catalogs and resources as the text server produced them (a store of them, such as a
 * reference server, does it before it keeps them), and reads the variations of a query.
 */
export interface TextCheck {
  /**
   * The catalog, checked.
   * @throws {InvalidTextError} when it breaks the model.
   */
  catalog(value: unknown): TextCatalog;
  /**
   * The bundle, checked: a name without `#` and the catalog names it holds.
   * @throws {InvalidTextError} when it breaks the model.
   */
  bundle(value: unknown): TextBundle;
  /**
   * The resource, checked.
   * @throws {InvalidTextError} when it breaks the model.
   */
  resource(value: unknown): TextResource;
  /**
   * The variations of a read from its query: every key but the reserved ones (`language`, `lang`,
   * `names`, `limit`, `offset`), with all its values (`?device=mobile&device=tablet`).
   */
  variations(query: Readonly<Record<string, unknown>>): TextVariations;
}

class TextCheckImpl implements TextCheck {
  catalog(value: unknown): TextCatalog {
    const body = this._object(value, { kind: 'catalog', name: '?' }, '$');
    const name = typeof body['name'] === 'string' ? body['name'] : '?';
    const subject: Subject = { kind: 'catalog', name };
    if (!CATALOG_NAME.test(name)) {
      this._fail(subject, 'name', 'an FQN, with a part after # when it has one');
    }
    const type = body['type'];
    if (!(TextCatalogTypeItems as readonly unknown[]).includes(type)) {
      this._fail(subject, 'type', `one of ${TextCatalogTypeItems.join(', ')}`);
    }
    this._produced(body, subject);
    return { name, type: type as TextCatalogType, values: this._values(body, subject) };
  }

  bundle(value: unknown): TextBundle {
    const body = this._object(value, { kind: 'bundle', name: '?' }, '$');
    const name = typeof body['name'] === 'string' ? body['name'] : '?';
    const subject: Subject = { kind: 'bundle', name };
    if (!CATALOG_NAME.test(name) || name.includes('#')) {
      this._fail(subject, 'name', 'an FQN without #');
    }
    const catalogs = body['catalogs'];
    if (!Array.isArray(catalogs)) {
      this._fail(subject, 'catalogs', 'a list of catalog names');
    }
    catalogs.forEach((c: unknown, index) => {
      if (typeof c !== 'string' || !CATALOG_NAME.test(c)) {
        this._fail(subject, `catalogs[${String(index)}]`, 'a catalog name');
      }
    });
    return { name, catalogs: [...new Set(catalogs as string[])] };
  }

  resource(value: unknown): TextResource {
    const body = this._object(value, { kind: 'resource', name: '?' }, '$');
    const entity = typeof body['entity'] === 'string' ? body['entity'] : '';
    const key = typeof body['key'] === 'string' ? body['key'] : '';
    const subject: Subject = { kind: 'resource', name: `${entity}:${key}` };
    if (entity === '') {
      this._fail(subject, 'entity', "the entity's FQN or URN");
    }
    if (key === '') {
      this._fail(subject, 'key', "the record's key, not empty");
    }
    for (const field of ['type', 'name']) {
      if (field in body) {
        this._fail(subject, field, 'a resource has no type and no name');
      }
    }
    this._produced(body, subject);
    return { entity, key, values: this._values(body, subject) };
  }

  variations(query: Readonly<Record<string, unknown>>): TextVariations {
    const out: Record<string, string[]> = {};
    for (const [key, raw] of Object.entries(query)) {
      if (RESERVED_QUERY.has(key)) {
        continue;
      }
      const values = (Array.isArray(raw) ? (raw as unknown[]) : [raw]).filter(
        (v): v is string => typeof v === 'string' && v !== '',
      );
      if (values.length > 0) {
        out[key] = [...new Set(values)];
      }
    }
    return out;
  }

  /** Refuses what only the text server works with: texts are given as it produced them. */
  private _produced(body: Record<string, unknown>, subject: Subject): void {
    for (const field of ['inherits', 'variations']) {
      if (field in body) {
        this._fail(subject, field, 'texts come as the text server produced them, without ' + field);
      }
    }
  }

  /** The values: each a text in its languages. */
  private _values(body: Record<string, unknown>, subject: Subject): Record<string, TextValue> {
    const values = this._object(body['values'], subject, 'values');
    const checked: Record<string, TextValue> = {};
    for (const [key, text] of Object.entries(values)) {
      const path = `values.${key}`;
      const entry = this._object(text, subject, path);
      if ('$ref' in entry) {
        this._fail(subject, path, 'texts come as the text server produced them, without $ref');
      }
      checked[key] = this._value(entry, subject, path);
    }
    return checked;
  }

  /** A text in its languages: language codes to strings, at least one. */
  private _value(entry: Record<string, unknown>, subject: Subject, path: string): TextValue {
    const entries = Object.entries(entry);
    if (entries.length === 0) {
      this._fail(subject, path, 'a text in at least one language');
    }
    for (const [language, text] of entries) {
      if (!LANGUAGE.test(language)) {
        this._fail(subject, `${path}.${language}`, 'a language code such as tr or tr-TR');
      }
      if (typeof text !== 'string') {
        this._fail(subject, `${path}.${language}`, 'a string');
      }
    }
    return entry as TextValue;
  }

  private _object(value: unknown, subject: Subject, path: string): Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      this._fail(subject, path, 'an object');
    }
    return value as Record<string, unknown>;
  }

  private _fail(subject: Subject, path: string, reason: string): never {
    throw new InvalidTextError({ kind: subject.kind, name: subject.name, path, reason });
  }
}

/** Checks catalogs, resources and the criteria of a read: `textCheck.catalog(body)`. */
export const textCheck: TextCheck = new TextCheckImpl();
