import { createHash, timingSafeEqual } from 'node:crypto';
import {
  defineCheck,
  DeveloperError,
  Fqn,
  testResets,
  UnauthorizedError,
  type AnyClass,
  type HandlerContext,
} from '@leyyo/core';
import {
  TextChangeApi,
  textCheck,
  type BundleChangeInput,
  type CatalogsChangeInput,
  type ResourcesChangeInput,
  type TextBundleChange,
  type TextCatalogsChange,
  type TextResourcesChange,
} from '@leyyo/i18n';
import { textClient } from '@leyyo/i18n-client';
import { Controller, HTTP_REQUEST } from '@leyyo/server';

/**
 * Tells whether a call of the webhook comes from the text server, by the headers of the request
 * (names in lower case); `false` refuses it with 401.
 */
export type TextWebhookVerifier = (
  headers: Readonly<Record<string, string>>,
) => boolean | Promise<boolean>;

/** How the webhook knows the text server, and what the service does after a change was applied. */
export interface TextWebhookOptions {
  /**
   * Required: checks every call before its change is used (`textWebhookAuth.apiKey(key)`, the key
   * the notifier sends with `textHttpAuth.apiKey(key)`). Without it the webhook does not open.
   */
  readonly auth: TextWebhookVerifier;
  readonly onCatalogs?: (change: TextCatalogsChange) => Promise<void> | void;
  readonly onResources?: (change: TextResourcesChange) => Promise<void> | void;
  readonly onBundle?: (change: TextBundleChange) => Promise<void> | void;
}

/** Ready-made `TextWebhookVerifier`s. */
export interface TextWebhookAuth {
  /**
   * Takes a call whose `Api-Key` header (or another one) holds the key, compared in constant time;
   * the key may be read anew for every call.
   * @throws {DeveloperError} `leyyo.i18n.webhook.empty-key` for an empty key.
   */
  apiKey(key: string | (() => string | Promise<string>), header?: string): TextWebhookVerifier;
}

class TextWebhookAuthImpl implements TextWebhookAuth {
  apiKey(key: string | (() => string | Promise<string>), header = 'Api-Key'): TextWebhookVerifier {
    if (key === '') {
      this._empty(header);
    }
    const name = header.toLowerCase();
    return async (headers) => {
      const expected = typeof key === 'string' ? key : await key();
      if (expected === '') {
        this._empty(header);
      }
      const given = Object.hasOwn(headers, name) ? headers[name] : undefined;
      return given !== undefined && this._same(given, expected);
    };
  }

  /** Compares in constant time; the hashes have one length whatever the values are. */
  private _same(given: string, expected: string): boolean {
    const hash = (value: string): Buffer => createHash('sha256').update(value).digest();
    return timingSafeEqual(hash(given), hash(expected));
  }

  private _empty(header: string): never {
    throw new DeveloperError('leyyo.i18n.webhook.empty-key', 'The webhook key is empty', {
      header,
      hint: 'An empty key would let every call in; the webhook takes only calls of the text server.',
      fix: 'Give the key the notifier sends: textWebhookApi({ auth: textWebhookAuth.apiKey(key) }).',
    });
  }
}

/** Ready-made checks of the webhook: `auth: textWebhookAuth.apiKey(key)`. */
export const textWebhookAuth: TextWebhookAuth = new TextWebhookAuthImpl();

let made: AnyClass | undefined;
let handlers: TextWebhookOptions | undefined;

/**
 * Refuses a call that `auth` does not take with 401 (a call without a request too). A check of the
 * `request` stage: it runs before the input pipeline, so a caller without the key never makes the
 * service read, cast or validate the body, and never learns its shape from a 422.
 */
const webhookCheck = defineCheck({
  fqn: 'leyyo.i18n.webhook.TextWebhookCheck',
  contexts: ['http'],
  failure: UnauthorizedError,
  stage: 'request',
  callback: async (ctx: HandlerContext) => {
    const request = ctx.find(HTTP_REQUEST);
    const auth = handlers?.auth;
    return request !== undefined && auth !== undefined && (await auth(request.headers));
  },
});

const TextWebhookCheck = webhookCheck.factory(() => webhookCheck.decorate());

/**
 * Opens the webhook of a service (`TextChangeApi`: `POST /leyyo/i18n/changes/catalogs`, `/leyyo/i18n/changes/resources`,
 * `/leyyo/i18n/changes/bundles` under the service's context path). Every call is checked by `auth` first, before
 * its body is read as input (401 when it does not take it), then its change by `textCheck` (422
 * when it breaks the model); then the change is applied to `textClient` (the local cache of this
 * pod and the shared one) and given to the handlers.
 *
 * A webhook reaches one pod. The shared cache is cleared, but the other pods keep the old texts in
 * their local cache until it expires (10 minutes for a found text, 5 for a missing one), with or
 * without a shared cache. To clear them at once, the service relays the change on the topics its
 * pods hear through `textHub` (`brokerTextNotifier` of `@leyyo/i18n-broker` in `onCatalogs`,
 * `onResources`, `onBundle`), or the text server publishes on a broker in the first place.
 * @throws {DeveloperError} `leyyo.i18n.webhook.no-auth` without `auth`;
 * `leyyo.i18n.webhook.opened-twice` when it was opened already (one webhook, one `auth`, per
 * process).
 */
export function textWebhookApi(options: TextWebhookOptions): AnyClass {
  if (typeof (options as Partial<TextWebhookOptions> | undefined)?.auth !== 'function') {
    throw new DeveloperError('leyyo.i18n.webhook.no-auth', 'The text webhook has no auth', {
      hint: 'The webhook changes the texts of the service; without a check anyone could call it.',
      fix: 'Give the key the notifier sends: textWebhookApi({ auth: textWebhookAuth.apiKey(key) }),\nor a check of the headers: textWebhookApi({ auth: (headers) => ... }).',
    });
  }
  if (handlers !== undefined) {
    throw new DeveloperError(
      'leyyo.i18n.webhook.opened-twice',
      'The text webhook is opened twice',
      {
        hint: 'The routes of the webhook are one controller per process; a second call would replace the auth of the first for every call.',
        fix: 'Call textWebhookApi({ auth, ... }) once, at start, and mount the class it gives.',
      },
    );
  }
  handlers = options;
  if (made === undefined) {
    @Fqn('leyyo.i18n.webhook.TextChangeController')
    @Controller()
    @TextWebhookCheck()
    class TextChangeController extends TextChangeApi {
      override async catalogs(input: CatalogsChangeInput): Promise<void> {
        const change = textCheck.catalogsChange({ catalogs: input.catalogs });
        await textClient.applyCatalogs(change);
        await handlers?.onCatalogs?.(change);
      }

      override async resources(input: ResourcesChangeInput): Promise<void> {
        const change = textCheck.resourcesChange({ entity: input.entity, values: input.values });
        await textClient.applyResources(change);
        await handlers?.onResources?.(change);
      }

      override async bundles(input: BundleChangeInput): Promise<void> {
        const change = textCheck.bundleChange({ bundle: input.bundle, catalogs: input.catalogs });
        await textClient.applyBundle(change);
        await handlers?.onBundle?.(change);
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
