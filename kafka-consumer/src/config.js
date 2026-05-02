import dotenv from 'dotenv';

dotenv.config();

export const config = {
  kafka: {
    brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
    clientId: process.env.KAFKA_CLIENT_ID || 'log-consumer',
    groupId: process.env.KAFKA_GROUP_ID || 'log-consumer-group',
    topic: process.env.KAFKA_TOPIC || 'logs-topic',
  },

  elasticsearch: {
    node: process.env.ELASTICSEARCH_NODE || 'http://localhost:9200',
    index: process.env.ELASTICSEARCH_INDEX || 'logs',
  },

  consumer: {
    batchSize: Number(process.env.CONSUMER_BATCH_SIZE) || 200,
  },

  bulk: {
    retries: Number(process.env.BULK_RETRY_ATTEMPTS) || 5,
    retryDelayMs: Number(process.env.BULK_RETRY_BASE_DELAY_MS) || 500,
  },
};