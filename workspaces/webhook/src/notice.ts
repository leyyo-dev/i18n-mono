import { InvalidI18nError, i18nCheck } from '@leyyo/i18n';

/** The event types of the text changes, by what changed. */
export const I18N_CHANGE_TYPES = {
  catalogs: 'i18n.catalogs-changed',
  resources: 'i18n.resources-changed',
  bundle: 'i18n.bundle-changed',
} as const;

/**
 * What changed, by name only: catalogs, resources of an entity, or a bundle. The texts themselves
 * never travel: the service reads them again from the server, so a late or repeated notice cannot
 * bring back older texts.
 */
export type I18nChangeNotice =
  | { readonly kind: 'catalogs'; readonly catalogs: readonly string[] }
  | { readonly kind: 'resources'; readonly entity: string; readonly keys: readonly string[] }
  | { readonly kind: 'bundle'; readonly bundle: string };

/** Reads the `data` of a notice by its type; not exported from the package. */
export interface I18nNoticeReader {
  /**
   * The notice of a type and its data; `undefined` for a type it does not know (a newer server).
   * @throws {InvalidI18nError} When the data breaks the model (422).
   */
  read(type: string, data: unknown): I18nChangeNotice | undefined;
}

class I18nNoticeReaderImpl implements I18nNoticeReader {
  read(type: string, data: unknown): I18nChangeNotice | undefined {
    const body = this._object(data);
    switch (type) {
      case I18N_CHANGE_TYPES.catalogs: {
        const names = this._names(body['catalogs'], 'catalogs');
        // The names are checked as the catalogs of a change, without texts.
        i18nCheck.catalogsChange({ catalogs: Object.fromEntries(names.map((n) => [n, {}])) });
        return { kind: 'catalogs', catalogs: names };
      }
      case I18N_CHANGE_TYPES.resources: {
        const keys = this._names(body['keys'], 'keys');
        const { entity } = i18nCheck.resourcesChange({
          entity: body['entity'],
          values: Object.fromEntries(keys.map((k) => [k, {}])),
        });
        return { kind: 'resources', entity, keys };
      }
      case I18N_CHANGE_TYPES.bundle: {
        const { name } = i18nCheck.bundle({ name: body['bundle'], catalogs: [] });
        return { kind: 'bundle', bundle: name };
      }
      default:
        return undefined;
    }
  }

  /** The data as an object; a 422 for anything else. */
  private _object(data: unknown): Readonly<Record<string, unknown>> {
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      throw new InvalidI18nError({ kind: 'notice', name: '?', path: 'data', reason: 'an object' });
    }
    return data as Readonly<Record<string, unknown>>;
  }

  /** A list of names, each once; a 422 for anything else. */
  private _names(value: unknown, path: string): string[] {
    if (!Array.isArray(value) || !value.every((v) => typeof v === 'string' && v !== '')) {
      throw new InvalidI18nError({ kind: 'notice', name: '?', path, reason: 'a list of names' });
    }
    return [...new Set(value as string[])];
  }
}

/** Reads the data of the text notices. */
export const i18nNoticeReader: I18nNoticeReader = new I18nNoticeReaderImpl();
