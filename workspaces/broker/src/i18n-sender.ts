import type { BrokerBase } from '@leyyo/broker';
import { i18nTopics, type I18nResourcePut } from '@leyyo/i18n';
import type { I18nSender } from '@leyyo/i18n-client';
import { BrokerRef } from './ref.ts';

/** Sends the resources of a service as the `leyyo.i18n.put-resource` command. */
class BrokerI18nSender implements I18nSender {
  private readonly _ref: BrokerRef;

  constructor(ref: BrokerBase | string) {
    this._ref = new BrokerRef(ref);
  }

  async send(resource: I18nResourcePut): Promise<void> {
    // Leyyo's own topic: the public `publish` refuses it.
    await this._ref
      .get()
      .$leyyo.publish(i18nTopics.putResource, { key: resource.entity, data: resource });
  }
}

/**
 * The sender of the text client over a broker (the `app` mode): the `leyyo.i18n.put-resource` command,
 * which the text server takes with `serveI18nPuts` of `@leyyo/i18n-broker/server`. The changes of
 * texts are heard through the hub (`i18nHub` of `@leyyo/i18n-client`), not here.
 */
export function brokerI18nSender(ref: BrokerBase | string = 'main'): I18nSender {
  return new BrokerI18nSender(ref);
}
