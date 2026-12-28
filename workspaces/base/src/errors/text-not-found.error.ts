import { ErrorDef, NotFoundError } from '@leyyo/core';
import { FQN } from '../leyyo/namespace.ts';

/** A catalog, a bundle or a resource that does not exist; `kind` says which. */
@ErrorDef(FQN, {
  message: 'The text {{kind}} {{name}} does not exist',
})
export class TextNotFoundError extends NotFoundError {}
