import { ErrorDef, UnprocessableContentError } from '@leyyo/core';
import { FQN } from '../leyyo/namespace.ts';

/**
 * A catalog or a resource that breaks the model: a missing or wrong field, or a part only the
 * text server works with (`inherits`, `$ref`, `variations`). `kind` is `catalog` or `resource`;
 * `path` names the field.
 */
@ErrorDef(FQN, {
  message: 'The text {{kind}} {{name}} is not valid at {{path}}: {{reason}}',
})
export class InvalidI18nError extends UnprocessableContentError {}
