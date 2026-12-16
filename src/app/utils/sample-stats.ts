import { FEEDBACK_FELT, HEARD_FROM, HOPE, SESSION_LENGTH, SESSIONS_PER_WEEK, TRAINING_TYPE, WHY_REASON } from "@/app/utils/sample-options";
import type { SampleBatch, SampleRequest, SampleRequestStatus } from "@/db/schema";
import { type IReviewRow, type IReviewSummary, summarizeReviews } from "@/services/sample-review.service";

/** Everything the statistics page counts from: non-test shipped requests, every batch, every review. */
export interface IStatsInput {
  batches: SampleBatch[];
  requests: SampleRequest[];
  reviews: IReviewRow[];
}

/** People at each step. `holdingNow` counts boxes still held unpaid, not people. */
export interface IFunnel {
  people: number;
  paid: number;
  shipped: number;
  delivered: number;
  checkedIn: number;
  didNotPay: number;
  /** A failed payment start, a rejected transfer or a founder cancel: in "sent the form" but no other step. */
  cancelled: number;
  holdingNow: number;
}

export type PayBucket = "under_5" | "from_5_to_15" | "from_15_to_30" | "from_30_to_60" | "from_1_to_6_h" | "from_6_to_24_h" | "over_24_h";

/** Minutes from sending the form to a paid order, for the paid people in scope. */
export interface ITimeToPay {
  paid: number;
  buckets: { key: PayBucket; count: number }[];
  /** Paid within 60 minutes: the first four buckets. */
  withinHour: number;
  medianMinutes: number | null;
  /** A bank transfer's paid time is when a founder confirmed it, so the card says so. */
  hasBankTransfer: boolean;
}

export type LedgerState = "open" | "holding" | "paid" | "shipped" | "delivered" | "checked_in";

/** One square of a batch's box grid. Open boxes have no request. */
export interface ILedgerBox {
  requestId: string | null;
  boxNumber: number | null;
  state: LedgerState;
}

/** Time-to-pay buckets in order; a value goes in the first that fits. The hour bucket ends at 60 inclusive. */
const PAY_BUCKETS: { key: PayBucket; fits: (minutes: number) => boolean }[] = [
  { key: "under_5", fits: (minutes) => minutes < 5 },
  { key: "from_5_to_15", fits: (minutes) => minutes < 15 },
  { key: "from_15_to_30", fits: (minutes) => minutes < 30 },
  { key: "from_30_to_60", fits: (minutes) => minutes <= 60 },
  { key: "from_1_to_6_h", fits: (minutes) => minutes <= 360 },
  { key: "from_6_to_24_h", fits: (minutes) => minutes <= 1440 },
  { key: "over_24_h", fits: () => true },
];

export const PAY_BUCKET_WITHIN_HOUR: ReadonlySet<PayBucket> = new Set(["under_5", "from_5_to_15", "from_15_to_30", "from_30_to_60"]);

/** How far a request got; a person is counted at their furthest row. */
const STATUS_RANK: Record<SampleRequestStatus, number> = {
  cancelled: 0,
  expired: 1,
  pending_payment: 2,
  awaiting_confirmation: 3,
  paid: 4,
  shipped: 5,
  delivered: 6,
};

const PAID: ReadonlySet<SampleRequestStatus> = new Set(["paid", "shipped", "delivered"]);
const SHIPPED: ReadonlySet<SampleRequestStatus> = new Set(["shipped", "delivered"]);
const HOLDING: ReadonlySet<SampleRequestStatus> = new Set(["pending_payment", "awaiting_confirmation"]);
const CLAIMING: ReadonlySet<SampleRequestStatus> = new Set([...HOLDING, ...PAID]);

const MS_PER_MINUTE = 60_000;

export function isPaid(request: SampleRequest): boolean {
  return PAID.has(request.status);
}

/** One row per person (email, any case): the furthest along, the newest on a tie. */
export function keepPeople(requests: SampleRequest[]): SampleRequest[] {
  const kept = new Map<string, SampleRequest>();
  for (const request of requests) {
    const key = request.email.trim().toLowerCase();
    const current = kept.get(key);
    const isFurther = current === undefined
      || STATUS_RANK[request.status] > STATUS_RANK[current.status]
      || (STATUS_RANK[request.status] === STATUS_RANK[current.status] && request.createdAt > current.createdAt);
    if (isFurther) kept.set(key, request);
  }

  return [...kept.values()];
}

/** People at each step from the form to a check-in. A reviewed box counts as delivered: reviews can beat Biteship's delivered event. */
export function buildFunnel(requests: SampleRequest[], reviewedIds: ReadonlySet<string>): IFunnel {
  const people = keepPeople(requests);
  const isReviewed = (request: SampleRequest) => reviewedIds.has(request.id);

  return {
    people: people.length,
    paid: people.filter(isPaid).length,
    shipped: people.filter((request) => SHIPPED.has(request.status) || isReviewed(request)).length,
    delivered: people.filter((request) => request.status === "delivered" || isReviewed(request)).length,
    checkedIn: people.filter(isReviewed).length,
    didNotPay: people.filter((request) => request.status === "expired").length,
    cancelled: people.filter((request) => request.status === "cancelled").length,
    holdingNow: requests.filter((request) => HOLDING.has(request.status)).length,
  };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 1 ? (sorted[middle] ?? null) : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/** Time to pay for the given people (already one row each). A paid row without a paid time counts as paid only. */
export function buildTimeToPay(people: SampleRequest[]): ITimeToPay {
  const paid = people.filter(isPaid);
  const minutes = paid.flatMap((request) => (request.paidAt === null ? [] : [(request.paidAt.getTime() - request.createdAt.getTime()) / MS_PER_MINUTE]));
  const counts = new Map<PayBucket, number>(PAY_BUCKETS.map(({ key }) => [key, 0]));
  for (const value of minutes) {
    const bucket = PAY_BUCKETS.find(({ fits }) => fits(value));
    if (bucket !== undefined) counts.set(bucket.key, (counts.get(bucket.key) ?? 0) + 1);
  }

  return {
    paid: paid.length,
    buckets: PAY_BUCKETS.map(({ key }) => ({ key, count: counts.get(key) ?? 0 })),
    withinHour: minutes.filter((value) => value <= 60).length,
    medianMinutes: median(minutes),
    hasBankTransfer: paid.some((request) => request.paymentCode !== null),
  };
}

function ledgerState(request: SampleRequest, reviewedIds: ReadonlySet<string>): LedgerState {
  if (reviewedIds.has(request.id)) return "checked_in";
  if (request.status === "delivered") return "delivered";
  if (request.status === "shipped") return "shipped";
  if (request.status === "paid") return "paid";

  return "holding";
}

/** A batch's boxes: claimed ones in box order, then open boxes up to capacity (none once capacity is below the claimed count). */
export function buildLedger(batch: SampleBatch, requests: SampleRequest[], reviewedIds: ReadonlySet<string>): ILedgerBox[] {
  const claimed = requests
    .filter((request) => request.batchId === batch.id && !request.isTest && CLAIMING.has(request.status))
    .sort((a, b) => (a.boxNumber ?? 0) - (b.boxNumber ?? 0))
    .map((request): ILedgerBox => ({ requestId: request.id, boxNumber: request.boxNumber, state: ledgerState(request, reviewedIds) }));
  const open = Array.from({ length: Math.max(0, batch.capacity - claimed.length) }, (): ILedgerBox => ({ requestId: null, boxNumber: null, state: "open" }));

  return [...claimed, ...open];
}

/** How many people picked one answer. Keys are option keys, or city names for cities. */
export interface ICount {
  key: string;
  count: number;
}

/** One question's answers: `answered` is the base every share uses. */
export interface IAnswers {
  answered: number;
  counts: ICount[];
}

/** Hoped for (from the form) next to felt (from reviews), each with its own base. */
export interface IHopedFelt {
  hopedAnswered: number;
  feltAnswered: number;
  rows: { key: string; hoped: number; felt: number }[];
}

/** Free text grouped by its words: `answered` people wrote something; each group shows the first spelling seen. */
export interface ITextAnswers {
  answered: number;
  groups: { text: string; count: number }[];
}

/** The free text behind each "Other", plus the optional club answer. */
export interface IWrittenAnswers {
  training: ITextAnswers;
  why: ITextAnswers;
  heardFrom: ITextAnswers;
  hopes: ITextAnswers;
  felt: ITextAnswers;
  clubs: ITextAnswers;
}

/** Groups free text that matches after trimming, collapsing spaces and ignoring case. Most common first, then by text. */
export function groupText(values: (string | null)[]): ITextAnswers {
  const groups = new Map<string, { text: string; count: number }>();
  let answered = 0;
  for (const value of values) {
    const text = (value ?? "").trim().replace(/\s+/g, " ");
    if (text === "") continue;
    answered += 1;
    const key = text.toLowerCase();
    const group = groups.get(key);
    if (group === undefined) groups.set(key, { text, count: 1 });
    else group.count += 1;
  }

  return { answered, groups: [...groups.values()].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, undefined, { sensitivity: "base" })) };
}

/** Everything one scope (a batch, or all batches) shows. */
export interface IScopeStats {
  funnel: IFunnel;
  timeToPay: ITimeToPay;
  training: IAnswers;
  sessionsPerWeek: IAnswers;
  sessionLength: IAnswers;
  cities: IAnswers;
  why: IAnswers;
  heardFrom: IAnswers;
  hopedFelt: IHopedFelt;
  ratings: IReviewSummary;
  written: IWrittenAnswers;
}

/** One line of the batch comparison table. */
export interface IBatchRow {
  batch: SampleBatch;
  funnel: IFunnel;
  paidWithinHour: number;
  averageStars: number | null;
}

/** The key of the row that sums every city outside the top five. */
export const OTHER_CITIES = "other_cities";

const TOP_CITIES = 5;
/** The hopes the review asks about again, in form order. "Other" is free text on both sides, so it never pairs. */
const SHARED_HOPES = HOPE.filter((key) => key !== "other" && (FEEDBACK_FELT as readonly string[]).includes(key));

/** Most picked first, ties in option order, "other" last. */
function byCount(counts: ICount[]): ICount[] {
  return [...counts].sort((a, b) => Number(a.key === "other") - Number(b.key === "other") || b.count - a.count);
}

function countAnswers(people: SampleRequest[], pick: (request: SampleRequest) => readonly string[] | null, options: readonly string[], order: "count" | "options"): IAnswers {
  const answers = people.map(pick).filter((picked): picked is readonly string[] => picked !== null && picked.length > 0);
  const tally = new Map<string, number>(options.map((key) => [key, 0]));
  for (const picked of answers) for (const key of new Set(picked)) if (tally.has(key)) tally.set(key, (tally.get(key) ?? 0) + 1);
  const counts = options.map((key) => ({ key, count: tally.get(key) ?? 0 }));

  return { answered: answers.length, counts: order === "count" ? byCount(counts) : counts };
}

function countCities(people: SampleRequest[]): IAnswers {
  const cities = people.flatMap((request) => (request.city === null || request.city.trim() === "" ? [] : [request.city.trim()]));
  const tally = new Map<string, number>();
  for (const city of cities) tally.set(city, (tally.get(city) ?? 0) + 1);
  const sorted = [...tally].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  const rest = sorted.slice(TOP_CITIES).reduce((total, city) => total + city.count, 0);

  return { answered: cities.length, counts: rest === 0 ? sorted : [...sorted.slice(0, TOP_CITIES), { key: OTHER_CITIES, count: rest }] };
}

const single = (value: string | null): readonly string[] | null => (value === null ? null : [value]);

/** One scope's numbers: a batch, or every batch when `batchId` is null. Test and seeded requests never count. */
export function buildScopeStats(input: IStatsInput, batchId: string | null): IScopeStats {
  const scope = input.requests.filter((request) => !request.isTest && request.source === "shipped" && (batchId === null || request.batchId === batchId));
  const scopeIds = new Set(scope.map((request) => request.id));
  const reviews = input.reviews.filter((reviewRow) => reviewRow.requestId !== null && scopeIds.has(reviewRow.requestId));
  const reviewedIds = new Set(reviews.flatMap((reviewRow) => (reviewRow.requestId === null ? [] : [reviewRow.requestId])));
  const people = keepPeople(scope);
  const ratings = summarizeReviews(reviews);
  const hopes = countAnswers(people, (request) => request.hopes, SHARED_HOPES, "options");

  return {
    funnel: buildFunnel(scope, reviewedIds),
    timeToPay: buildTimeToPay(people),
    training: countAnswers(people, (request) => request.trainingTypes, TRAINING_TYPE, "count"),
    sessionsPerWeek: countAnswers(people, (request) => single(request.sessionsPerWeek), SESSIONS_PER_WEEK, "options"),
    sessionLength: countAnswers(people, (request) => single(request.sessionLength), SESSION_LENGTH, "options"),
    cities: countCities(people),
    why: countAnswers(people, (request) => request.whyReasons, WHY_REASON, "count"),
    heardFrom: countAnswers(people, (request) => single(request.heardFrom), HEARD_FROM, "count"),
    hopedFelt: {
      hopedAnswered: hopes.answered,
      feltAnswered: ratings.feltAnswered,
      rows: hopes.counts.map(({ key, count }) => ({ key, hoped: count, felt: ratings.felt[key as keyof typeof ratings.felt] ?? 0 })),
    },
    ratings,
    written: {
      training: groupText(people.map((request) => request.trainingOther)),
      why: groupText(people.map((request) => request.whyOther)),
      heardFrom: groupText(people.map((request) => request.heardFromOther)),
      hopes: groupText(people.map((request) => request.hopesOther)),
      felt: groupText(reviews.map((reviewRow) => reviewRow.feltOther)),
      clubs: groupText(people.map((request) => request.runClub)),
    },
  };
}

/** Batch numbers come from ids: `b02` is 2. */
function batchNumber(id: string): number {
  return Number(/^b(\d+)$/.exec(id)?.[1] ?? 0);
}

/** One comparison row per batch, newest first. */
export function buildBatchRows(input: IStatsInput): IBatchRow[] {
  return [...input.batches]
    .sort((a, b) => batchNumber(b.id) - batchNumber(a.id))
    .map((batch) => {
      const stats = buildScopeStats(input, batch.id);

      return { batch, funnel: stats.funnel, paidWithinHour: stats.timeToPay.withinHour, averageStars: stats.ratings.average };
    });
}
