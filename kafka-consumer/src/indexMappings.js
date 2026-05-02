export function getLogsIndexBody() {
  return {
    settings: {
      number_of_shards: 1,
      number_of_replicas: 0,
    },

    mappings: {
      properties: {
        level: { type: 'keyword' },
        message: { type: 'text' },

        resourceId: { type: 'keyword' },
        timestamp: { type: 'date' },

        traceId: { type: 'keyword' },
        spanId: { type: 'keyword' },
        commit: { type: 'keyword' },

        metadata: {
          properties: {
            parentResourceId: { type: 'keyword' },
          },
        },
      },
    },
  };
}