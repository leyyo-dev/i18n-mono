import { ErrorDef, PreconditionFailedError } from '@leyyo/core';
import { FQN } from '../leyyo/namespace.ts';

/**
 * A write named a version (`If-Match`) the catalog, bundle or resource is no longer at, or asked for
 * a new one (`If-None-Match: *`) that exists: another writer was first. Nothing is written; the
 * writer reads again and puts its change on what it finds. Params `{ kind, name }`.
 * @see RFC 9110 13.1
 */
@ErrorDef(FQN, {
  message: 'The text {{kind}} {{name}} changed since it was read',
})
export class I18nChangedError extends PreconditionFailedError {}
