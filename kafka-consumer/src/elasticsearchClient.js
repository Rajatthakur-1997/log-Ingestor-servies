import { getLogsIndexBody } from './indexMappings.js';

// create index if not exists
export async function ensureLogsIndex(client, indexName) {
  const exists = await client.indices.exists({ index: indexName });

  if (!exists) {
    await client.indices.create({
      index: indexName,
      ...getLogsIndexBody(),
    });
  }
}

// sleep helper
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// bulk insert with retry
export async function bulkIndex(client, operations, cfg) {
  let error;

  for (let i = 0; i < cfg.retries; i++) {
    try {
      const res = await client.bulk({
        // Makes documents visible to /search immediately after bulk (dev-friendly).
        refresh: 'wait_for',
        operations,
      });

      if (res.errors) {
        throw new Error('Bulk indexing failed');
      }

      return res;
    } catch (err) {
      error = err;

      const wait = cfg.retryDelayMs * 2 ** i;
      console.log(`Retry ${i + 1} after ${wait}ms`);

      await sleep(wait);
    }
  }

  throw error;
}