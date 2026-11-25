import pkg from '../package.json' with { type: 'json' };
import { TextFileVersionError } from './errors/text-file-version.error.ts';
import { textCheck } from './text-check.ts';
import type { TextCatalogType } from './text-catalog-type.ts';
import type { TextCatalog, TextValue } from './types.ts';

/**
 * A catalog as a file, the one shape of every export and import (the user, 2026-11-12):
 * `{ version, name, type, data }`. `data` is the catalog's values, a text per language; an empty
 * text is one not written yet, left for a translator.
 *
 * ```json
 * { "version": "2.0", "name": "company.project#errors", "type": "errors",
 *   "data": { "OrderLockedError": { "en": "Order {{orderId}} is locked", "tr": "" } } }
 * ```
 */
export interface TextCatalogFile {
  /** The major and minor version of `@leyyo/i18n` that wrote it (`2.0` for 2.0.x). */
  readonly version: string;
  /** The catalog's name, unique: an FQN with its part (`company.project.Task#properties`). */
  readonly name: string;
  readonly type: TextCatalogType;
  readonly data: Readonly<Record<string, TextValue>>;
}

/** What `merge` gives: the catalog to keep and the texts it added (`key.language`). */
export interface TextCatalogMerge {
  readonly catalog: TextCatalog;
  readonly added: readonly string[];
}

/**
 * Writes and reads catalog files (`TextCatalogFile`) and merges an imported catalog into the
 * text server's: only the texts it lacks are added, an existing one is never overwritten.
 */
export interface TextCatalogFiles {
  /** The version files are written with and must have: the major and minor of `@leyyo/i18n`. */
  readonly version: string;
  /** The file of a catalog. */
  of(catalog: TextCatalog): TextCatalogFile;
  /**
   * The catalog of a file: its version checked, its texts checked like every catalog
   * (`textCheck.catalog`), empty texts and keys without a text left out.
   * @throws {TextFileVersionError} when it was written by another major or minor.
   * @throws {InvalidTextError} when it breaks the model.
   */
  read(value: unknown): TextCatalog;
  /**
   * `current` with the texts of `incoming` it lacks: a key it does not have, or a language of a
   * key without a text. A text it has is kept as it is; `current` is not changed.
   */
  merge(current: TextCatalog | undefined, incoming: TextCatalog): TextCatalogMerge;
}

class TextCatalogFilesImpl implements TextCatalogFiles {
  readonly version: string = pkg.version.split('.').slice(0, 2).join('.');

  of(catalog: TextCatalog): TextCatalogFile {
    return { version: this.version, name: catalog.name, type: catalog.type, data: catalog.values };
  }

  read(value: unknown): TextCatalog {
    const body =
      typeof value === 'object' && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    const name = typeof body['name'] === 'string' ? body['name'] : '?';
    if (body['version'] !== this.version) {
      throw new TextFileVersionError({
        name,
        version: typeof body['version'] === 'string' ? body['version'] : String(body['version']),
        expected: this.version,
      });
    }
    const data = body['data'];
    const values: Record<string, Record<string, unknown>> = {};
    if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
      for (const [key, text] of Object.entries(data as Record<string, unknown>)) {
        if (typeof text !== 'object' || text === null || Array.isArray(text)) {
          values[key] = text as Record<string, unknown>;
          continue;
        }
        const written = Object.entries(text as Record<string, unknown>).filter(([, t]) => t !== '');
        if (written.length > 0) {
          values[key] = Object.fromEntries(written);
        }
      }
    }
    return textCheck.catalog({
      name: body['name'],
      type: body['type'],
      values: typeof data === 'object' && data !== null && !Array.isArray(data) ? values : data,
    });
  }

  merge(current: TextCatalog | undefined, incoming: TextCatalog): TextCatalogMerge {
    const values: Record<string, Record<string, string>> = {};
    for (const [key, text] of Object.entries(current?.values ?? {})) {
      values[key] = { ...text };
    }
    const added: string[] = [];
    for (const [key, text] of Object.entries(incoming.values)) {
      const kept = (values[key] ??= {});
      for (const [language, value] of Object.entries(text)) {
        if (value !== '' && (kept[language] ?? '') === '') {
          kept[language] = value;
          added.push(`${key}.${language}`);
        }
      }
      if (Object.keys(kept).length === 0) {
        Reflect.deleteProperty(values, key);
      }
    }
    return {
      catalog: { name: incoming.name, type: current?.type ?? incoming.type, values },
      added,
    };
  }
}

/** Catalog files: `textCatalogFiles.of(catalog)`, `.read(json)`, `.merge(current, incoming)`. */
export const textCatalogFiles: TextCatalogFiles = new TextCatalogFilesImpl();
