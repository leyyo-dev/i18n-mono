# Todo

- [1][mid] Add a `leyyo` command that writes the catalogs of a project as JSON in the text server's
  format (`TextCatalog`), asking only for the languages: the descriptions of the properties in the
  api-doc (`{entity}#properties`), the error classes (`{project}#errors`) and the enums and
  literals (their FQN); someone then adds them to the text server (asked 2026-11-09). A second
  step sends them: only the keys the text server lacks are added, an existing text is never
  overwritten; run by a developer or CI once per release, never by a service at start
  (2026-11-10).
