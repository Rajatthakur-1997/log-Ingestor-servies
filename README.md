From the repository root step 

step -1 docker compose up --build

curl for create log 

step -2 curl --location 'http://localhost:3000/logs' \
--header 'Content-Type: application/json' \
--data '{
  "level":"error",
  "message":"Failed to connect to DB",
  "resourceId":"server-1235",
  "timestamp":"2023-09-17T08:00:00Z",
  "traceId":"abc-xyz-125",
  "spanId":"span-459",
  "commit":"5e5343f",
  "metadata":{"parentResourceId":"server-0910"}
}'


get log detail curl 

step -3 curl --location 'http://localhost:3001/search?level=success'
