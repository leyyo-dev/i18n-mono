import { InvalidTextError } from './errors.ts';
import { TextCatalogTypeItems, type TextCatalogType } from './text-catalog-type.ts';
import type {
  TextBundle,
  TextCatalog,
  TextVariations,
  TextRef,
  TextResource,
  TextValue,
  TextVariation,
} from './types.ts';

/** Keys a read never takes as criteria: the language and the paging of a list. */
const RESERVED_QUERY: ReadonlySet<string> = new Set([
  'language',
  'lang',
  'names',
  'limit',
  'offset',
]);
/** Keys a variation never has as criteria: the language is its own parameter. */
const RESERVED_CRITERIA: ReadonlySet<string> = new Set(['language', 'lang']);
/** A catalog name: an FQN, a part after `#` (`company.project.Task#properties`). */
const CATALOG_NAME = /^[A-Za-z_][\w-]*(\.[A-Za-z_][\w-]*)+(#[a-z][a-z0-9-]*)?$/;
/** A language code: `tr`, `en`, `tr-TR`, `zh-Hant`. */
const LANGUAGE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

/** What a check is about, for its errors. */
interface Subject {
  readonly kind: 'catalog' | 'bundle' | 'resource';
  readonly name: string;
}

/**
 * Checks catalogs and resources against the model (the text server does it before it keeps
 * them), and the variations of a read.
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
    const inherits = body['inherits'];
    if (inherits !== undefined) {
      if (!Array.isArray(inherits)) {
        this._fail(subject, 'inherits', 'a list of catalog names');
      }
      inherits.forEach((i: unknown, index) => {
        if (typeof i !== 'string' || !CATALOG_NAME.test(i)) {
          this._fail(subject, `inherits[${String(index)}]`, 'a catalog name');
        }
      });
    }
    const values = this._object(body['values'], subject, 'values');
    const checked: Record<string, TextValue | TextRef> = {};
    for (const [key, text] of Object.entries(values)) {
      const path = `values.${key}`;
      const entry = this._object(text, subject, path);
      checked[key] =
        '$ref' in entry ? this._ref(entry, subject, path) : this._value(entry, subject, path);
    }
    const variations = this._variations(body['variations'], subject);
    return {
      name,
      type: type as TextCatalogType,
      ...(inherits === undefined ? {} : { inherits: inherits as string[] }),
      values: checked,
      ...(variations === undefined ? {} : { variations }),
    };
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
    for (const field of ['type', 'inherits', 'name']) {
      if (field in body) {
        this._fail(subject, field, 'a resource has no type, no inherits and no name');
      }
    }
    const values = this._object(body['values'], subject, 'values');
    const checked: Record<string, TextValue> = {};
    for (const [field, text] of Object.entries(values)) {
      const path = `values.${field}`;
      const entry = this._object(text, subject, path);
      if ('$ref' in entry) {
        this._fail(subject, path, 'a resource takes no $ref');
      }
      checked[field] = this._value(entry, subject, path);
    }
    const variations = this._variations(body['variations'], subject);
    return { entity, key, values: checked, ...(variations === undefined ? {} : { variations }) };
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

  /** The variations, checked; `undefined` when there are none. */
  private _variations(value: unknown, subject: Subject): TextVariation[] | undefined {
    if (value === undefined) {
      return undefined;
    }
    if (!Array.isArray(value)) {
      this._fail(subject, 'variations', 'a list of variations');
    }
    return value.map((v: unknown, index) => {
      const path = `variations[${String(index)}]`;
      const variation = this._object(v, subject, path);
      const criteria = this._object(variation['criteria'], subject, `${path}.criteria`);
      const checkedCriteria: Record<string, string[]> = {};
      for (const [dimension, list] of Object.entries(criteria)) {
        const at = `${path}.criteria.${dimension}`;
        if (RESERVED_CRITERIA.has(dimension)) {
          this._fail(subject, at, 'the language is never a criterion');
        }
        if (
          !Array.isArray(list) ||
          list.length === 0 ||
          !list.every((i) => typeof i === 'string')
        ) {
          this._fail(subject, at, 'a list of values, not empty');
        }
        checkedCriteria[dimension] = list;
      }
      const values = this._object(variation['values'], subject, `${path}.values`);
      const checkedValues: Record<string, Partial<Record<string, string>>> = {};
      for (const [key, text] of Object.entries(values)) {
        const at = `${path}.values.${key}`;
        const entry = this._object(text, subject, at);
        if ('$ref' in entry) {
          this._fail(subject, at, 'a variation takes no $ref');
        }
        checkedValues[key] = this._value(entry, subject, at);
      }
      return { criteria: checkedCriteria, values: checkedValues };
    });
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

  /** A `{ $ref, key }` to a key of another catalog. */
  private _ref(entry: Record<string, unknown>, subject: Subject, path: string): TextRef {
    const ref = entry['$ref'];
    const key = entry['key'];
    if (typeof ref !== 'string' || !CATALOG_NAME.test(ref)) {
      this._fail(subject, `${path}.$ref`, 'a catalog name');
    }
    if (typeof key !== 'string' || key === '') {
      this._fail(subject, `${path}.key`, 'the key of the text in that catalog');
    }
    return { $ref: ref, key };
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
