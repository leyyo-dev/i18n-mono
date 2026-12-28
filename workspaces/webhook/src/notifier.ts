import './leyyo/guard.ts';
import { webhooks } from '@leyyo/webhook';
import type {
  I18nBundleChange,
  I18nCatalogsChange,
  I18nNotifier,
  I18nResourcesChange,
} from '@leyyo/i18n';
import { I18N_CHANGE_TYPES } from './notice.ts';

/** Resource keys per message. */
const CHUNK = 1000;

/** Whose endpoints hear the changes, and what they want; nothing of a kind not given. */
export interface WebhookI18nOptions {
  /** The owner of the endpoints in `@leyyo/webhook` that get the changes: the service. */
  readonly owner: string;
  /** Only these endpoints of the owner; every endpoint of it that takes the type without it. */
  readonly endpointIds?: readonly string[];
  /** Catalogs it wants, by name. */
  readonly catalogs?: readonly string[];
  /** Bundles it wants: their changes, and the changes of their catalogs. */
  readonly bundles?: readonly string[];
  /** Entities whose resources it wants (a service in the `server` mode). */
  readonly entities?: readonly string[];
}

/** Emits the changes one service wants, by name, as messages of `@leyyo/webhook`. */
class WebhookI18nNotifier implements I18nNotifier {
  readonly name: string;
  private readonly _options: WebhookI18nOptions;

  constructor(options: WebhookI18nOptions) {
    this._options = options;
    this.name = `webhook:${options.owner}`;
  }

  async catalogsChanged(change: I18nCatalogsChange): Promise<void> {
    const catalogs = new Set(this._options.catalogs ?? []);
    const bundles = new Set(this._options.bundles ?? []);
    // A catalog wanted alone and through a bundle is named once.
    const wanted = Object.keys(change.catalogs).filter(
      (name) => catalogs.has(name) || (change.bundles?.[name] ?? []).some((b) => bundles.has(b)),
    );
    if (wanted.length > 0) {
      await this._emit(I18N_CHANGE_TYPES.catalogs, { catalogs: wanted });
    }
  }

  async resourcesChanged(change: I18nResourcesChange): Promise<void> {
    if (!(this._options.entities ?? []).includes(change.entity)) {
      return;
    }
    const keys = Object.keys(change.values);
    for (let start = 0; start < keys.length; start += CHUNK) {
      await this._emit(I18N_CHANGE_TYPES.resources, {
        entity: change.entity,
        keys: keys.slice(start, start + CHUNK),
      });
    }
  }

  async bundleChanged(change: I18nBundleChange): Promise<void> {
    if ((this._options.bundles ?? []).includes(change.bundle)) {
      await this._emit(I18N_CHANGE_TYPES.bundle, { bundle: change.bundle });
    }
  }

  private async _emit(type: string, data: unknown): Promise<void> {
    const { owner, endpointIds } = this._options;
    await webhooks.emit({
      owner,
      type,
      data,
      ...(endpointIds === undefined ? {} : { endpointIds }),
    });
  }
}

/**
 * A notifier of the text server that tells a service what changed, by name, through
 * `@leyyo/webhook`: signed (Standard Webhooks), kept and tried again until the service answers,
 * from the endpoints the owner registered there:
 * `server.notify(webhookI18nNotifier({ owner: 'orders', bundles: [...] }))`. The service clears
 * those texts and reads them again (`i18nWebhookApi`). One per service.
 */
export function webhookI18nNotifier(options: WebhookI18nOptions): I18nNotifier {
  return new WebhookI18nNotifier(options);
}
