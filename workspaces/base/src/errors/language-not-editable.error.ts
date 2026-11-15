import { ErrorDef, UnprocessableContentError } from '@leyyo/core';

/** A text written in a known language the text server does not take (`editable` of its languages). */
@ErrorDef({
  message:
    'The text {{kind}} {{name}} has the language {{language}} at {{path}}, which is not editable',
  fqn: 'leyyo.i18n.LanguageNotEditableError',
})
export class LanguageNotEditableError extends UnprocessableContentError {}
