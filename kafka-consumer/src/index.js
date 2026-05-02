import { Client } from '@elastic/elasticsearch';
import { config } from './config.js';
import { ensureLogsIndex } from './elasticsearchClient.js';
import { createLogConsumer } from './consumer.js';

// Elasticsearch client
const esClient = new Client({
  node: config.elasticsearch.node,
});

const consumer = createLogConsumer(config.kafka);

async function start() {
  await ensureLogsIndex(esClient, config.elasticsearch.index);
  console.log('Elasticsearch ready');

  await consumer.start(
    esClient,
    config.elasticsearch,
    config.bulk,
    config.consumer
  );

  console.log('Kafka consumer started');
}

start().catch((err) => {
  console.error('Error:', err);
});