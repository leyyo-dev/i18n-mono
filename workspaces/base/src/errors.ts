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
