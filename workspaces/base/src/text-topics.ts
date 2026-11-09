/** The command topic a service in the `app` mode sends its resources to. */
const PUT_RESOURCE = 'i18n.put-resource';

/**
 * The broker topics of the texts: one per catalog, per entity and per bundle, so a service hears
 * only what it listens to. A name becomes segments: `#` a dot, PascalCase kebab-case
 * (`company.project.Task#properties` → `i18n.company.project.task.properties.catalogs-changed`).
 * Two names may meet on one topic; the message key carries the full name.
 */
export interface TextTopics {
  /** The command topic of resources sent by a service: `i18n.put-resource`. */
  readonly putResource: string;
  /** `i18n.{catalog}.catalogs-changed`. */
  catalog(name: string): string;
  /** `i18n.{entity}.resources-changed`. */
  resource(entity: string): string;
  /** `i18n.{bundle}.bundles-changed`. */
  bundle(name: string): string;
}

class TextTopicsImpl implements TextTopics {
  readonly putResource = PUT_RESOURCE;

  catalog(name: string): string {
    return `i18n.${this._segments(name)}.catalogs-changed`;
  }

  resource(entity: string): string {
    return `i18n.${this._segments(entity)}.resources-changed`;
  }

  bundle(name: string): string {
    return `i18n.${this._segments(name)}.bundles-changed`;
  }

  /** The name as topic segments: lowercase kebab-case, split at `.`, `#` and `:`. */
  private _segments(name: string): string {
    return name
      .split(/[.#:]+/)
      .map((part) =>
        part
          .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
          .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, ''),
      )
      .filter((part) => part !== '')
      .join('.');
  }
}

/** The broker topics of the texts: `textTopics.catalog('company.project.TaskStatus')`. */
export const textTopics: TextTopics = new TextTopicsImpl();
