# Todo

- [2][low] Add plural texts: a text that takes a `count` and has one form per plural category of
  the language (`one`, `other`, and `few`, `many`, `two`, `zero` where the language has them),
  chosen with `Intl.PluralRules` ("1 order" / "3 orders"; Turkish needs one form, Arabic six).
  Asked on 2026-11-13 while writing the helpers of leyyo/template-mono.
  - The catalogs, `texts.find` of `@leyyo/common-i18n` and the `t` helper of `@leyyo/template`
    (`TemplateHelpers`) take it together; the export format of the catalogs carries the forms.

## From the notes (user, 2026-11-17)

- [3][low] `void listening.then((l) => l?.stop())` in `client/src/text-hub.ts` near 303 has no
  `.catch` (audit 3, 1.10).
