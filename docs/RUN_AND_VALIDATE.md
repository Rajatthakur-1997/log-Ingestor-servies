# Run & validate — step-by-step

This guide walks you through **starting** the stack and **checking** that ingest → Kafka → Elasticsearch → search works end-to-end.

**Quick Hindi summary:** Pehle Docker ya Node services chalao, phir health → POST log → thodi der wait → search se verify karo.

---

## What “healthy” means

| Step | Check |
|------|--------|
| 1 | Kafka and Elasticsearch containers are up (or local brokers/ES running). |
| 2 | `log-ingestor` answers `GET /health` on port **3000**. |
| 3 | `query-service` answers `GET /health` on port **3001**. |
| 4 | `POST /logs` returns **202** and a log shows up in `GET /search` after a short wait. |

---

## Option A — Full stack (Docker Compose)

**From repo root** (`/path/to/Test`):

```bash
cd /path/to/Test
docker compose up --build
```

If you prefer **detached** mode (`-d`), **do not** `curl` ports 3000/3001 until both health checks return 200 — early requests often fail with **connection reset**.

```bash
docker compose up --build -d
until curl -sf http://localhost:3000/health >/dev/null && curl -sf http://localhost:3001/health >/dev/null; do sleep 2; done
```

1. Wait until you see logs from **log-ingestor**, **kafka-consumer**, and **query-service** (first start often **1–2 minutes** while Kafka/ES become healthy).
2. If a service exits, check the log line just above the exit (port in use, out of memory, etc.).

**Default URLs (from your machine):**

- Ingest: `http://localhost:3000`
- Search: `http://localhost:3001`
- Elasticsearch: `http://localhost:9200`
- Kafka (host): `localhost:9092`

---

## Option B — Infra in Docker, Node apps on host

**Terminal 1 — only infrastructure:**

```bash
cd /path/to/Test
docker compose up kafka elasticsearch
```

**Terminals 2–4 — one per service** (Node 18+):

```bash
cd log-ingestor && npm install && npm start
cd kafka-consumer && npm install && npm start
cd query-service && npm install && npm start
```

Use default env: `KAFKA_BROKERS=localhost:9092`, `ELASTICSEARCH_NODE=http://localhost:9200` (already the defaults in code / `.env.example`).

---

## Validation steps (run in order)

### 1) Health checks

```bash
curl -sS http://localhost:3000/health
curl -sS http://localhost:3001/health
```

**Expected:** JSON with `status: "ok"` (or similar) and HTTP **200**.  
**If it fails:** Confirm ports 3000/3001 are free; confirm containers or `npm start` are running.

---

### 2) Ingest one log

```bash
curl -sS -w "\nHTTP_CODE:%{http_code}\n" -X POST http://localhost:3000/logs \
  -H "Content-Type: application/json" \
  -d '{
    "level": "error",
    "message": "Failed to connect to DB",
    "resourceId": "server-1234",
    "timestamp": "2023-09-15T08:00:00Z",
    "traceId": "validate-trace-1",
    "spanId": "span-456",
    "commit": "5e5342f",
    "metadata": { "parentResourceId": "server-0987" }
  }'
```

**Expected:** Body like `{"accepted":true}` and **HTTP 202**.  
**If 400:** JSON shape is wrong (see `log-ingestor/src/schemas/logSchema.js`).  
**If 503:** Ingest queue full — reduce load or increase `KAFKA_PRODUCER_MAX_QUEUE_SIZE` (see README).

---

### 3) Wait for pipeline (important)

Kafka → consumer → Elasticsearch is **asynchronous**. Wait **5–15 seconds** before search the first time.

```bash
sleep 8
```

---

### 4) Search (query service)

```bash
curl -sS "http://localhost:3001/search?traceId=validate-trace-1"
```

**Expected:** JSON with `hits` array containing at least **one** hit whose `source.traceId` is `validate-trace-1`.

Combined filters:

```bash
curl -sS "http://localhost:3001/search?level=error&message=Failed&resourceId=server-1234"
```

**If `hits` is empty:**

- Wait longer and retry (ES refresh is near–real-time).
- Confirm **kafka-consumer** logs show no repeated bulk errors.
- Check index exists:  
  `curl -sS http://localhost:9200/logs/_count`

---

### 5) Validation failure (optional negative test)

Should return **400**, not 202:

```bash
curl -sS -w "\nHTTP_CODE:%{http_code}\n" -X POST http://localhost:3000/logs \
  -H "Content-Type: application/json" \
  -d '{"level":"error","message":"missing fields"}'
```

---

### 6) Scripted demo (optional)

Uses sample payloads and several searches:

```bash
chmod +x samples/demo-interview.sh
./samples/demo-interview.sh
```

Requires `curl`; install [`jq`](https://stedolan.github.io/jq/) for pretty JSON (script works without it).

---

## Checklist (copy/paste)

```
[ ] docker compose up --build (or infra + 3x npm start)
[ ] curl localhost:3000/health → 200
[ ] curl localhost:3001/health → 200
[ ] POST /logs → 202
[ ] sleep 8+
[ ] GET /search?traceId=... → at least 1 hit
[ ] (optional) bad POST → 400
```

---

## Elasticsearch quick checks

```bash
# Cluster health (yellow on single node is OK)
curl -sS http://localhost:9200/_cluster/health?pretty

# Document count in logs index
curl -sS http://localhost:9200/logs/_count?pretty
```

Index **`logs`** is created automatically when **kafka-consumer** starts (if it does not exist).

---

## Common issues

| Symptom | What to try |
|--------|--------------|
| `ECONNREFUSED 127.0.0.1:3000` | You probably started **only** `query-service` (`docker compose up query-service`). That does **not** start **log-ingestor**. Run **`docker compose up --build`** with **no** service name, or include **`log-ingestor`** (and **kafka**) explicitly — see README. |
| Cannot connect to 3000/3001 | Services not started or wrong host/port. |
| `Recv failure: Connection reset by peer` on 3001 (or 3000) | Service still booting after `docker compose up -d`. Run the `until curl … /health` loop above, or `docker compose ps` until **log-ingestor** and **query-service** are **healthy**. |
| zsh: `command not found: #` | A line starting with `#` was pasted as a command. In zsh, `#` is not always a comment interactively; remove that line or run `setopt interactivecomments`. |
| 202 but search always empty | Consumer crashed; check consumer logs. Wrong `ELASTICSEARCH_NODE` in Docker vs host. |
| Kafka connection errors from Node on host | Use `localhost:9092`; ensure `docker compose` Kafka is healthy. |
| Docker build fails | Often disk permission under `~/.docker`; run `docker compose build` on your machine outside sandbox tools. |

---

## Related

- Main operator README: [README.md](../README.md)
- Interview walkthrough: [INTERVIEWER_GUIDE.md](./INTERVIEWER_GUIDE.md)
- Sample payloads & script: [samples/README.md](../samples/README.md)
