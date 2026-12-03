import { Config, DeveloperError, Field } from '@leyyo/core';

/** The fields of the section that are whole numbers of 1 or more. */
const POSITIVE = ['maxLocalEntries', 'foundTtlSeconds', 'missingTtlSeconds', 'languagesTtlMs'];

/**
 * The text client of a service (`I18N_CLIENT_*`): the size of its local cache and how long texts
 * are kept. What `textClient.configure` gives in code wins over it; every value is a whole number
 * of 1 or more, else the config load fails.
 */
@Config('leyyo.i18n.TextClientConfig', {
  prefix: 'I18N_CLIENT',
  validate: (values) => {
    for (const name of POSITIVE) {
      const value = values[name];
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
        throw new DeveloperError(
          'leyyo.i18n.client.invalid-config',
          'A value of I18N_CLIENT must be a whole number of 1 or more',
          {
            field: name,
            value,
            hint: 'The local cache of the text client needs a limit, and the texts a time they are kept; 0, a negative number or a fraction gives neither.',
            fix: 'Give a whole number of 1 or more, e.g. I18N_CLIENT_MAX_LOCAL_ENTRIES=100000, or leave the key out for its default.',
          },
        );
      }
    }
    return true;
  },
})
export class TextClientConfig {
  /**
   * The entries the local cache of the pod keeps at most (`I18N_CLIENT_MAX_LOCAL_ENTRIES`), 50,000
   * by default; `maxLocalEntries` of `textClient.configure` wins over it.
   */
  @Field('leyyo.core.Integer')
  maxLocalEntries = 50_000;
  /** Seconds a found text stays in the caches (`I18N_CLIENT_FOUND_TTL_SECONDS`), 600 by default. */
  @Field('leyyo.core.Integer')
  foundTtlSeconds = 600;
  /**
   * Seconds a name the server does not have stays in the caches
   * (`I18N_CLIENT_MISSING_TTL_SECONDS`), 300 by default.
   */
  @Field('leyyo.core.Integer')
  missingTtlSeconds = 300;
  /** How long the server's languages are kept (`I18N_CLIENT_LANGUAGES_TTL_MS`), 10 minutes by default. */
  @Field('leyyo.core.Integer')
  languagesTtlMs = 600_000;
}
