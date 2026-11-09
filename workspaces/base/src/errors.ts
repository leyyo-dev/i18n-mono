import { ErrorDef, NotFoundError, UnprocessableContentError } from '@leyyo/core';

/**
 * A catalog or a resource that breaks the model: a missing or wrong field, a reserved criteria
 * key, a `$ref` without its key. `kind` is `catalog` or `resource`; `path` names the field.
 */
@ErrorDef({
  message: 'The text {{kind}} {{name}} is not valid at {{path}}: {{reason}}',
  fqn: 'leyyo.i18n.InvalidTextError',
})
export class InvalidTextError extends UnprocessableContentError {}

/** Catalogs that take from each other in a circle, through `inherits` or `$ref`. */
@ErrorDef({
  message: 'Text catalogs take from each other in a circle: {{chain}}',
  fqn: 'leyyo.i18n.TextCycleError',
})
export class TextCycleError extends UnprocessableContentError {}

/** A catalog, a bundle, a resource or a referred text that does not exist; `kind` says which. */
@ErrorDef({
  message: 'The text {{kind}} {{name}} does not exist',
  fqn: 'leyyo.i18n.TextNotFoundError',
})
export class TextNotFoundError extends NotFoundError {}

/**
 * A text written in a language that is not a code of ISO 639-1 (`foobar`); `path` names the
 * field. Regions and scripts (`pt-BR`) are not taken yet.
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
