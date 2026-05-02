# Samples for demos & interviews

## Contents

| Path | Purpose |
|------|---------|
| [`demo-interview.sh`](demo-interview.sh) | One script: health checks → ingest several logs → search examples |
| [`payloads/valid-log.json`](payloads/valid-log.json) | Canonical valid document (matches API schema) |
| [`payloads/batch-ingest.json`](payloads/batch-ingest.json) | Newline-delimited JSON for bulk manual testing (see script for single-doc curls) |
| [`payloads/invalid-missing-fields.json`](payloads/invalid-missing-fields.json) | **Invalid** — missing required fields (validation demo) |
| [`payloads/invalid-bad-timestamp.json`](payloads/invalid-bad-timestamp.json) | **Invalid** — bad timestamp |

## Run the scripted demo

With the full stack up (ingestor `:3000`, query `:3001`):

```bash
cd /path/to/Test
chmod +x samples/demo-interview.sh
./samples/demo-interview.sh
```

Environment overrides:

```bash
INGEST_URL=http://localhost:3000 QUERY_URL=http://localhost:3001 ./samples/demo-interview.sh
```

If [`jq`](https://stedolan.github.io/jq/) is installed, JSON responses are pretty-printed; otherwise raw JSON is printed.

## Manual ingest from a file

```bash
curl -sS -X POST http://localhost:3000/logs \
  -H 'Content-Type: application/json' \
  -d @samples/payloads/valid-log.json
```

## Show validation failure

```bash
curl -sS -X POST http://localhost:3000/logs \
  -H 'Content-Type: application/json' \
  -d @samples/payloads/invalid-missing-fields.json
```

For the full narrative (architecture, trade-offs, code map), see [docs/INTERVIEWER_GUIDE.md](../docs/INTERVIEWER_GUIDE.md).
