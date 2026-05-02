# Log ingestion and query stack

Node.js services use **Apache Kafka** to buffer log events and **Elasticsearch** for search.

**Interview / demo package**

- **[docs/RUN_AND_VALIDATE.md](docs/RUN_AND_VALIDATE.md)** — **run the stack + validate** (health, ingest, search, checklist, troubleshooting)  
- **[docs/INTERVIEWER_GUIDE.md](docs/INTERVIEWER_GUIDE.md)** — elevator pitch, architecture, code map, trade-offs, FAQ, 5‑minute demo outline  
- **[docs/CODE_SAMPLES.md](docs/CODE_SAMPLES.md)** — annotated excerpts (validation, search DSL, bulk retry, consumer batching)  
- **[samples/](samples/)** — JSON payloads + **`samples/demo-interview.sh`** (scripted walkthrough)

Architecture:

```mermaid
flowchart LR
  Client --> Ingestor[log-ingestor :3000]
  Ingestor --> Kafka[Kafka logs-topic]
  Kafka --> Consumer[kafka-consumer]
  Consumer --> ES[(Elasticsearch logs)]
  Browser --> Query[query-service :3001]
  Query --> ES
```

## Prerequisites

- Docker and Docker Compose **or** local Node.js 18+, Kafka, and Elasticsearch 8.
- For host-run Node apps, use `KAFKA_BROKERS=localhost:9092` and `ELASTICSEARCH_NODE=http://localhost:9200`.

## Run everything with Docker Compose

From the repository root:

```bash
docker compose up --build
```

**Detached mode:** if you use `-d`, wait until the HTTP apps answer before calling `/logs` or `/search`, otherwise you may see `connection reset` while Node is still starting:

```bash
docker compose up --build -d
until curl -sf http://localhost:3000/health >/dev/null && curl -sf http://localhost:3001/health >/dev/null; do sleep 2; done
```

This starts **Apache Kafka** (`apache/kafka` image, KRaft — no Zookeeper), Elasticsearch, **log-ingestor** (3000), **kafka-consumer**, and **query-service** (3001).

**Do not** run only `docker compose up query-service` if you need ingestion: that skips Kafka and **log-ingestor**, so **`curl localhost:3000` → `ECONNREFUSED`**. Either use the command above (full stack), or list every service you need, for example:

```bash
docker compose up --build kafka elasticsearch log-ingestor kafka-consumer query-service
```

Wait until Kafka and Elasticsearch health checks pass (first start can take 1–2 minutes). Then ingest logs and search.

### Run Node services locally (infrastructure in Docker)

```bash
docker compose up kafka elasticsearch
```

Copy each service `.env.example` to `.env` or export variables, then in separate terminals:

```bash
cd log-ingestor && npm install && npm start
cd kafka-consumer && npm install && npm start
cd query-service && npm install && npm start
```

## Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| **log-ingestor** | | |
| `PORT` | `3000` | HTTP port |
| `KAFKA_BROKERS` | `localhost:9092` | Comma-separated brokers |
| `KAFKA_TOPIC` | `logs-topic` | Topic name |
| `KAFKA_PRODUCER_BATCH_SIZE` | `100` | Flush when queue reaches this size |
| `KAFKA_PRODUCER_FLUSH_INTERVAL_MS` | `250` | Max time before flush |
| `KAFKA_PRODUCER_MAX_QUEUE_SIZE` | `10000` | Backpressure threshold |
| **kafka-consumer** | | |
| `KAFKA_GROUP_ID` | `log-consumer-group` | Consumer group |
| `CONSUMER_BATCH_SIZE` | `200` | Kafka messages indexed together per bulk |
| `BULK_RETRY_ATTEMPTS` | `5` | Bulk retries |
| `BULK_RETRY_BASE_DELAY_MS` | `500` | First retry wait (then doubles) |
| **query-service** | | |
| `PORT` | `3001` | HTTP port |
| `SEARCH_DEFAULT_SIZE` | `50` | Default page size |
| `SEARCH_MAX_SIZE` | `500` | Cap for `size` query param |

## Elasticsearch index `logs`

Created automatically by **kafka-consumer** on startup with mappings:

- `level`, `resourceId`, `traceId`, `spanId`, `commit`: `keyword`
- `message`: `text` with `message.keyword` for regexp filters (terms longer than ~32KB are not indexed on the keyword subfield)
- `timestamp`: `date`
- `metadata.parentResourceId`: `keyword`

## Sample `curl` requests

### Ingest a log (202 Accepted)

```bash
curl -sS -X POST http://localhost:3000/logs \
  -H 'Content-Type: application/json' \
  -d '{
    "level": "error",
    "message": "Failed to connect to DB",
    "resourceId": "server-1234",
    "timestamp": "2023-09-15T08:00:00Z",
    "traceId": "abc-xyz-123",
    "spanId": "span-456",
    "commit": "5e5342f",
    "metadata": { "parentResourceId": "server-0987" }
  }'
```

### Combined search (full-text + filters)

```bash
curl -sS "http://localhost:3001/search?level=error&message=Failed&resourceId=server-1234"
```

### Time range

```bash
curl -sS "http://localhost:3001/search?start=2023-09-01T00:00:00Z&end=2023-12-31T23:59:59Z"
```

### Regexp on `message.keyword` (bonus)

Uses Elasticsearch regexp syntax (not PCRE). Example: messages containing `Failed` then any chars then `DB`:

```bash
curl -sS --get "http://localhost:3001/search" \
  --data-urlencode "messageRegex=Failed.*DB"
```

### Health checks

```bash
curl -sS http://localhost:3000/health
curl -sS http://localhost:3001/health
```

## Operational notes

- **zsh:** Do not paste instruction lines that start with `#` into an interactive shell unless `setopt interactivecomments` is enabled; otherwise zsh tries to run a command named `#`. Prefer `echo '…'` or the `until curl … health` loop above instead of `# wait …` comments.
- Ingestion returns **202** after the log is queued; Kafka + bulk indexing are asynchronous. Allow a short delay before querying new documents (Elasticsearch near-real-time refresh).
- If the ingest queue exceeds `KAFKA_PRODUCER_MAX_QUEUE_SIZE`, the API responds **503**.
- Bulk indexing failures are retried with exponential backoff; persistent failures surface in consumer logs.
