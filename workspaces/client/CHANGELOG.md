# Changelog

## 2.0.28 (2026-12-28)

leyyo build and leyyo extract in place of the build chain and leyyo gen (cli-1087)

## 2.0.27 (2026-12-28)

raise the floors of the leyyo ranges to the versions the code needs

## 2.0.26 (2026-12-28)

I18n replaces Text in every name, reads stand at /leyyo/i18n/read, catalog files go through leyyo sync i18n (i18n-150, cli-1088)

## 2.0.25 (2026-12-28)

the leyyo files stand in src/leyyo/ and names are FQN.of (fil.2); the system files are the ones every repository shares (tol.3.1); every lint rule of leyyo is on

## 2.0.24 (2026-12-25)

i18n: the client serves the languages read last while the server is down

## 2.0.23 (2026-12-23)

tests: the suite passes against the built packages (test:dist); internals read from the source only

## 2.0.22 (2026-12-16)

A live text source that cannot stop listening is logged (i18n-3)

## 2.0.21 (2026-12-14)

Say which fields to give the text variations and the doctor warning (i18n-141)

## 2.0.20 (2026-12-13)

Refuse secret and unbounded context fields as text variations (i18n-141)

## 2.0.19 (2026-12-11)

client: variations named by the call's context fields, read once per call; unknown and pii fields fail configure (i18n-141)
