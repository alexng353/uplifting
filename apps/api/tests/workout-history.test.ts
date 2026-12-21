import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "../src/db/schema";

// Point this at a local test Postgres socket. Each run creates and drops its own database.
const socket = process.env.UPLIFTING_TEST_PG_SOCKET;

describe.skipIf(!socket)("workout history", () => {
  const admin = postgres({ host: socket, database: "postgres" });
  const database = `uplifting_test_${crypto.randomUUID().replaceAll("-", "")}`;
  const sql = postgres({ host: socket, database, max: 1 });
  const db = drizzle(sql, { schema });
  let userId: string;
  let app: Elysia;

  beforeAll(async () => {
    await admin`CREATE DATABASE ${admin(database)}`;
    await migrate(db, { migrationsFolder: `${import.meta.dir}/../drizzle` });
    const [user] = await db
      .insert(schema.users)
      .values({
        realName: "Test",
        username: "fractional-reps",
        email: "test@example.com",
        passwordHash: "unused",
      })
      .returning();
    userId = user.id;

    mock.module("../src/db", () => ({ db, sql }));
    mock.module("../src/lib/auth", () => ({
      authPlugin: new Elysia().derive({ as: "scoped" }, () => ({ userId: user.id })),
    }));
    const { syncRoutes } = await import("../src/routes/sync");
    const { exerciseRoutes } = await import("../src/routes/exercises");
    const { workoutRoutes } = await import("../src/routes/workouts");
    const { userRoutes } = await import("../src/routes/users");
    app = new Elysia().use(userRoutes).use(syncRoutes).use(exerciseRoutes).use(workoutRoutes);
  });

  afterAll(async () => {
    await sql.end();
    await admin`DROP DATABASE IF EXISTS ${admin(database)}`;
    await admin.end();
  });

  const request = async (path: string, method = "GET", body?: unknown) => {
    const response = await app.handle(
      new Request(`http://localhost${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    const result = await response.text();
    expect(response.status, result).toBe(200);
    return JSON.parse(result);
  };

  test("profile cues stay separate from legacy notes, other profiles and other users", async () => {
    const [exercise, other] = await db
      .insert(schema.exercises)
      .values([
        { name: "Chest press", exerciseType: "machine", official: true },
        { name: "Leg press", exerciseType: "machine" },
      ])
      .returning();
    const base = `/exercises/${exercise.id}`;
    await request(`${base}/note`, "PUT", { note: "Base" });
    const first = await request(`${base}/profiles`, "POST", { name: "Fraser" });
    const second = await request(`${base}/profiles`, "POST", { name: "Broadway" });
    expect(first.note).toBeNull();
    const path = `${base}/profiles/${first.id}/note`;
    await request(path, "PUT", { note: " Seat 4 " });
    await request(`${base}/profiles/${second.id}/note`, "PUT", { note: "Seat 2" });
    await request(`${base}/profiles/${first.id}`, "PUT", { name: "Anytime" });
    expect(await request(`${base}/profiles`)).toMatchObject([
      { id: first.id, note: "Seat 4" },
      { id: second.id, note: "Seat 2" },
    ]);
    expect((await request("/sync/bootstrap")).profiles).toContainEqual(
      expect.objectContaining({ id: first.id, note: "Seat 4" }),
    );
    const [stranger] = await db
      .insert(schema.users)
      .values({
        realName: "Other",
        username: "other-note",
        email: "other-note@example.com",
        passwordHash: "unused",
      })
      .returning();
    const [foreign] = await db
      .insert(schema.exerciseProfiles)
      .values({ userId: stranger.id, exerciseId: exercise.id, name: "Other" })
      .returning();
    for (const invalid of [
      path.replace(exercise.id, other.id),
      path.replace(first.id, foreign.id),
    ]) {
      const response = await app.handle(
        new Request(`http://localhost${invalid}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ note: "wrong" }),
        }),
      );
      expect(response.status).toBe(404);
    }
    await request(path, "PUT", { note: "   " });
    expect(await request(`${base}/profiles`)).toMatchObject([{ note: null }, { note: "Seat 2" }]);
    expect(await request("/exercises/notes")).toMatchObject([
      { exercise_id: exercise.id, note: "Base" },
    ]);
  });

  test("fractional reps round-trip through sync, history, and workout edits", async () => {
    // Exercise the upgrade with existing integer data as well as a fresh schema.
    await sql`CREATE TEMP TABLE user_sets (reps integer NOT NULL CHECK (reps > 0))`;
    await sql`INSERT INTO user_sets VALUES (10), (2147483647)`;
    await sql.unsafe(
      await Bun.file(`${import.meta.dir}/../drizzle/0004_fractional_reps.sql`).text(),
    );
    await sql`INSERT INTO user_sets VALUES (0.25)`;
    const upgraded = await sql`SELECT reps FROM user_sets ORDER BY reps`;
    expect(upgraded.map((row) => Number(row.reps))).toEqual([0.25, 10, 2147483647]);
    await sql`DROP TABLE pg_temp.user_sets`;
    const [exercise] = await db
      .insert(schema.exercises)
      .values({ name: "Squat", exerciseType: "barbell" })
      .returning();
    const measurements = {
      weightKg: 100,
      bodyFatPct: 22,
      heightCm: 180,
      waistCm: 90,
      hipCm: 95,
      chestCm: 110,
      calfCm: 40,
      neckCm: 39.5,
      thighCm: 61.5,
      bicepCm: 38,
    };
    await request("/users/settings", "PUT", { body_measurements: measurements });
    await request("/users/settings", "PUT", { display_unit: "lbs" });
    expect((await request("/users/settings")).bodyMeasurements).toEqual({
      ...measurements,
      leanMassKg: 78,
    });
    await request("/users/settings", "PUT", { body_measurements: { weightKg: 100 } });
    expect((await request("/users/settings")).bodyMeasurements).toEqual({ weightKg: 100 });
    const workoutBody = {
      avg_hr: 124.5,
      max_hr: 160,
      hr_sample_count: 42,
      watch_active_kcal: 412.7,
      estimated_active_kcal: 151,
      start_time: "2026-09-06T12:00:00Z",
      end_time: "2026-09-06T12:30:00Z",
      exercises: [
        {
          exercise_id: exercise.id,
          sets: [10, 10.5, 0.25].map((reps, index) => ({
            reps,
            weight: 20.5,
            weight_unit: "kg",
            created_at: `2026-09-06T12:00:0${index}Z`,
          })),
        },
      ],
    };
    const synced = await request("/sync/workout", "POST", workoutBody);
    const key = `${exercise.id}_default`;
    expect(synced.previous_sets[key].map((set: { reps: number }) => set.reps)).toEqual([
      10, 10.5, 0.25,
    ]);

    const bootstrap = await request("/sync/bootstrap");
    expect(bootstrap.previous_sets[key].map((set: { reps: number }) => set.reps)).toEqual([
      10, 10.5, 0.25,
    ]);
    const details = await request(`/exercises/${exercise.id}`);
    expect(details.personal_record.reps).toBe(10.5);
    const history = await request(`/exercises/${exercise.id}/history`);
    expect(history.history[0].sets.map((set: { reps: number }) => set.reps)).toEqual([
      10, 10.5, 0.25,
    ]);
    const saved = await request(`/workouts/${synced.workout_id}`);
    expect(saved).toMatchObject({
      avgHr: 124.5,
      maxHr: 160,
      hrSampleCount: 42,
      watchActiveKcal: 412.7,
      estimatedActiveKcal: 151,
    });
    expect(saved.exercises[0].sets.map((set: { reps: number }) => set.reps)).toEqual([
      10, 10.5, 0.25,
    ]);

    await request(`/workouts/${synced.workout_id}`, "PUT", {
      ...workoutBody,
      exercises: [
        {
          exercise_id: exercise.id,
          sets: [{ reps: 11.75, weight: 22.5, weight_unit: "kg" }],
        },
      ],
    });
    const edited = await request(`/workouts/${synced.workout_id}`);
    expect(edited.exercises[0].sets[0].reps).toBe(11.75);
  });

  test("sync and bootstrap retain the latest history per mode and profile", async () => {
    const [exercise] = await db
      .insert(schema.exercises)
      .values({ name: "Leg Press", exerciseType: "machine" })
      .returning();
    const [profile] = await db
      .insert(schema.exerciseProfiles)
      .values({ userId, exerciseId: exercise.id, name: "Other machine" })
      .returning();
    type SetInput = { weight: number; reps: number; weight_unit: string; side?: "L" | "R" };
    const bilateral = (weight: number): SetInput => ({ weight, reps: 10, weight_unit: "lbs" });
    const unilateral = (weight: number): SetInput[] => [
      { ...bilateral(weight), side: "R" },
      { ...bilateral(weight - 5), side: "L" },
    ];
    const key = `${exercise.id}_default`;
    const profileKey = `${exercise.id}_${profile.id}`;
    const expected: Record<string, SetInput[]> = {};

    const submit = async (day: number, sets: SetInput[], profileId?: string) => {
      const date = `2026-09-${String(day).padStart(2, "0")}`;
      const synced = await request("/sync/workout", "POST", {
        start_time: `${date}T12:00:00Z`,
        end_time: `${date}T12:30:00Z`,
        exercises: [
          {
            exercise_id: exercise.id,
            profile_id: profileId,
            sets: sets.map((set, index) => ({
              ...set,
              created_at: `${date}T12:00:${String(index).padStart(2, "0")}Z`,
            })),
          },
        ],
      });
      const bootstrap = await request("/sync/bootstrap");
      for (const [historyKey, history] of Object.entries(expected)) {
        for (const result of [synced, bootstrap]) {
          expect(
            result.previous_sets[historyKey].map((set: SetInput) => ({
              weight: Number(set.weight),
              reps: set.reps,
              weight_unit: set.weight_unit,
              ...(set.side == null ? {} : { side: set.side }),
            })),
          ).toEqual(history);
        }
      }
    };

    expected[key] = [bilateral(200), bilateral(210)];
    await submit(1, expected[key]);
    expected[key] = [...expected[key], ...unilateral(100), ...unilateral(105)];
    await submit(2, [...unilateral(100), ...unilateral(105)]);
    expected[key] = [...unilateral(100), ...unilateral(105), bilateral(220)];
    await submit(3, [bilateral(220)]);
    expected[key] = [bilateral(220), ...unilateral(110)];
    await submit(4, unilateral(110));

    // A different profile has its own latest workout for each mode.
    expected[profileKey] = [bilateral(300)];
    await submit(5, [bilateral(300)], profile.id);
    expected[profileKey] = [bilateral(300), ...unilateral(150)];
    await submit(6, unilateral(150), profile.id);

    // Upload order must not replace more recent history for either mode.
    await submit(1, [bilateral(50), ...unilateral(25)]);
  });
  test("display order survives sync, bootstrap, history and editing when row timestamps disagree", async () => {
    const [exercise] = await db
      .insert(schema.exercises)
      .values({ name: "Adduction order", exerciseType: "machine" })
      .returning();
    const sets = [
      {
        reps: 6,
        weight: 75,
        weight_unit: "lbs",
        is_warmup: true,
        created_at: "2026-12-11T21:55:05.492Z",
      },
      {
        reps: 9,
        weight: 100,
        weight_unit: "lbs",
        is_warmup: false,
        created_at: "2026-12-11T21:54:57.483Z",
      },
      {
        reps: 8,
        weight: 105,
        weight_unit: "lbs",
        is_warmup: false,
        created_at: "2026-12-11T21:55:45.891Z",
      },
    ];
    const body = {
      start_time: "2026-12-11T21:00:00Z",
      end_time: "2026-12-11T22:00:00Z",
      exercises: [{ exercise_id: exercise.id, sets }],
    };
    const synced = await request("/sync/workout", "POST", body);
    const weights = (xs: any[]) => xs.map((s) => Number(s.weight));
    const key = `${exercise.id}_default`;
    expect(weights(synced.previous_sets[key])).toEqual([75, 100, 105]);
    expect(weights((await request("/sync/bootstrap")).previous_sets[key])).toEqual([75, 100, 105]);
    expect(weights((await request(`/exercises/${exercise.id}/history`)).history[0].sets)).toEqual([
      75, 100, 105,
    ]);
    const saved = await request(`/workouts/${synced.workout_id}`);
    expect(weights(saved.exercises[0].sets)).toEqual([75, 100, 105]);
    expect(saved.exercises[0].sets[0].isWarmup).toBe(true);
    const edited = await request(`/workouts/${synced.workout_id}`, "PUT", {
      ...body,
      exercises: [{ exercise_id: exercise.id, sets: [sets[0], sets[2], sets[1]] }],
    });
    expect(weights(edited.exercises[0].sets)).toEqual([75, 105, 100]);
    expect(weights((await request(`/workouts/${synced.workout_id}`)).exercises[0].sets)).toEqual([
      75, 105, 100,
    ]);
    expect(edited.exercises[0].sets[0].createdAt).toBe(sets[0].created_at);
    // Pre-migration rows have no index, but a saved warmup still belongs first.
    await sql`UPDATE user_sets SET set_position = NULL WHERE workout_id = ${synced.workout_id}`;
    const legacy = await request(`/workouts/${synced.workout_id}`);
    expect(legacy.exercises[0].sets[0]).toMatchObject({ weight: "75.00", isWarmup: true });
    // An old editor may still have the pre-fix timestamp order cached and omit flags.
    const oldClientSets = [sets[1], sets[0], sets[2]].map(({ is_warmup: _flag, ...set }) => set);
    const oldEdit = await request(`/workouts/${synced.workout_id}`, "PUT", {
      ...body,
      exercises: [{ exercise_id: exercise.id, sets: oldClientSets }],
    });
    expect(oldEdit.exercises[0].sets[0]).toMatchObject({ weight: "75.00", isWarmup: true });
  });
});
