import { z } from 'zod';
export const logSchema = z.object({
  level: z.string(),
  message: z.string(),
  resourceId: z.string(),
  timestamp: z.string(),
  traceId: z.string(),
  spanId: z.string(),
  commit: z.string(),
  metadata: z.object({
    parentResourceId: z.string().optional(),
  }).optional(),
});

// validate function
export function validateLog(data) {
  return logSchema.safeParse(data);
}