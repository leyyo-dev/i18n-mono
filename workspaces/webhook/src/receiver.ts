import { DeveloperError, Fqn, testResets, type AnyClass } from '@leyyo/core';
import { TextChangeApi, type TextChangeNoticeInput } from '@leyyo/i18n';
import { textClient } from '@leyyo/i18n-client';
import { Controller } from '@leyyo/server';
import { VerifyWebhook, type WebhookSecrets } from '@leyyo/webhook-receiver';
import { textNoticeReader, type TextChangeNotice } from './notice.ts';
import { FQN } from './leyyo/namespace.ts';

/** How the webhook knows the text server, and what the service does after a change was cleared. */
export interface TextWebhookOptions {
  /**
   * Required: the secrets of the service's endpoint at the text server (`whsec_`, or public keys
   * `whpk_` with `endpointId`); a function reads them on every call. A call without a valid
   * signature is refused with 401 before its body is read.
   */
  readonly secrets: WebhookSecrets;
  /** The id of the endpoint, for public keys (`v2a`). */
  readonly endpointId?: string;
  /**
   * The name of the store of `webhookReceivers` (`@leyyo/webhook-receiver`) the ids of handled
   * notices are kept in, so a repeated notice runs once; `false` by default: a notice only clears
   * caches, which a repeat does again harmlessly, so the webhook needs no store of ids (and no
   * `WEBHOOK_RECEIVER_MEMORY_REASON` outside `development` and `test`). Taken from the first
   * `textWebhookApi`.
   */
  readonly ids?: string | false;
  /** Called after a change was cleared from the caches, e.g. to relay it to the other pods. */
  readonly onChange?: (notice: TextChangeNotice) => Promise<void> | void;
}

let made: AnyClass | undefined;
let handlers: TextWebhookOptions | undefined;

/** The secrets of the options in force; none before `textWebhookApi`, so every call fails. */
const secretsNow = async (): Promise<readonly string[]> => {
  const secrets = handlers?.secrets;
  if (secrets === undefined) {
    return [];
  }
  return typeof secrets === 'function' ? secrets() : secrets;
};

/**
 * Opens the webhook of a service (`TextChangeApi`: `POST /leyyo/i18n/changes` under the service's
 * context path). Every call is checked by its signature first (`@VerifyWebhook` of
 * `@leyyo/webhook-receiver`, 401), then its data by its type (422 when it breaks the model); then
 * the changed catalogs, resources or bundle are cleared from `textClient` (the local cache of this
 * pod and the shared one), so they are read again from the server, and the notice is given to
 * `onChange`. A notice of a type it does not know is taken and ignored. A notice repeated by the
 * sender runs once.
 *
 * A webhook reaches one pod. The shared cache is cleared, but the other pods keep the old texts in
 * their local cache until it expires (10 minutes for a found text, 5 for a missing one). To clear
 * them at once, the service relays the change on the topics its pods hear through `textHub` in
 * `onChange`, or the text server publishes on a broker in the first place.
 * @throws {DeveloperError} `leyyo.i18n.webhook.no-secrets` without `secrets`;
 * `leyyo.i18n.webhook.opened-twice` when it was opened already (one webhook per process).
 */
export function textWebhookApi(options: TextWebhookOptions): AnyClass {
  const secrets: unknown = (options as Partial<TextWebhookOptions> | undefined)?.secrets;
  if (typeof secrets !== 'function' && !Array.isArray(secrets)) {
    throw new DeveloperError('leyyo.i18n.webhook.no-secrets', 'The text webhook has no secrets', {
      hint: 'The webhook clears the texts of the service; without a signature anyone could call it.',
      fix: 'Give the secret of the endpoint at the text server: textWebhookApi({ secrets: () => [config.get(TextsConfig).webhookSecret] }).',
    });
  }
  if (handlers !== undefined) {
    throw new DeveloperError(
      'leyyo.i18n.webhook.opened-twice',
      'The text webhook is opened twice',
      {
        hint: 'The route of the webhook is one controller per process; a second call would replace the secrets of the first for every call.',
        fix: 'Call textWebhookApi({ secrets, ... }) once, at start, and mount the class it gives.',
      },
    );
  }
  handlers = options;
  if (made === undefined) {
    const { endpointId, ids } = options;
    @Fqn(FQN)
    @Controller()
    @VerifyWebhook({
      secrets: secretsNow,
      ...(endpointId === undefined ? {} : { endpointId }),
      ids: ids ?? false,
    })
    class TextChangeController extends TextChangeApi {
      override async changes(input: TextChangeNoticeInput): Promise<void> {
        const notice = textNoticeReader.read(input.type, input.data);
        if (notice === undefined) {
          return;
        }
        await textClient.forget(
          notice.kind === 'catalogs'
            ? { catalogs: notice.catalogs }
            : notice.kind === 'bundle'
              ? { bundles: [notice.bundle] }
              : { resources: { entity: notice.entity, keys: notice.keys } },
        );
        await handlers?.onChange?.(notice);
      }
    }
    made = TextChangeController;
  }
  return made;
}

// Back to the start in a test: testResets.$testRun() of @leyyo/core; the class stays, its options go.
testResets.register('leyyo.i18n.webhook', () => {
  handlers = undefined;
});
