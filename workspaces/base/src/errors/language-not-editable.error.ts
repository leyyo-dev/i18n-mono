import { ErrorDef, UnprocessableContentError } from '@leyyo/core';
import { FQN } from '../leyyo/namespace.ts';

/** A text written in a known language the text server does not take (`editable` of its languages). */
@ErrorDef(FQN, {
  message:
    'The text {{kind}} {{name}} has the language {{language}} at {{path}}, which is not editable',
})
export class LanguageNotEditableError extends UnprocessableContentError {}
