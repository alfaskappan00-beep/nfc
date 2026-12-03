import { z } from 'zod';

// Zod strips review objects, reviewer fields, and comments from the response.
export const reviewAggregateSchema = z.object({
  totalReviewCount: z.number().int().nonnegative(),
  averageRating: z.number().min(1).max(5).nullable().optional()
});
