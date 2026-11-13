import { ErrorDef, NotFoundError, UnprocessableContentError } from '@leyyo/core';

/**
 * A catalog or a resource that breaks the model: a missing or wrong field, or a part only the
 * text server works with (`inherits`, `$ref`, `variations`). `kind` is `catalog` or `resource`;
 * `path` names the field.
 */
@ErrorDef({
  message: 'The text {{kind}} {{name}} is not valid at {{path}}: {{reason}}',
  fqn: 'leyyo.i18n.InvalidTextError',
})
export class InvalidTextError extends UnprocessableContentError {}

/** A catalog, a bundle or a resource that does not exist; `kind` says which. */
@ErrorDef({
  message: 'The text {{kind}} {{name}} does not exist',
  fqn: 'leyyo.i18n.TextNotFoundError',
})
export class TextNotFoundError extends NotFoundError {}

/**
 * A text written in a language that is not a code of ISO 639-1 (`foobar`); `path` names the
 * field. The languages of a text server stay on ISO 639-1; locales (`pt-BR`) are
 * `@leyyo/i18n-locale`'s.
 */
@ErrorDef({
  message: 'The text {{kind}} {{name}} has the unknown language {{language}} at {{path}}',
  fqn: 'leyyo.i18n.UnknownLanguageError',
})
export class UnknownLanguageError extends UnprocessableContentError {}

/** A text written in a known language the text server does not take (`editable` of its languages). */
@ErrorDef({
  message:
    'The text {{kind}} {{name}} has the language {{language}} at {{path}}, which is not editable',
  fqn: 'leyyo.i18n.LanguageNotEditableError',
})
export class LanguageNotEditableError extends UnprocessableContentError {}

/**
 * A catalog file (`TextCatalogFile`) written by another major or minor version of `@leyyo/i18n`
 * than the one reading it; `expected` is the reader's.
 */
@ErrorDef({
  message: 'The text file {{name}} has version {{version}}, not {{expected}}',
  fqn: 'leyyo.i18n.TextFileVersionError',
})
export class TextFileVersionError extends UnprocessableContentError {}
