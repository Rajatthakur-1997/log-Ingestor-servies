import { Kafka } from 'kafkajs';
import { bulkIndex } from './elasticsearchClient.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connectAndSubscribe(consumer, topic, opts) {
  const maxAttempts = opts?.maxAttempts ?? 30;
  const delayMs = opts?.delayMs ?? 2000;
  let lastErr;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await consumer.connect();
      await consumer.subscribe({
        topic,
        // New groups otherwise start at "latest" and miss logs produced before this consumer joined.
        fromBeginning: true,
      });
      return;
    } catch (err) {
      lastErr = err;
      console.warn(
        `Kafka connect/subscribe attempt ${attempt}/${maxAttempts} failed:`,
        err.message
      );
      try {
        await consumer.disconnect();
      } catch {
        // ignore
      }
      await sleep(delayMs);
    }
  }

  throw lastErr;
}

export function createLogConsumer(kafkaCfg) {
  const kafka = new Kafka({
    clientId: kafkaCfg.clientId,
    brokers: kafkaCfg.brokers,
  });

  const consumer = kafka.consumer({
    groupId: kafkaCfg.groupId,
    retry: {
      initialRetryTime: 300,
      retries: 15,
    },
  });

  // send batch to elasticsearch
  async function sendToEs(messages, esClient, index, bulkCfg) {
    const docs = [];

    for (const msg of messages) {
      try {
        docs.push(JSON.parse(msg.value.toString()));
      } catch (err) {
        console.log('skip invalid message');
      }
    }

    if (docs.length === 0) return;

    const body = [];
    for (const doc of docs) {
      body.push({ index: { _index: index } });
      body.push(doc);
    }

    await bulkIndex(esClient, body, bulkCfg);
  }

  return {
    start: async (esClient, esCfg, bulkCfg, consumerCfg) => {
      await connectAndSubscribe(consumer, kafkaCfg.topic);

      console.log('Kafka consumer started');

      await consumer.run({
        eachBatch: async ({ batch, resolveOffset, heartbeat, commitOffsetsIfNecessary }) => {
          const messages = batch.messages;

          for (let i = 0; i < messages.length; i += consumerCfg.batchSize) {
            const chunk = messages.slice(i, i + consumerCfg.batchSize);

            await sendToEs(chunk, esClient, esCfg.index, bulkCfg);

            const last = chunk[chunk.length - 1];
            resolveOffset(last.offset);

            await heartbeat();
            await commitOffsetsIfNecessary();
          }
        },
      });
    },

    stop: async () => {
      await consumer.disconnect();
    },
  };
}