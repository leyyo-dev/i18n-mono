import { ErrorDef, UnprocessableContentError } from '@leyyo/core';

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
