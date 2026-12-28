import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Lifecycle of one sample request, from hold to delivered box. `awaiting_confirmation` is a bank transfer the
 * sampler reported: it holds the box until a founder confirms or rejects it, and never lapses on its own.
 */
export const sampleRequestStatusEnum = pgEnum("sample_request_status", [
  "pending_payment",
  "awaiting_confirmation",
  "paid",
  "shipped",
  "delivered",
  "expired",
  "cancelled",
]);

/** Payment attempt statuses, in Midtrans's words (Xendit sessions map onto them), plus `failure` for anything unexpected. */
export const samplePaymentStatusEnum = pgEnum("sample_payment_status", [
  "pending",
  "settlement",
  "expire",
  "cancel",
  "deny",
  "failure",
]);

/** A batch's public state, set by a founder in admin. */
export const sampleBatchPhaseEnum = pgEnum("sample_batch_phase", ["upcoming", "open", "closed"]);

/** How a batch's new requests pay the courier fee: Midtrans Snap, a Xendit QRIS page, or a bank transfer a founder confirms by hand. */
export const samplePaymentMethodEnum = pgEnum("sample_payment_method", ["midtrans", "bank_transfer", "xendit"]);

/** Which gateway one payment attempt went through. */
export const samplePaymentProviderEnum = pgEnum("sample_payment_provider", ["midtrans", "xendit"]);

/** How a request came in: the public form (shipped) or a founder seeding a sample by hand (in_person). */
export const sampleRequestSourceEnum = pgEnum("sample_request_source", ["shipped", "in_person"]);

/** Whether a review may be published: the sampler's choice, or `notice` for reviews written under the old share note. */
export const reviewShareConsentEnum = pgEnum("review_share_consent", ["yes", "no", "notice"]);

/** Who sent a stored webhook body. */
export const webhookProviderEnum = pgEnum("webhook_provider", ["midtrans", "biteship", "xendit"]);

/**
 * Where one waitlist member stands with the early access email. `sending` is claimed but not yet confirmed by Resend;
 * `refused` is an address Resend will not send to.
 */
export const earlyAccessRecipientStatusEnum = pgEnum("early_access_recipient_status", ["queued", "sending", "sent", "refused"]);

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

/** One limited sample batch: its size, whether it takes requests, and how long a hold lasts. */
export const sampleBatches = pgTable("sample_batches", {
  id: text("id").primaryKey(),
  label: text("label").notNull(),
  capacity: integer("capacity").notNull(),
  /** What `/sample` shows: coming soon, the request form (falls back to closed once full), or closed. */
  phase: sampleBatchPhaseEnum("phase").notNull().default("upcoming"),
  /** What a new claim in this batch pays with. Each request keeps its own method (a bank transfer has a `payment_code`). */
  paymentMethod: samplePaymentMethodEnum("payment_method").notNull().default("midtrans"),
  paymentWindowMinutes: integer("payment_window_minutes").notNull().default(1440),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
}, (table) => [
  // At most one batch takes requests, so /sample is never ambiguous about where a request goes.
  uniqueIndex("sample_batches_one_open").on(table.phase).where(sql`${table.phase} = 'open'`),
]);

/** One person's request for a box: profile, delivery details, attribution and lifecycle. */
export const sampleRequests = pgTable(
  "sample_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Null only for in-person requests (`source = in_person`), which belong to no batch or box.
    batchId: text("batch_id").references(() => sampleBatches.id),
    boxNumber: integer("box_number"),
    source: sampleRequestSourceEnum("source").notNull().default("shipped"),
    // Test orders are excluded from counts, exports and the Shopify draft path.
    isTest: boolean("is_test").notNull().default(false),
    accessToken: text("access_token").notNull().unique(),
    status: sampleRequestStatusEnum("status").notNull().default("pending_payment"),
    // Training profile. Closed sets are stored as option keys from sample-options.ts.
    trainingTypes: text("training_types").array(),
    trainingOther: text("training_other"),
    trainingPrimary: text("training_primary"),
    runClub: text("run_club"),
    sessionsPerWeek: text("sessions_per_week").notNull(),
    sessionLength: text("session_length").notNull(),
    heardFrom: text("heard_from"),
    heardFromOther: text("heard_from_other"),
    whyReasons: text("why_reasons").array(),
    whyOther: text("why_other"),
    hopes: text("hopes").array(),
    hopesOther: text("hopes_other"),
    // The form before 2026-10-22 asked these instead. Kept for its rows; no longer written.
    mainSport: text("main_sport"),
    mainSportOther: text("main_sport_other"),
    trainWhere: text("train_where"),
    hydrationGoal: text("hydration_goal"),
    hydrationGoalOther: text("hydration_goal_other"),
    // Contact.
    fullName: text("full_name").notNull(),
    firstName: text("first_name").notNull(),
    email: text("email").notNull(),
    whatsapp: text("whatsapp").notNull(),
    instagramHandle: text("instagram_handle").notNull(),
    // Delivery address, resolved through the Biteship area search. Null only for in-person requests (`source = in_person`).
    addressLine: text("address_line"),
    deliveryNote: text("delivery_note"),
    areaId: text("area_id"),
    areaName: text("area_name"),
    province: text("province"),
    city: text("city"),
    district: text("district"),
    postalCode: text("postal_code"),
    // The two checkboxes.
    willShare: boolean("will_share").notNull().default(false),
    // When they ticked "Email me when WITHIN launches"; null when they didn't.
    consentedAt: timestamptz("consented_at"),
    // Where the request came from.
    ref: text("ref"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    utmTerm: text("utm_term"),
    landingPath: text("landing_path"),
    // The courier the sampler chose and the fee they agreed to pay. Null only for in-person requests.
    courierCompany: text("courier_company"),
    courierType: text("courier_type"),
    courierServiceName: text("courier_service_name"),
    shippingFee: integer("shipping_fee"),
    shippingEta: text("shipping_eta"),
    shopifyOutcome: text("shopify_outcome"),
    // Bank transfer only: the 6-character code for Berita Transfer, WhatsApp and admin search, and when the
    // sampler tapped "I've transferred". Null for Midtrans and in-person requests.
    paymentCode: text("payment_code").unique(),
    transferReportedAt: timestamptz("transfer_reported_at"),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
    expiresAt: timestamptz("expires_at").notNull(),
    paidAt: timestamptz("paid_at"),
    // Set once the paid email went out, so a failed send can be retried and a sent one never repeats.
    paidEmailSentAt: timestamptz("paid_email_sent_at"),
    shippedAt: timestamptz("shipped_at"),
    deliveredAt: timestamptz("delivered_at"),
    // Set once the 7-day check-in reminder went out, so it is never sent twice.
    feedbackReminderSentAt: timestamptz("feedback_reminder_sent_at"),
    adminNote: text("admin_note"),
  },
  (table) => [
    uniqueIndex("sample_requests_batch_box").on(table.batchId, table.boxNumber),
    index("sample_requests_email").on(table.email),
    index("sample_requests_status").on(table.status),
    check(
      "sample_requests_shipped_has_delivery",
      sql`${table.source} <> 'shipped' or (${table.batchId} is not null and ${table.boxNumber} is not null and ${table.addressLine} is not null and ${table.areaId} is not null and ${table.postalCode} is not null and ${table.courierCompany} is not null and ${table.shippingFee} is not null)`
    ),
  ]
);

/** One payment attempt for a request, through Midtrans Snap or a Xendit session. A request can have several attempts. */
export const samplePayments = pgTable("sample_payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  requestId: uuid("request_id")
    .notNull()
    .references(() => sampleRequests.id),
  provider: samplePaymentProviderEnum("provider").notNull().default("midtrans"),
  /** Our order id (`WS-B01-042-AB12CD`) for either provider; Xendit gets it as `reference_id`. */
  midtransOrderId: text("midtrans_order_id").notNull().unique(),
  /** Xendit's `payment_session_id` (`ps-…`). Null for Midtrans attempts. */
  xenditSessionId: text("xendit_session_id").unique(),
  grossAmount: integer("gross_amount").notNull(),
  /** Null for Xendit attempts, which have no Snap sheet. */
  snapToken: text("snap_token"),
  /** The provider's hosted payment page: Snap's redirect URL or Xendit's `payment_link_url`. */
  snapRedirectUrl: text("snap_redirect_url").notNull(),
  status: samplePaymentStatusEnum("status").notNull().default("pending"),
  paymentType: text("payment_type"),
  transactionId: text("transaction_id"),
  transactionTime: text("transaction_time"),
  settledAt: timestamptz("settled_at"),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
  updatedAt: timestamptz("updated_at").notNull().defaultNow(),
});

/** One Biteship order for a request. Re-shipping adds another attempt; the latest is live. */
export const sampleShipments = pgTable("sample_shipments", {
  id: uuid("id").primaryKey().defaultRandom(),
  requestId: uuid("request_id")
    .notNull()
    .references(() => sampleRequests.id),
  attempt: integer("attempt").notNull(),
  referenceId: text("reference_id").notNull().unique(),
  biteshipOrderId: text("biteship_order_id").notNull().unique(),
  trackingId: text("tracking_id"),
  waybillId: text("waybill_id"),
  courierCompany: text("courier_company").notNull(),
  courierType: text("courier_type").notNull(),
  trackingLink: text("tracking_link"),
  status: text("status").notNull(),
  price: integer("price"),
  deliveryType: text("delivery_type").notNull(),
  scheduledFor: timestamptz("scheduled_for"),
  history: jsonb("history"),
  shippedEmailSentAt: timestamptz("shipped_email_sent_at"),
  deliveredEmailSentAt: timestamptz("delivered_email_sent_at"),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
  updatedAt: timestamptz("updated_at").notNull().defaultNow(),
});

/**
 * The check-in answers. `requestId` is null when the typed email matched nobody. Since 2026-10-29 it is a
 * review saved step by step: rating and review first, the rest filled in later (or never).
 */
export const sampleFeedback = pgTable(
  "sample_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id").references(() => sampleRequests.id),
    email: text("email").notNull(),
    rating: integer("rating"),
    review: text("review"),
    headline: text("headline"),
    tasteRating: integer("taste_rating"),
    effectiveness: integer("effectiveness"),
    felt: text("felt").array(),
    feltOther: text("felt_other"),
    // The old six-question check-in only; the review flow leaves them null.
    sessionType: text("session_type").array(),
    sessionTypeOther: text("session_type_other"),
    sessionLength: text("session_length").array(),
    wouldReachAgain: text("would_reach_again"),
    comment: text("comment"),
    // Null only on old six-question rows; the migration marked earlier reviews `notice`.
    shareConsent: reviewShareConsentEnum("share_consent"),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
    updatedAt: timestamptz("updated_at").notNull().defaultNow(),
  },
  (table) => [uniqueIndex("sample_feedback_request").on(table.requestId)]
);

/** Every webhook body as received, before any processing, so nothing is lost and replays are visible. */
export const sampleWebhookEvents = pgTable("sample_webhook_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  provider: webhookProviderEnum("provider").notNull(),
  externalRef: text("external_ref"),
  payload: jsonb("payload").notNull(),
  receivedAt: timestamptz("received_at").notNull().defaultNow(),
  processedAt: timestamptz("processed_at"),
  error: text("error"),
}, (table) => [index("sample_webhook_events_external_ref").on(table.externalRef)]);

/** The one row of waitlist settings. A null `closesAt` keeps the waitlist open; a null `opensAt` means early access has no date yet. */
export const waitlistSettings = pgTable("waitlist_settings", {
  id: text("id").primaryKey().default("waitlist"),
  /** The waitlist takes no signups from this moment on. The homepage counts down to it. */
  closesAt: timestamptz("closes_at"),
  /** The moment early access opens for the waitlist. Never before `closesAt`, since nobody joins once early access is up. */
  opensAt: timestamptz("opens_at"),
  updatedAt: timestamptz("updated_at").notNull().defaultNow(),
}, (table) => [
  check("waitlist_settings_one_row", sql`${table.id} = 'waitlist'`),
  check("waitlist_settings_opens_after_close", sql`${table.opensAt} is null or (${table.closesAt} is not null and ${table.opensAt} >= ${table.closesAt})`),
]);

/** What the early access email says and who it goes to: one row, edited in admin. */
export const earlyAccessEmail = pgTable("early_access_email", {
  id: text("id").primaryKey(),
  shopUrl: text("shop_url").notNull(),
  /** The Shopify store password every member gets. Null until a founder sets it. */
  shopPassword: text("shop_password"),
  /** Whether people who only came through a sample request get it too. */
  includeSamplers: boolean("include_samplers").notNull().default(false),
  // Set by a test send of exactly this content and cleared by any edit to it, so an untested email never goes out.
  testedAt: timestamptz("tested_at"),
  /** The opening date that test named. The date itself is `waitlistSettings.closesAt`, so moving it there undoes the test. */
  testedOpensAt: timestamptz("tested_opens_at"),
  testedTo: text("tested_to"),
  updatedAt: timestamptz("updated_at").notNull().defaultNow(),
});

/** One waitlist member's early access email. The unique address is what stops a second send. */
export const earlyAccessRecipients = pgTable(
  "early_access_recipients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull().unique(),
    firstName: text("first_name"),
    shopifyCustomerId: text("shopify_customer_id").notNull(),
    /** Came through a sample request, which changes the email's "why you're getting this" line. */
    isSampler: boolean("is_sampler").notNull().default(false),
    status: earlyAccessRecipientStatusEnum("status").notNull().default("queued"),
    // Part of Resend's idempotency key. Goes up only after a definite refusal, so an unclear send is retried under the same key.
    attempt: integer("attempt").notNull().default(1),
    attemptStartedAt: timestamptz("attempt_started_at"),
    claimedAt: timestamptz("claimed_at"),
    sentAt: timestamptz("sent_at"),
    resendId: text("resend_id"),
    error: text("error"),
    unsubscribeToken: text("unsubscribe_token").notNull().unique(),
    unsubscribedAt: timestamptz("unsubscribed_at"),
    // Set once Shopify has the unsubscribe too; the daily cron retries the rest.
    shopifyUnsubscribedAt: timestamptz("shopify_unsubscribed_at"),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (table) => [index("early_access_recipients_status").on(table.status)]
);

export type EarlyAccessEmail = typeof earlyAccessEmail.$inferSelect;
export type EarlyAccessRecipient = typeof earlyAccessRecipients.$inferSelect;
export type SampleBatch = typeof sampleBatches.$inferSelect;
export type SampleRequest = typeof sampleRequests.$inferSelect;
export type NewSampleRequest = typeof sampleRequests.$inferInsert;
export type SamplePayment = typeof samplePayments.$inferSelect;
export type SampleShipment = typeof sampleShipments.$inferSelect;
export type SampleFeedbackRow = typeof sampleFeedback.$inferSelect;
export type SampleWebhookEvent = typeof sampleWebhookEvents.$inferSelect;
export type SampleRequestStatus = (typeof sampleRequestStatusEnum.enumValues)[number];
export type SamplePaymentStatus = (typeof samplePaymentStatusEnum.enumValues)[number];
export type SampleRequestSource = (typeof sampleRequestSourceEnum.enumValues)[number];
export type ReviewShareConsent = (typeof reviewShareConsentEnum.enumValues)[number];
export type SampleBatchPhase = (typeof sampleBatchPhaseEnum.enumValues)[number];
export type SamplePaymentMethod = (typeof samplePaymentMethodEnum.enumValues)[number];
export type SamplePaymentProvider = (typeof samplePaymentProviderEnum.enumValues)[number];
