import { $leyyoAslFields, asl, DeveloperError, token, type AslField } from '@leyyo/core';
import type { I18nVariations } from '@leyyo/i18n';
import { FQN } from './leyyo/namespace.ts';

/** A dimension ready to read: the fields of its name and the path inside their value. */
interface Dimension {
  readonly name: string;
  readonly fields: readonly AslField[];
  readonly path: readonly string[];
}

/** The variations one call read, kept in its context; read again while a field was unset. */
interface CallVariations {
  readonly owner: ContextVariations;
  readonly variations: I18nVariations;
  readonly isComplete: boolean;
}

const CALL_VARIATIONS = token<CallVariations>(FQN.of('CallVariations'), {
  snapshot: 'omit',
});

/**
 * The variations of a read taken from the fields of the running call (i18n-141): the dimensions
 * name fields of the `defineAslRules` sets, `{ tenant: 'tenant', device: 'client.device' }`, a
 * field by its name, a field of a DTO in it by a dotted path. Read once per call and kept in its
 * context. Used by the text client only.
 * @internal
 */
export class ContextVariations {
  private readonly _dimensions: readonly Dimension[];

  /**
   * @throws {DeveloperError} `leyyo.i18n.client.invalid-variation-field` for a path that names no
   * field of a rule set, or a `pii`, `secret` or `isUnbounded` field.
   */
  constructor(map: Readonly<Record<string, string>>) {
    const all = $leyyoAslFields();
    this._dimensions = Object.entries(map).map(([name, path]) => {
      const [field = '', ...rest] = path.split('.');
      const fields = all.filter((f) => f.name === field);
      const problem =
        fields.length === 0
          ? `${field} is no field of a defineAslRules set`
          : fields.some((f) => f.rule.pii === true)
            ? `${field} holds personal data (pii)`
            : fields.some((f) => f.rule.secret === true)
              ? `${field} holds a secret`
              : fields.some((f) => f.rule.isUnbounded === true)
                ? `${field} has unbounded values (isUnbounded): every value would be a variation of its own`
                : undefined;
      if (problem !== undefined) {
        throw new DeveloperError(
          'leyyo.i18n.client.invalid-variation-field',
          `The variation ${name} cannot be read from ${path}: ${problem}`,
          {
            dimension: name,
            path,
            hint: 'A variation goes into the query of the read and becomes a key of the cache and of the text server, so it names a field of the call that every service knows, with few values and no personal data or secret.',
            fix: `Name a field of a defineAslRules set in variations.${name} (a DTO field by a dotted path), or give variations as a function for what no field holds.`,
          },
        );
      }
      return { name, fields, path: rest };
    });
  }

  /** The variations of the running call; none outside a call. A field that is unset gives none. */
  read(): I18nVariations {
    if (!asl.isActive) {
      return {};
    }
    const kept = asl.find(CALL_VARIATIONS);
    if (kept?.owner === this && kept.isComplete) {
      return kept.variations;
    }
    const variations: Record<string, readonly string[]> = {};
    let isComplete = true;
    for (const dimension of this._dimensions) {
      const value = this._valueOf(dimension);
      if (value === undefined) {
        isComplete = false;
      } else {
        variations[dimension.name] = [value];
      }
    }
    asl.set(CALL_VARIATIONS, { owner: this, variations, isComplete });
    return variations;
  }

  /** The value of a dimension in the running call, as text; `undefined` when unset. */
  private _valueOf(dimension: Dimension): string | undefined {
    for (const field of dimension.fields) {
      let value: unknown = asl.find(field.token);
      for (const part of dimension.path) {
        value =
          typeof value === 'object' && value !== null
            ? (value as Readonly<Record<string, unknown>>)[part]
            : undefined;
      }
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        return String(value);
      }
    }
    return undefined;
  }
}
