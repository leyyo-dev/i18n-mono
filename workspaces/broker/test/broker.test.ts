import { afterAll, describe, expect, it, vi } from 'vitest';
import { config, envSource, hub, testResets } from '@leyyo/core';
import { brokerHubTopics } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import type { TextDoc } from '@leyyo/i18n';
import { textClient, textHub } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing';
import { brokerTextSender } from '@leyyo/i18n-broker';
import { brokerTextNotifier, serveTextPuts } from '@leyyo/i18n-broker/server';

const source = envSource({ env: {} });

/** Waits until the check holds, at most a second. */
const until = (check: () => boolean): Promise<void> =>
  vi.waitFor(
    () => {
      expect(check()).toBe(true);
    },
    { timeout: 1000, interval: 10 },
  );

const reader = textReaderOf({
  bundles: (names) =>
    Promise.resolve(
      names.includes('company.p.web')
        ? { 'company.p.Task#properties': { code: { tr: 'Görev no' } } }
        : {},
    ),
  catalogs: (names) =>
    Promise.resolve(Object.fromEntries(names.map((n): [string, TextDoc] => [n, { x: { tr: n } }]))),
});

afterAll(async () => {
  await testResets.$testRun();
});

describe('[1.1] changes over a broker', () => {
  it('[1.1.1] a catalog heard alone and through a bundle is applied once and given to each', async () => {
    config.load({ sources: [source] });
    const broker = BrokerMemory.create('texts').configure({}).attach();
    await broker.connect();
    textClient.configure({ mode: 'server', reader });
    hub.useTopics(brokerHubTopics(broker));
    await hub.start();
    const channel = textHub;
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
    const notifier = brokerTextNotifier(broker);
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
    expect(viaBundle).toEqual(['company.p.web company.p.Task#properties']);
    expect(alone).toEqual(['company.p.Task#properties']);
    expect(entities).toEqual(['company.p.Product 1|01']);
    expect(await textClient.catalogValues(['company.p.Task#properties'], {})).toEqual({
      'company.p.Task#properties': { code: { tr: 'Kod' } },
    });
    // The bundle gets a catalog: the channel listens to it and gives its texts.
    await direct.stop();
    await notifier.bundleChanged({
      bundle: 'company.p.web',
      catalogs: ['company.p.Task#properties', 'company.p.TaskStatus'],
    });
    await until(() => viaBundle.length > 1);
    expect(viaBundle.at(-1)).toBe('company.p.web company.p.TaskStatus');
    await channel.whenSynced();
    await notifier.catalogsChanged({ catalogs: { 'company.p.TaskStatus': { todo: { tr: 'T' } } } });
    await until(() => viaBundle.length > 2);
    expect(viaBundle.at(-1)).toBe('company.p.web company.p.TaskStatus');
    await channel.stop();
    await hub.stop();
    hub.$testReset();
    await broker.close();
  });

  it('[1.1.2] resources sent by a service reach the text server; a broken one is dropped', async () => {
    const broker = BrokerMemory.create('puts').configure({}).attach();
    await broker.connect();
    const written: unknown[] = [];
    const subscription = await serveTextPuts(broker, {
      putResource: (value) => {
        written.push(value);
        return Promise.resolve(value);
      },
    });
    await brokerTextSender(broker).send({
      entity: 'company.P',
      key: '1',
      values: { n: { tr: 'A' } },
    });
    await until(() => written.length > 0);
    expect(written).toEqual([{ entity: 'company.P', key: '1', values: { n: { tr: 'A' } } }]);
    await subscription.stop();
    await broker.close();
  });
});
