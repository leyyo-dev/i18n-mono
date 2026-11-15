import { ErrorDef, NotFoundError } from '@leyyo/core';

/** A catalog, a bundle or a resource that does not exist; `kind` says which. */
@ErrorDef({
  message: 'The text {{kind}} {{name}} does not exist',
  fqn: 'leyyo.i18n.TextNotFoundError',
})
export class TextNotFoundError extends NotFoundError {}
