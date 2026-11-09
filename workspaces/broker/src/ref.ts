import { BrokerBase, brokers } from '@leyyo/broker';

/** A broker given as itself or by the name it was attached under, found on first use. */
export class BrokerRef {
  private readonly _ref: BrokerBase | string;
  private _broker: BrokerBase | undefined;

  constructor(ref: BrokerBase | string) {
    this._ref = ref;
  }

  /**
   *
   */
  get(): BrokerBase {
    this._broker ??= this._ref instanceof BrokerBase ? this._ref : brokers.get(this._ref);
    return this._broker;
  }
}
