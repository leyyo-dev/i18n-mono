import { ErrorDef, UnprocessableContentError } from '@leyyo/core';

/**
 * A text written in a language that is not a code of ISO 639-1 (`foobar`); `path` names the
 * field. The languages of a text server stay on ISO 639-1; locales (`pt-BR`) are
 * `@leyyo/i18n-locale`'s.
 * @see ISO 639-1
 */
@ErrorDef({
  message: 'The text {{kind}} {{name}} has the unknown language {{language}} at {{path}}',
  fqn: 'leyyo.i18n.UnknownLanguageError',
})
export class UnknownLanguageError extends UnprocessableContentError {}
