import express from 'express';
import { config } from './config.js';
import { createBatchedProducer } from './batchedProducer.js';
import { validateLog } from './schemas/logSchema.js';

const producer = createBatchedProducer(config.kafka);

const app = express();
app.use(express.json());

// health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// ingest logs
app.post('/logs', async (req, res) => {
  const result = validateLog(req.body);

  if (!result.success) {
    return res.status(400).json({
      error: 'Invalid log',
    });
  }

  try {
    await producer.enqueue(result.data);
    res.status(202).json({ accepted: true });
  } catch (err) {
    console.error(err);
    if (err.code === 'QUEUE_FULL') {
      return res.status(503).json({ error: 'Ingest queue full' });
    }
    res.status(500).json({ error: 'Failed to queue log' });
  }
});

// Bind all interfaces so Docker port publishing works reliably from the host.
app.listen(config.port, '0.0.0.0', async () => {
  await producer.connect();
  console.log(`log-ingestor running on port ${config.port}`);
});