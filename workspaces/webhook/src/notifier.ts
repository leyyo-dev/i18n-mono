import './guard.ts';
import { HttpClient, httpClients } from '@leyyo/http';
import { textHttpAuth, type TextHttpHeaders } from '@leyyo/i18n-http';
import type {
  TextBundleChange,
  TextCatalogsChange,
  TextDoc,
  TextNotifier,
  TextResourcesChange,
} from '@leyyo/i18n';

/** Resources per call. */
const CHUNK = 100;

/** What a service wants to hear; nothing of a kind not given. */
export interface WebhookTextOptions {
  /** The `HttpClient` of `@leyyo/http` whose `baseUrl` is the service's webhook prefix, or its name. */
  readonly client: HttpClient | string;
  /** Catalogs it wants, by name. */
  readonly catalogs?: readonly string[];
  /** Bundles it wants: their changes, and the changes of their catalogs. */
  readonly bundles?: readonly string[];
  /** Entities whose resources it wants (a service in the `server` mode). */
  readonly entities?: readonly string[];
  /**
   * Headers of every call (an API key: `textHttpAuth.apiKey(key)`); a JWT comes from the
   * client's `tokenProvider`.
   */
  readonly headers?: TextHttpHeaders;
}

/** Calls the webhook of one service with the changes it wants. */
class WebhookTextNotifier implements TextNotifier {
  readonly name: string;
  private readonly _options: WebhookTextOptions;
  private _client: HttpClient | undefined;

  constructor(options: WebhookTextOptions) {
    this._options = options;
    this.name = `webhook:${typeof options.client === 'string' ? options.client : options.client.name}`;
  }

  async catalogsChanged(change: TextCatalogsChange): Promise<void> {
    const catalogs = new Set(this._options.catalogs ?? []);
    const bundles = new Set(this._options.bundles ?? []);
    const wanted: Record<string, TextDoc> = {};
    for (const [name, doc] of Object.entries(change.catalogs)) {
      // A catalog wanted alone and through a bundle is sent once.
      if (catalogs.has(name) || (change.bundles?.[name] ?? []).some((b) => bundles.has(b))) {
        wanted[name] = doc;
      }
    }
    if (Object.keys(wanted).length > 0) {
      await this._post('/leyyo/catalogs', { catalogs: wanted });
    }
  }

  async resourcesChanged(change: TextResourcesChange): Promise<void> {
    if (!(this._options.entities ?? []).includes(change.entity)) {
      return;
    }
    const entries = Object.entries(change.values);
    for (let start = 0; start < entries.length; start += CHUNK) {
      await this._post('/leyyo/resources', {
        entity: change.entity,
        values: Object.fromEntries(entries.slice(start, start + CHUNK)),
      });
    }
  }

  async bundleChanged(change: TextBundleChange): Promise<void> {
    if ((this._options.bundles ?? []).includes(change.bundle)) {
      await this._post('/leyyo/bundles', change);
    }
  }

  private async _post(path: string, body: unknown): Promise<void> {
    await this._get().post(path, body, {
      headers: await textHttpAuth.resolve(this._options.headers),
    });
  }

  private _get(): HttpClient {
    const ref = this._options.client;
    this._client ??= ref instanceof HttpClient ? ref : httpClients.get(ref);
    return this._client;
  }
}

/**
 * A notifier of the text server that calls the webhook of a service (`textWebhookApi` there) with
 * the changes it wants: `server.notify(webhookTextNotifier({ client: 'orders', bundles: [...] }))`,
 * on a text server (impala-rd's, or the reference of leyyo/playbook-mono).
 * One per service; a failed call is logged by the server and not tried again.
 */
export function webhookTextNotifier(options: WebhookTextOptions): TextNotifier {
  return new WebhookTextNotifier(options);
}
