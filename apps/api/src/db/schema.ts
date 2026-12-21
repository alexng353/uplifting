import {
  pgTable,
  jsonb,
  pgEnum,
  uuid,
  varchar,
  text,
  boolean,
  timestamp,
  integer,
  decimal,
  doublePrecision,
  unique,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// ── Enums ──────────────────────────────────────────────────────────────────

export const exerciseTypeEnum = pgEnum("exercise_type", [
  "dumbbell",
  "barbell",
  "bodyweight",
  "machine",
  "kettlebell",
  "resistance_band",
  "cable",
  "medicine_ball",
  "plyometric",
  "plate_loaded_machine",
]);

// ── Users ──────────────────────────────────────────────────────────────────

export const users = pgTable("users", {
  id: uuid().primaryKey().defaultRandom(),
  realName: varchar("real_name", { length: 255 }).notNull(),
  username: varchar({ length: 255 }).notNull().unique(),
  email: varchar({ length: 255 }).notNull(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  avatarUrl: text("avatar_url"),
  emailVerified: boolean("email_verified").notNull().default(false),
  isAdmin: boolean("is_admin").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Muscles ────────────────────────────────────────────────────────────────

export const muscles = pgTable("muscles", {
  id: uuid().primaryKey().defaultRandom(),
  name: varchar({ length: 255 }).notNull(),
  scientificName: varchar("scientific_name", { length: 255 }),
  majorGroup: varchar("major_group", { length: 255 }),
  minorGroup: varchar("minor_group", { length: 255 }).notNull(),
});

// ── Exercises ──────────────────────────────────────────────────────────────

export const exercises = pgTable("exercises", {
  id: uuid().primaryKey().defaultRandom(),
  name: varchar({ length: 255 }).notNull(),
  exerciseType: exerciseTypeEnum("exercise_type").notNull(),
  official: boolean().notNull().default(false),
  authorId: uuid("author_id").references(() => users.id),
  description: text(),
  movementPattern: varchar("movement_pattern", { length: 50 }),
  muscleGroup: varchar("muscle_group", { length: 50 }),
  // How a set of this exercise is logged: "weights" (reps x weight) or "timed"
  // (duration, plus optional speed, incline and distance; e.g. treadmill walks).
  measure: varchar({ length: 10 }).notNull().default("weights"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Exercise–Muscle Relations ──────────────────────────────────────────────

export const exerciseMuscleRelations = pgTable("exercise_muscle_relations", {
  id: uuid().primaryKey().defaultRandom(),
  exerciseId: uuid("exercise_id")
    .notNull()
    .references(() => exercises.id),
  muscleId: uuid("muscle_id")
    .notNull()
    .references(() => muscles.id),
  isPrimary: boolean("is_primary").notNull(),
});

// ── Workouts ───────────────────────────────────────────────────────────────

export const workouts = pgTable(
  "workouts",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    name: varchar({ length: 255 }),
    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { withTimezone: true }),
    privacy: varchar({ length: 20 }).notNull().default("friends"),
    gymLocation: varchar("gym_location", { length: 255 }),
    kind: varchar({ length: 20 }).notNull().default("workout"),
    // The phone's own id for the workout, so gym check-ins sent before the
    // workout synced can be matched to it. Null for workouts from older builds.
    avgHr: doublePrecision("avg_hr"),
    maxHr: doublePrecision("max_hr"),
    hrSampleCount: integer("hr_sample_count"),
    watchActiveKcal: doublePrecision("watch_active_kcal"),
    estimatedActiveKcal: integer("estimated_active_kcal"),
    clientId: varchar("client_id", { length: 64 }),
  },
  (t) => [
    index("idx_workouts_user_kind").on(t.userId, t.kind),
    uniqueIndex("uq_workouts_user_client_id")
      .on(t.userId, t.clientId)
      .where(sql`client_id IS NOT NULL`),
  ],
);

// ── Gym Check-ins ──────────────────────────────────────────────────────────

// Where the phone was when a workout was started or finished. Sent at once,
// before the workout itself syncs, so Alex's hygiene gate can see a start in
// time (alexng353/claude-codex-proxy src/gym.ts).
export const gymCheckins = pgTable(
  "gym_checkins",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clientWorkoutId: varchar("client_workout_id", { length: 64 }).notNull(),
    kind: varchar({ length: 10 }).notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    latitude: doublePrecision(),
    longitude: doublePrecision(),
    accuracyM: doublePrecision("accuracy_m"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique().on(t.userId, t.clientWorkoutId, t.kind),
    index("idx_gym_checkins_user_at").on(t.userId, t.at),
  ],
);

// ── Exercise Profiles ──────────────────────────────────────────────────────

export const exerciseProfiles = pgTable(
  "exercise_profiles",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id),
    name: varchar({ length: 255 }).notNull(),
    note: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.userId, t.exerciseId, t.name)],
);

// ── User Sets ──────────────────────────────────────────────────────────────

export const userSets = pgTable("user_sets", {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  exerciseId: uuid("exercise_id")
    .notNull()
    .references(() => exercises.id),
  workoutId: uuid("workout_id")
    .notNull()
    .references(() => workouts.id),
  profileId: uuid("profile_id").references(() => exerciseProfiles.id),
  reps: decimal({ mode: "number" }).notNull(),
  weight: decimal({ precision: 10, scale: 2 }).notNull(),
  weightUnit: varchar("weight_unit", { length: 3 }).notNull().default("kg"),
  side: varchar({ length: 1 }),
  bodyweight: decimal({ precision: 10, scale: 2 }),
  // Timed sets (exercises.measure = "timed") store reps 1 and weight 0, so every
  // reps/weight reader (volume, the gate feed's set count) keeps working; these
  // columns carry what was actually done. All null on weight sets.
  durationSeconds: integer("duration_seconds"),
  speed: decimal({ precision: 6, scale: 2 }),
  speedUnit: varchar("speed_unit", { length: 4 }),
  incline: decimal({ precision: 5, scale: 2 }),
  distance: decimal({ precision: 8, scale: 3 }),
  distanceUnit: varchar("distance_unit", { length: 3 }),
  // A warmup set: kept, and counted by the gate feed, but left out of volume and PRs.
  isWarmup: boolean("is_warmup").notNull().default(false),
  // Order index of this set's exercise within its workout (all sets of the
  // same exercise+profile in a workout share it). Authoritative for exercise
  // display order, so reordering persists independently of createdAt. Sets
  // within a group use setPosition; null is a legacy row with creation-time ordering.
  position: integer().notNull().default(0),
  setPosition: integer("set_position"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Friendships ────────────────────────────────────────────────────────────

export const friendships = pgTable(
  "friendships",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    friendId: uuid("friend_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: varchar({ length: 20 }).notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.userId, t.friendId)],
);

// ── User Gyms (before userSettings due to FK) ──────────────────────────────

export const userGyms = pgTable(
  "user_gyms",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar({ length: 255 }).notNull(),
    latitude: doublePrecision(),
    longitude: doublePrecision(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_user_gyms_user_id").on(t.userId)],
);

// ── User Settings ──────────────────────────────────────────────────────────

export const userSettings = pgTable("user_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  bodyMeasurements: jsonb("body_measurements").$type<{
    weightKg?: number;
    bodyFatPct?: number;
    heightCm?: number;
    waistCm?: number;
    hipCm?: number;
    chestCm?: number;
    calfCm?: number;
    neckCm?: number;
    thighCm?: number;
    bicepCm?: number;
    leanMassKg?: number;
  }>(),
  displayUnit: varchar("display_unit", { length: 3 }),
  maxWorkoutDurationMinutes: integer("max_workout_duration_minutes").notNull().default(120),
  defaultRestTimerSeconds: integer("default_rest_timer_seconds").notNull().default(90),
  defaultPrivacy: varchar("default_privacy", { length: 20 }).notNull().default("friends"),
  shareGymLocation: boolean("share_gym_location").notNull().default(true),
  shareOnlineStatus: boolean("share_online_status").notNull().default(true),
  shareWorkoutStatus: boolean("share_workout_status").notNull().default(true),
  shareWorkoutHistory: boolean("share_workout_history").notNull().default(true),
  currentGymId: uuid("current_gym_id").references(() => userGyms.id, { onDelete: "set null" }),
  colorScheme: varchar("color_scheme", { length: 10 }).notNull().default("system"),
});

// ── Favourite Exercises ────────────────────────────────────────────────────

export const favouriteExercises = pgTable(
  "favourite_exercises",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.userId, t.exerciseId)],
);

// ── Exercise Notes (persistent per-user cue) ───────────────────────────────

export const exerciseNotes = pgTable(
  "exercise_notes",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    note: text().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.userId, t.exerciseId)],
);

// ── Email Verification Tokens ──────────────────────────────────────────────

export const emailVerificationTokens = pgTable(
  "email_verification_tokens",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: varchar({ length: 6 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_email_verification_tokens_user_id").on(t.userId),
    index("idx_email_verification_tokens_token").on(t.token),
  ],
);

// ── Password Reset Tokens ──────────────────────────────────────────────────

export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: varchar({ length: 6 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_password_reset_tokens_user_id").on(t.userId),
    index("idx_password_reset_tokens_token").on(t.token),
  ],
);

// ── Refresh Tokens ─────────────────────────────────────────────────────────

export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    familyId: uuid("family_id").notNull().defaultRandom(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_refresh_tokens_token_hash").on(t.tokenHash),
    index("idx_refresh_tokens_family_id").on(t.familyId),
    index("idx_refresh_tokens_user_id").on(t.userId),
  ],
);

// ── User Activity ──────────────────────────────────────────────────────────

export const userActivity = pgTable(
  "user_activity",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    currentWorkoutId: uuid("current_workout_id").references(() => workouts.id, {
      onDelete: "set null",
    }),
    currentWorkoutStartedAt: timestamp("current_workout_started_at", { withTimezone: true }),
  },
  (t) => [index("idx_user_activity_last_seen").on(t.lastSeenAt)],
);

// ── User Gym Profile Mappings ──────────────────────────────────────────────

export const userGymProfileMappings = pgTable(
  "user_gym_profile_mappings",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => userGyms.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique().on(t.userId, t.gymId, t.exerciseId),
    index("idx_gym_profile_mappings_user_gym").on(t.userId, t.gymId),
  ],
);

export const exerciseAgentSessions = pgTable(
  "exercise_agent_sessions",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: varchar({ length: 30 }).notNull().default("queued"),
    revision: integer().notNull().default(1),
    messages: jsonb().notNull().default([]),
    draft: jsonb(),
    error: text(),
    exerciseId: uuid("exercise_id").references(() => exercises.id),
    leaseToken: uuid("lease_token"),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    attempts: integer().notNull().default(0),
    availableAt: timestamp("available_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("exercise_agent_owner_idx").on(t.userId, t.createdAt),
    index("exercise_agent_queue_idx").on(t.status, t.availableAt),
  ],
);

export const exerciseAgentPushTokens = pgTable("exercise_agent_push_tokens", {
  token: text().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const exerciseAgentNotifications = pgTable(
  "exercise_agent_notifications",
  {
    id: uuid().primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => exerciseAgentSessions.id, { onDelete: "cascade" }),
    revision: integer().notNull(),
    attempts: integer().notNull().default(0),
    availableAt: timestamp("available_at", { withTimezone: true }).notNull().defaultNow(),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  },
  (t) => [unique("exercise_agent_notification_revision").on(t.sessionId, t.revision)],
);
