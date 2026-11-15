import { ErrorDef, UnprocessableContentError } from '@leyyo/core';

/**
 * A catalog file (`TextCatalogFile`) written by another major or minor version of `@leyyo/i18n`
 * than the one reading it; `expected` is the reader's.
 */
@ErrorDef({
  message: 'The text file {{name}} has version {{version}}, not {{expected}}',
  fqn: 'leyyo.i18n.TextFileVersionError',
})
export class TextFileVersionError extends UnprocessableContentError {}
