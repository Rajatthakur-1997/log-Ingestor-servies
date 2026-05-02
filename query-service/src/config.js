import dotenv from 'dotenv';

dotenv.config();

function readPositiveNumber(envValue, defaultValue) {
  const num = Number(envValue);
  if (Number.isFinite(num) && num > 0) {
    return num;
  }
  return defaultValue;
}

export const config = {
  port: readPositiveNumber(process.env.PORT, 3001),
  elasticsearch: {
    node: process.env.ELASTICSEARCH_NODE || 'http://localhost:9200',
    index: process.env.ELASTICSEARCH_INDEX || 'logs',
  },
  search: {
    defaultSize: readPositiveNumber(process.env.SEARCH_DEFAULT_SIZE, 50),
    maxSize: readPositiveNumber(process.env.SEARCH_MAX_SIZE, 500),
  },
};
