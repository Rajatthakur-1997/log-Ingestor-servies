import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: process.env.PORT || 3000,

  kafka: {
    brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
    clientId: process.env.KAFKA_CLIENT_ID || 'log-ingestor',
    topic: process.env.KAFKA_TOPIC || 'logs-topic',

    batchSize: Number(process.env.KAFKA_PRODUCER_BATCH_SIZE) || 100,
    flushIntervalMs: Number(process.env.KAFKA_PRODUCER_FLUSH_INTERVAL_MS) || 250,
    maxQueueSize: Number(process.env.KAFKA_PRODUCER_MAX_QUEUE_SIZE) || 10000,
  },
};