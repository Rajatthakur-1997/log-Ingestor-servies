# Interview guide — distributed log ingestion & search

This document is a **structured walkthrough** you can use in technical interviews or portfolio reviews. It explains **what** the system does, **why** it is shaped this way, and **where** to find the important code.

---

## Table of contents

1. [Elevator pitch (30 seconds)](#1-elevator-pitch-30-seconds)
2. [Problem statement](#2-problem-statement)
3. [High-level architecture](#3-high-level-architecture)
4. [Components & responsibilities](#4-components--responsibilities)
5. [End-to-end data flow](#5-end-to-end-data-flow)
6. [Code map (files to open live)](#6-code-map-files-to-open-live)
7. [Design decisions & trade-offs](#7-design-decisions--trade-offs)
8. [Elasticsearch index design](#8-elasticsearch-index-design)
9. [Failure modes & resilience](#9-failure-modes--resilience)
10. [How you would scale this](#10-how-you-would-scale-this)
11. [Demo script (5 minutes)](#11-demo-script-5-minutes)
12. [Likely interview questions](#12-likely-interview-questions)

---

## 1. Elevator pitch (30 seconds)

> “I built a **three-service** pipeline in Node.js: an **ingest API** validates structured logs and publishes them to **Kafka** in batches for throughput. A **consumer** reads the topic and **bulk-indexes** into **Elasticsearch** with retries. A separate **query API** exposes search with full-text match, filters, date ranges, and optional regexp. Kafka **decouples** spikes in ingest from indexing and search; Elasticsearch handles **ad hoc querying**. Everything is **configurable via environment variables** and can run under **Docker Compose**.”

---

## 2. Problem statement

**Goals**

- Accept high-volume structured logs over HTTP without blocking clients on indexing.
- Persist logs in a store optimized for **search** (filters + full-text), not just append-only files.
- Keep ingestion **available** under load by buffering (Kafka) and **batching** (producer + bulk API).

**Non-goals (current scope)**

- Strong ordering guarantees across all logs globally (Kafka preserves order **per partition** only).
- Exactly-once end-to-end semantics from HTTP to Elasticsearch (the stack uses idempotent producer + at-least-once consumer; duplicates are possible under retries — mitigations are discussed below).

---

## 3. High-level architecture

```mermaid
flowchart TB
  subgraph clients [Clients]
    HTTP[HTTP clients / scripts]
  end

  subgraph ingest [Ingest path]
    LI[log-ingestor :3000]
    K[(Kafka topic: logs-topic)]
    KC[kafka-consumer]
  end

  subgraph search [Query path]
    QS[query-service :3001]
  end

  subgraph storage [Storage]
    ES[(Elasticsearch index: logs)]
  end

  HTTP --> LI
  LI -->|batched produce| K
  K -->|consumer group| KC
  KC -->|bulk index + retry| ES
  HTTP --> QS
  QS --> ES
```

**Separation of concerns**

| Concern | Service |
|--------|---------|
| Validation + admission control + Kafka produce | `log-ingestor` |
| Stream processing + durable indexing | `kafka-consumer` |
| Read models / search DSL | `query-service` |

---

## 4. Components & responsibilities

### 4.1 `log-ingestor` (producer)

- **Express** HTTP server, port **3000** (configurable).
- **`POST /logs`**: validates JSON with **Zod**; returns **202 Accepted** after enqueue (not after Kafka commit — intentional for latency).
- **Batched publishing**: queue flushed by **batch size** or **time window** (`KAFKA_PRODUCER_BATCH_SIZE`, `KAFKA_PRODUCER_FLUSH_INTERVAL_MS`).
- **Backpressure**: bounded queue (`KAFKA_PRODUCER_MAX_QUEUE_SIZE`) → **503** when saturated.

**Code entry:** `log-ingestor/src/index.js`, `log-ingestor/src/batchedProducer.js`

### 4.2 `kafka-consumer`

- Subscribes to **`logs-topic`** with a **consumer group** (horizontal scale-out story).
- Parses JSON payloads; skips malformed messages (logged) so one bad message does not wedge the partition forever.
- Builds Elasticsearch **`bulk`** requests; **retries with exponential backoff** on failure.

**Code entry:** `kafka-consumer/src/index.js` → `kafka-consumer/src/consumer.js`, `kafka-consumer/src/elasticsearchClient.js`

### 4.3 `query-service`

- **Express** on port **3001**.
- **`GET /search`**: maps query string parameters to an Elasticsearch **`bool`** query (`must` for full-text, `filter` for exact/range).

**Code entry:** `query-service/src/index.js`, `query-service/src/searchQuery.js`

---

## 5. End-to-end data flow

1. Client **`POST /logs`** with a structured log document.
2. **Zod** validates shape and types (see `log-ingestor/src/schemas/logSchema.js`).
3. Document is **enqueued**; producer may **batch** multiple documents into one Kafka `send`.
4. Kafka stores records on the topic (durable, replicated in real clusters).
5. Consumer reads batches (`eachBatch` in KafkaJS), chunks again for Elasticsearch **`bulk`** sizing.
6. Documents appear in index **`logs`** (near-real-time refresh — allow ~1s before querying in demos).
7. **`GET /search`** builds ES query from URL params and returns hits.

---

## 6. Code map (files to open live)

Use this table during a screen-share.

| Topic | File |
|-------|------|
| Request validation | `log-ingestor/src/schemas/logSchema.js` |
| HTTP routes | `log-ingestor/src/index.js` |
| Producer batching / flush | `log-ingestor/src/batchedProducer.js` |
| Consumer loop + bulk chunking | `kafka-consumer/src/consumer.js` |
| Bulk retry helper | `kafka-consumer/src/elasticsearchClient.js` |
| Index settings & mappings | `kafka-consumer/src/indexMappings.js` |
| Search query construction | `query-service/src/searchQuery.js` |
| Search HTTP API | `query-service/src/index.js` |
| Docker topology | `docker-compose.yml` |

---

## 7. Design decisions & trade-offs

### Why Kafka between ingest and Elasticsearch?

- **Absorbs bursts**: writers (ingest) and readers/indexers (consumer) progress at different rates.
- **Replay**: new consumers can rebuild Elasticsearch from the topic (with caveats on compaction and retention).
- **Operational isolation**: Elasticsearch slowdown does not have to reject HTTP immediately — bounded queue still protects the ingest process.

### Why 202 Accepted on ingest?

- The API confirms **acceptance into the internal queue**, not “stored in Elasticsearch.”
- Alternative: synchronous indexing → simpler semantics but **higher latency** and **tighter coupling** to ES health.

### Why separate query service?

- **Independent scaling**: search CPU/memory patterns differ from ingestion.
- **Security boundary**: you can expose query tier on different auth/network policies later.

### Why bulk indexing?

- Amortizes HTTP overhead and improves throughput vs single-document index APIs.

---

## 8. Elasticsearch index design

Index **`logs`** is created by the consumer if missing (`ensureLogsIndex`).

- **`keyword`** fields for filters (`level`, ids, `commit`) — exact match, aggregations, sorting.
- **`text`** on **`message`** for full-text **`match`**.
- **`message.keyword`** multi-field for **`regexp`** / exact constraints (length limits apply — see mapping `ignore_above`).
- **`timestamp`** as **`date`** for ranges.

Mappings live in: `kafka-consumer/src/indexMappings.js`

---

## 9. Failure modes & resilience

| Scenario | Behavior |
|----------|----------|
| Elasticsearch temporarily down | Consumer **retries** bulk; Kafka **does not commit** offset until batch succeeds (at-least-once within configured retries). |
| Malformed JSON in Kafka | Message **skipped**, offset still committed after batch processing path (poison messages may need DLQ in production). |
| Ingest overload | **503** when internal queue exceeds max size. |
| Duplicate delivery / retries | Possible duplicate documents in ES — production mitigations: **`_id` from traceId+timestamp**, ES **`op_type=create`**, or dedupe pipeline. |

---

## 10. How you would scale this

**Horizontal**

- More **`log-ingestor`** instances behind a load balancer (stateless).
- More **Kafka partitions** + more consumer instances in the **same group** (parallelism bounded by partitions).
- Elasticsearch: add data nodes, shards, replicas; tune bulk thread pools.

**Vertical / tuning**

- Producer batch sizes, linger time, compression (gzip enabled).
- Consumer `CONSUMER_BATCH_SIZE`, ES bulk batch sizing, refresh interval for indexing vs search freshness.

**Observability (next steps)**

- Prometheus metrics (lag, queue depth, bulk failures), structured logs with **traceId** correlation, OpenTelemetry traces across services.

---

## 11. Demo script (5 minutes)

**Prerequisite:** stack running (`docker compose up --build` or infra + `npm start` per service).

From repo root:

```bash
chmod +x samples/demo-interview.sh
./samples/demo-interview.sh
```

Or step manually using payloads under `samples/payloads/` and the curls in `samples/README.md`.

**Talking points while demoing**

1. Show **`POST /logs`** returning **202** quickly under repeated sends.
2. Show **Kafka** decoupling (consumer logs / lag conceptually).
3. Run **`GET /search`** with combined filters — explain **`bool`** query mapping.
4. Mention **bulk + retry** in consumer when asked “what if ES is slow?”

---

## 12. Likely interview questions

**Q: Why not write directly from the ingestor to Elasticsearch?**  
A: Couples availability and latency to ES; loses a durable buffer for replay and burst absorption. Kafka is the shock absorber.

**Q: How do you avoid losing logs if the ingestor crashes after 202?**  
A: Today, accepted means queued in memory — a crash could lose not-yet-flushed items. Production: persist pending batch to disk/WAL, or use a write-ahead log, or only return 202 after `producer.send` resolves (trade latency).

**Q: How would you implement exactly-once?**  
A: End-to-end exactly-once is hard; pragmatic approaches: idempotent writes to ES with deterministic IDs, transactional outbox, or Kafka transactions + idempotent consumer processing.

**Q: How does search map HTTP params to Elasticsearch?**  
A: See `query-service/src/searchQuery.js` — `match` on `message`, `term` filters, `range` on `timestamp`, optional `regexp` on `message.keyword`.

**Q: How would you add authentication?**  
A: API gateway or middleware (JWT/API keys) on ingest + query; Kafka ACLs; Elasticsearch security plugin.

---

## Quick links

- Operator README: [README.md](../README.md)
- Runnable samples: [samples/README.md](../samples/README.md)
- Annotated code excerpts: [CODE_SAMPLES.md](./CODE_SAMPLES.md)
