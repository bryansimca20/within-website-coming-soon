import "server-only";

import { and, eq } from "drizzle-orm";

import type { IStatsInput } from "@/app/utils/sample-stats";
import type { SampleDatabase } from "@/db/database";
import { sampleBatches, sampleRequests } from "@/db/schema";

import { SampleRequestService } from "./sample-request.service";
import { SampleReviewService } from "./sample-review.service";

/** Loads what the statistics page counts. Volume is hundreds of rows, so the page filters in memory. */
export class SampleStatsService {
  /** Every batch, every real shipped request (lapsed holds expired first, as the requests page does) and every review. */
  static async load(db: SampleDatabase, now: Date): Promise<IStatsInput> {
    const batches = await db.select().from(sampleBatches);
    for (const batch of batches) await SampleRequestService.expireLapsedHolds(db, batch.id, now);
    const [requests, reviews] = await Promise.all([
      db.select().from(sampleRequests).where(and(eq(sampleRequests.isTest, false), eq(sampleRequests.source, "shipped"))),
      SampleReviewService.list(db),
    ]);

    return { batches, requests, reviews };
  }
}
