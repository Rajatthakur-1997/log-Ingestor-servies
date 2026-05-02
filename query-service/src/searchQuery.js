// Turn URL query params into elasticsearch json body

export function buildSearchBody(params, searchOpts) {
  const mustParts = [];
  const filterParts = [];

  let pageSize = searchOpts.defaultSize;
  if (params.size) {
    const parsed = parseInt(params.size, 10);
    if (!isNaN(parsed)) {
      if (parsed < 1) pageSize = 1;
      else if (parsed > searchOpts.maxSize) pageSize = searchOpts.maxSize;
      else pageSize = parsed;
    }
  }

  if (params.message) {
    mustParts.push({
      match: {
        message: {
          query: params.message,
          operator: 'and',
        },
      },
    });
  }

  if (params.messageRegex) {
    filterParts.push({
      regexp: {
        'message.keyword': {
          value: params.messageRegex,
          case_insensitive: true,
        },
      },
    });
  }

  if (params.level) {
    filterParts.push({ term: { level: params.level } });
  }
  if (params.resourceId) {
    filterParts.push({ term: { resourceId: params.resourceId } });
  }
  if (params.traceId) {
    filterParts.push({ term: { traceId: params.traceId } });
  }
  if (params.spanId) {
    filterParts.push({ term: { spanId: params.spanId } });
  }
  if (params.commit) {
    filterParts.push({ term: { commit: params.commit } });
  }
  if (params.parentResourceId) {
    filterParts.push({
      term: { 'metadata.parentResourceId': params.parentResourceId },
    });
  }

  const timeRange = {};
  if (params.start) timeRange.gte = params.start;
  if (params.end) timeRange.lte = params.end;
  if (Object.keys(timeRange).length > 0) {
    filterParts.push({ range: { timestamp: timeRange } });
  }

  const boolQuery = {};
  if (mustParts.length > 0) {
    boolQuery.must = mustParts;
  }
  if (filterParts.length > 0) {
    boolQuery.filter = filterParts;
  }

  let queryPart;
  if (Object.keys(boolQuery).length === 0) {
    queryPart = { match_all: {} };
  } else {
    queryPart = { bool: boolQuery };
  }

  return {
    size: pageSize,
    // only timestamp — ES 8+ blocks sorting by _id unless you enable a rare cluster setting
    sort: [{ timestamp: { order: 'desc' } }],
    query: queryPart,
  };
}

// express gives query values sometimes as array if duplicate keys — take first string
export function normalizeQuery(expressQuery) {
  const result = {};
  const keys = Object.keys(expressQuery ?? {});

  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    let val = expressQuery[key];

    if (val === undefined || val === '') {
      continue;
    }
    if (Array.isArray(val)) {
      val = val[0];
    }
    result[key] = val;
  }

  return result;
}

// Merge URL query with optional body (Postman/curl often send GET + urlencoded body).
// Same key in both: query string wins.
export function collectSearchParams(req) {
  const fromQuery = normalizeQuery(req.query);
  const rawBody = req.body;
  const fromBody =
    rawBody != null && typeof rawBody === 'object' && !Array.isArray(rawBody)
      ? normalizeQuery(rawBody)
      : {};
  return { ...fromBody, ...fromQuery };
}
