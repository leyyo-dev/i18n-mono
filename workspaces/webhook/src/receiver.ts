import { Fqn, type AnyClass } from '@leyyo/core';
import {
  TextChangeApi,
  type BundleChangeInput,
  type CatalogsChangeInput,
  type ResourcesChangeInput,
  type TextBundleChange,
  type TextCatalogsChange,
  type TextResourcesChange,
} from '@leyyo/i18n';
import { textClient } from '@leyyo/i18n-client';
import { Controller } from '@leyyo/server';

/** What the service does after the text client applied a change; nothing by default. */
export interface TextWebhookOptions {
  readonly onCatalogs?: (change: TextCatalogsChange) => Promise<void> | void;
  readonly onResources?: (change: TextResourcesChange) => Promise<void> | void;
  readonly onBundle?: (change: TextBundleChange) => Promise<void> | void;
}

let made: AnyClass | undefined;
let handlers: TextWebhookOptions = {};

/**
 * Opens the webhook of a service (`TextChangeApi`: `POST /leyyo/catalogs`, `/leyyo/resources`,
 * `/leyyo/bundles` under the service's context path): every change is applied to `textClient`
 * (the caches of this pod and the shared one), then given to the handlers. A webhook reaches one
 * pod; with several pods and only a local cache, the others see the change after their cache
 * time (10 minutes), so a service of several pods takes a shared cache or a broker. Its security
 * is the application's. Calling it again gives the same class with the new handlers.
 */
export function textWebhookApi(options: TextWebhookOptions = {}): AnyClass {
  handlers = options;
  if (made === undefined) {
    @Fqn('leyyo.i18n.webhook.TextChangeController')
    @Controller()
    class TextChangeController extends TextChangeApi {
      override async catalogs(input: CatalogsChangeInput): Promise<void> {
        const change = { catalogs: input.catalogs };
        await textClient.applyCatalogs(change);
        await handlers.onCatalogs?.(change);
      }

      override async resources(input: ResourcesChangeInput): Promise<void> {
        const change = { entity: input.entity, values: input.values };
        await textClient.applyResources(change);
        await handlers.onResources?.(change);
      }

      override async bundles(input: BundleChangeInput): Promise<void> {
        const change = { bundle: input.bundle, catalogs: input.catalogs };
        await textClient.applyBundle(change);
        await handlers.onBundle?.(change);
      }
    }
    made = TextChangeController;
  }
  return made;
}
