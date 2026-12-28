import { ErrorDef, UnprocessableContentError } from '@leyyo/core';
import { FQN } from '../leyyo/namespace.ts';

/**
 * A catalog file (`I18nCatalogFile`) written by another major or minor version of `@leyyo/i18n`
 * than the one reading it; `expected` is the reader's.
 */
@ErrorDef(FQN, {
  message: 'The text file {{name}} has version {{version}}, not {{expected}}',
})
export class I18nFileVersionError extends UnprocessableContentError {}
