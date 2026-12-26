import type { BrokerBase } from '@leyyo/broker';
import { textTopics, type TextResourcePut } from '@leyyo/i18n';
import type { TextSender } from '@leyyo/i18n-client';
import { BrokerRef } from './ref.ts';

/** Sends the resources of a service as the `leyyo.i18n.put-resource` command. */
class BrokerTextSender implements TextSender {
  private readonly _ref: BrokerRef;

  constructor(ref: BrokerBase | string) {
    this._ref = new BrokerRef(ref);
  }

  async send(resource: TextResourcePut): Promise<void> {
    // Leyyo's own topic: the public `publish` refuses it.
    await this._ref
      .get()
      .$leyyo.publish(textTopics.putResource, { key: resource.entity, data: resource });
  }
}

/**
 * The sender of the text client over a broker (the `app` mode): the `leyyo.i18n.put-resource` command,
 * which the text server takes with `serveTextPuts` of `@leyyo/i18n-broker/server`. The changes of
 * texts are heard through the hub (`textHub` of `@leyyo/i18n-client`), not here.
 */
export function brokerTextSender(ref: BrokerBase | string = 'main'): TextSender {
  return new BrokerTextSender(ref);
}
