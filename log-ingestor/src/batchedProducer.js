import { Kafka } from 'kafkajs';

export function createBatchedProducer(cfg) {
  const kafka = new Kafka({
    clientId: cfg.clientId,
    brokers: cfg.brokers,
  });

  const producer = kafka.producer();

  let queue = [];
  let flushTimer = null;

  function clearFlushTimer() {
    if (flushTimer != null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
  }

  function scheduleFlush() {
    if (flushTimer != null) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flush().catch((err) => console.error('Kafka flush error:', err));
    }, cfg.flushIntervalMs);
  }

  async function flush() {
    clearFlushTimer();
    if (queue.length === 0) return;

    const batch = queue.splice(0, cfg.batchSize);

    try {
      await producer.send({
        topic: cfg.topic,
        messages: batch.map((log) => ({
          value: JSON.stringify(log),
        })),
      });
    } catch (err) {
      console.error('Kafka send error:', err);
      queue = batch.concat(queue);
      scheduleFlush();
      return;
    }

    if (queue.length >= cfg.batchSize) {
      await flush();
    } else if (queue.length > 0) {
      scheduleFlush();
    }
  }

  return {
    connect: () => producer.connect(),

    disconnect: async () => {
      clearFlushTimer();
      await flush();
      await producer.disconnect();
    },

    enqueue: async (log) => {
      if (queue.length >= cfg.maxQueueSize) {
        const err = new Error('Queue full');
        err.code = 'QUEUE_FULL';
        throw err;
      }

      queue.push(log);

      if (queue.length >= cfg.batchSize) {
        await flush();
      } else {
        scheduleFlush();
      }
    },
  };
}
