/** The command topic a service in the `app` mode sends its resources to. */
const PUT_RESOURCE = 'leyyo.i18n.put-resource';
/** The last segment of a catalog's topic. */
export const CATALOG_EVENT = 'i18n-catalog-changed';
/** The last segment of an entity's topic. */
export const RESOURCES_EVENT = 'i18n-resources-changed';
/** The last segment of a bundle's topic. */
export const BUNDLE_EVENT = 'i18n-bundle-changed';

/**
 * The broker topics of the texts (the leyyo `nam.3.6` rule): one per catalog, per entity and per
 * bundle, so a service hears only what it listens to; the model comes first (`{model}.{event}`).
 * A name becomes segments: `#` a dot, PascalCase kebab-case
 * (`company.project.Task#properties` → `company.project.task.properties.i18n-catalog-changed`).
 * Two names may meet on one topic; the message key carries the full name.
 */
export interface I18nTopics {
  /** The command topic of resources sent by a service: `leyyo.i18n.put-resource`. */
  readonly putResource: string;
  /** `{catalog}.i18n-catalog-changed`. */
  catalog(name: string): string;
  /** `{entity}.i18n-resources-changed`. */
  resource(entity: string): string;
  /** `{bundle}.i18n-bundle-changed`. */
  bundle(name: string): string;
}

class I18nTopicsImpl implements I18nTopics {
  readonly putResource = PUT_RESOURCE;

  catalog(name: string): string {
    return `${this._segments(name)}.${CATALOG_EVENT}`;
  }

  resource(entity: string): string {
    return `${this._segments(entity)}.${RESOURCES_EVENT}`;
  }

  bundle(name: string): string {
    return `${this._segments(name)}.${BUNDLE_EVENT}`;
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

/** The broker topics of the texts: `i18nTopics.catalog('company.project.TaskStatus')`. */
export const i18nTopics: I18nTopics = new I18nTopicsImpl();
