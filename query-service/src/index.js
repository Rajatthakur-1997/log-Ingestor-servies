import express from 'express';
import { Client } from '@elastic/elasticsearch';
import { config } from './config.js';
import { buildSearchBody, collectSearchParams } from './searchQuery.js';

const client = new Client({
  node: config.elasticsearch.node,
});

const app = express();
app.use(express.json({ limit: '32kb' }));
app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'query-service' });
});

// Search API
app.get('/search', async (req, res) => {
  try {
    const params = collectSearchParams(req);
    const body = buildSearchBody(params, config.search);

    const result = await client.search({
      index: config.elasticsearch.index,
      ignore_unavailable: true,
      allow_no_indices: true,
      ...body,
    });

    const rawHits = result.hits?.hits ?? [];
    const hits = rawHits.map((h) => ({
      id: h._id,
      score: h._score,
      source: h._source,
    }));

    res.json({
      took: result.took,
      total: result.hits.total,
      hits,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: 'Search failed',
    });
  }
});

// Bind all interfaces so Docker port publishing works reliably from the host.
app.listen(config.port, '0.0.0.0', () => {
  console.log(`query-service running on port ${config.port}`);
});