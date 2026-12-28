import { afterAll, describe, test, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch } from '@leyyo/core/testing';
import { config, envSource, hub, Logger, testResets } from '@leyyo/core';
import { brokerHubTopics, BrokerUnavailableError } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { InvalidI18nError, i18nTopics, type I18nDoc } from '@leyyo/i18n';
import { i18nClient, i18nHub } from '@leyyo/i18n-client';
import { i18nReaderOf } from '@leyyo/i18n-client/testing';
import { brokerI18nSender } from '@leyyo/i18n-broker';
import { brokerI18nNotifier, serveI18nPuts } from '@leyyo/i18n-broker/server';

const source = envSource({ env: {} });

/** Waits until the check holds, at most a second. */
const until = (check: () => boolean): Promise<void> =>
  vi.waitFor(
    () => {
      assert.equal(check(), true);
    },
    { timeout: 1000, interval: 10 },
  );

const reader = i18nReaderOf({
  bundles: (names) =>
    Promise.resolve(
      names.includes('company.p.web')
        ? { 'company.p.Task#properties': { code: { tr: 'Görev no' } } }
        : {},
    ),
  catalogs: (names) =>
    Promise.resolve(Object.fromEntries(names.map((n): [string, I18nDoc] => [n, { x: { tr: n } }]))),
});

afterAll(async () => {
  await testResets.$testRun();
});

describe('changes over a broker', () => {
  test('[i18n-t52] a catalog heard alone and through a bundle is applied once and given to each', async () => {
    config.load({ sources: [source] });
    const broker = BrokerMemory.create('texts').configure({}).attach();
    await broker.connect();
    i18nClient.configure({ mode: 'server', reader });
    hub.useTopics(brokerHubTopics(broker));
    await hub.start();
    const channel = i18nHub;
    const viaBundle: string[] = [];
    const alone: string[] = [];
    const entities: string[] = [];
    await channel.listenBundles(['company.p.web'], (bundle, catalogs) => {
      viaBundle.push(`${bundle} ${Object.keys(catalogs).join(',')}`);
    });
    const direct = await channel.listenCatalogs(['company.p.Task#properties'], (catalogs) => {
      alone.push(Object.keys(catalogs).join(','));
    });
    await channel.listenResources(['company.p.Product'], (entity, values) => {
      entities.push(`${entity} ${Object.keys(values).join(',')}`);
    });
    const notifier = brokerI18nNotifier(broker);
    await notifier.catalogsChanged({
      catalogs: {
        'company.p.Task#properties': { code: { tr: 'Kod' } },
        'company.p.Other': { y: { tr: 'Y' } },
      },
    });
    await notifier.resourcesChanged({
      entity: 'company.p.Product',
      values: { '1|01': { name: { tr: 'A' } } },
    });
    await until(() => alone.length > 0 && entities.length > 0);
    testMatch.same(viaBundle, ['company.p.web company.p.Task#properties']);
    testMatch.same(alone, ['company.p.Task#properties']);
    testMatch.same(entities, ['company.p.Product 1|01']);
    testMatch.same(await i18nClient.catalogValues(['company.p.Task#properties'], {}), {
      'company.p.Task#properties': { code: { tr: 'Kod' } },
    });
    // The bundle gets a catalog: the channel listens to it and gives its texts.
    await direct.stop();
    await notifier.bundleChanged({
      bundle: 'company.p.web',
      catalogs: ['company.p.Task#properties', 'company.p.TaskStatus'],
    });
    await until(() => viaBundle.length > 1);
    assert.equal(viaBundle.at(-1), 'company.p.web company.p.TaskStatus');
    await channel.whenSynced();
    await notifier.catalogsChanged({ catalogs: { 'company.p.TaskStatus': { todo: { tr: 'T' } } } });
    await until(() => viaBundle.length > 2);
    assert.equal(viaBundle.at(-1), 'company.p.web company.p.TaskStatus');
    await channel.stop();
    await hub.stop();
    hub.$testReset();
    await broker.close();
  });

  test('[i18n-t53] resources sent by a service reach the text server; a broken one is dropped', async () => {
    const broker = BrokerMemory.create('puts').configure({}).attach();
    await broker.connect();
    const written: unknown[] = [];
    const subscription = await serveI18nPuts(broker, {
      putResource: (value) => {
        written.push(value);
        return Promise.resolve(value);
      },
    });
    await brokerI18nSender(broker).send({
      entity: 'company.P',
      key: '1',
      values: { n: { tr: 'A' } },
    });
    await until(() => written.length > 0);
    testMatch.same(written, [{ entity: 'company.P', key: '1', values: { n: { tr: 'A' } } }]);
    await subscription.stop();
    await broker.close();
  });

  test('[i18n-t54] a put whose body is not an object is dropped with a warning, never a failure of the handler', async () => {
    const broker = BrokerMemory.create('raw-puts').configure({}).attach();
    await broker.connect();
    const lines: unknown[][] = [];
    // `warn` is a getter that gives the method; typed as a plain property to spy on its getter.
    const proto = Logger.prototype as unknown as { readonly warn: unknown };
    const logged = vi.spyOn(proto, 'warn', 'get').mockReturnValue((...args: unknown[]) => {
      lines.push(args);
    });
    try {
      const subscription = await serveI18nPuts(broker, {
        putResource: () =>
          Promise.reject(
            new InvalidI18nError({ kind: 'resource', name: '', path: '', reason: 'not an object' }),
          ),
      });
      for (const data of [null, 'text', [1]]) {
        await broker.$leyyo.publish(i18nTopics.putResource, { key: 'x', data });
      }
      await until(
        () =>
          lines.filter((l) => l[0] === 'a sent text resource breaks the model; dropped').length ===
          3,
      );
      testMatch.like(lines[0]?.[2], { entity: undefined });
      await subscription.stop();
    } finally {
      logged.mockRestore();
      await broker.close();
    }
  });

  test('[i18n-t55] on an optional broker that is down at start the puts are served once it is back', async () => {
    const broker = BrokerMemory.create('late-puts').configure({}).optional().attach();
    const written: unknown[] = [];
    // Down: it does not fail the start.
    const subscription = await serveI18nPuts('late-puts', {
      putResource: (value) => {
        written.push(value);
        return Promise.resolve(value);
      },
    });
    try {
      await broker.connect();
      // Sent until the waiting puts subscribed and took one.
      await vi.waitFor(
        async () => {
          await brokerI18nSender(broker).send({ entity: 'company.P', key: '2', values: {} });
          assert.equal(written.length > 0, true);
        },
        { timeout: 5000, interval: 100 },
      );
      testMatch.like(written[0], { entity: 'company.P', key: '2' });
    } finally {
      await subscription.stop();
      await broker.close();
    }
  });

  test('[i18n-t56] on a required broker that is down the puts fail with the unavailable error', async () => {
    BrokerMemory.create('down-puts').configure({}).attach();
    await assert.rejects(
      serveI18nPuts('down-puts', { putResource: (value) => Promise.resolve(value) }),
      BrokerUnavailableError,
    );
  });
});
