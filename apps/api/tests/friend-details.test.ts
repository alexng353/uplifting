import { afterAll, beforeAll, expect, mock, test, describe } from "bun:test";
import { Elysia } from "elysia";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "../src/db/schema";

const socket = process.env.UPLIFTING_TEST_PG_SOCKET;
describe.skipIf(!socket)("friend workout details", () => {
  const admin = postgres({ host: socket, database: "postgres" });
  const database = `uplifting_test_${crypto.randomUUID().replaceAll("-", "")}`;
  const sql = postgres({ host: socket, database, max: 1 });
  const db = drizzle(sql, { schema });
  let viewer: string;
  let owner: string;
  let stranger: string;
  let workoutId: string;
  let app: Elysia;
  beforeAll(async () => {
    await admin`CREATE DATABASE ${admin(database)}`;
    await migrate(db, { migrationsFolder: `${import.meta.dir}/../drizzle` });
    const users = await db
      .insert(schema.users)
      .values(
        ["viewer", "owner", "stranger"].map((username) => ({
          username,
          realName: username,
          email: `${username}@example.com`,
          passwordHash: "unused",
        })),
      )
      .returning();
    [viewer, owner, stranger] = users.map((u) => u.id);
    mock.module("../src/db", () => ({ db, sql }));
    mock.module("../src/lib/auth", () => ({
      authPlugin: new Elysia().derive({ as: "scoped" }, ({ request }) => ({
        userId: request.headers.get("x-user") ?? viewer,
      })),
    }));
    const { friendRoutes } = await import("../src/routes/friends");
    const { userRoutes } = await import("../src/routes/users");
    const { syncRoutes } = await import("../src/routes/sync");
    const { workoutRoutes } = await import("../src/routes/workouts");
    app = new Elysia().use(friendRoutes).use(userRoutes).use(syncRoutes).use(workoutRoutes);
    await db
      .insert(schema.friendships)
      .values({ userId: owner, friendId: viewer, status: "accepted" });
    const exercises = await db
      .insert(schema.exercises)
      .values(["Squat", "Curl"].map((name) => ({ name, exerciseType: "barbell" as const })))
      .returning();
    const result = await request("/sync/workout", owner, "POST", {
      name: "Leg day",
      start_time: "2026-12-03T10:00:00Z",
      end_time: "2026-12-03T11:00:00Z",
      exercises: exercises.map((exercise, i) => ({
        exercise_id: exercise.id,
        sets: [
          {
            reps: 10.5,
            weight: 20,
            weight_unit: "kg",
            is_warmup: i === 0,
            ...(i === 1 ? { side: "R", layout: "combined" } : {}),
          },
        ],
      })),
    });
    workoutId = (await result.json()).workout_id;
    await db
      .insert(schema.exerciseNotes)
      .values({ userId: owner, exerciseId: exercises[0].id, note: "Seat position 4" });
  });
  afterAll(async () => {
    await sql.end();
    await admin`DROP DATABASE IF EXISTS ${admin(database)}`;
    await admin.end();
  });
  function request(path: string, user = viewer, method = "GET", body?: unknown) {
    return app.handle(
      new Request(`http://localhost${path}`, {
        method,
        headers: { "content-type": "application/json", "x-user": user },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    );
  }
  const details = (user = viewer) => request(`/friends/workout-details/${workoutId}`, user);
  test("accepted friend gets ordered sets, warmup and layout, without notes", async () => {
    const response = await details();
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.exercises.map((e: any) => e.name)).toEqual(["Squat", "Curl"]);
    expect(data.exercises[0].sets[0]).toMatchObject({ reps: 10.5, weight: 20, warmup: true });
    expect(data.exercises[1].sets[0]).toMatchObject({ side: "R", layout: "combined" });
    expect(JSON.stringify(data)).not.toContain("Seat position");
    expect(JSON.stringify(data)).not.toContain("note");
    expect((await (await request("/friends/feed")).json())[0].details_available).toBe(true);
  });
  test("sharing defaults on when settings are first created", async () => {
    expect((await (await request("/users/settings", owner)).json()).shareWorkoutDetails).toBe(true);
  });
  test("migration defaults on for existing settings rows", async () => {
    await sql`CREATE TEMP TABLE user_settings (user_id uuid PRIMARY KEY)`;
    await sql`CREATE TEMP TABLE user_sets (id uuid)`;
    await sql`INSERT INTO user_settings VALUES (${owner})`;
    try {
      await sql.unsafe(
        await Bun.file(`${import.meta.dir}/../drizzle/0010_friend_workout_details.sql`).text(),
      );
      expect(
        (await sql`SELECT share_workout_details FROM user_settings`)[0].share_workout_details,
      ).toBe(true);
    } finally {
      await sql`DROP TABLE pg_temp.user_settings, pg_temp.user_sets`;
    }
  });
  test("off denies details but keeps summary, and old settings writes preserve off", async () => {
    const changed = await request("/users/settings", owner, "PUT", {
      share_workout_details: false,
    });
    expect(changed.status).toBe(200);
    expect((await changed.json()).shareWorkoutDetails).toBe(false);
    await request("/users/settings", owner, "PUT", { share_online_status: false });
    expect((await details()).status).toBe(404);
    expect((await (await request("/friends/feed")).json())[0].details_available).toBe(false);
    await request("/users/settings", owner, "PUT", { share_workout_details: true });
  });
  test("non-friend and pending or blocked relationship are denied", async () => {
    expect((await details(stranger)).status).toBe(404);
    for (const status of ["pending", "blocked"]) {
      await sql`UPDATE friendships SET status = ${status}`;
      expect((await details()).status).toBe(404);
    }
    await sql`UPDATE friendships SET status = 'accepted'`;
  });
  test("private and unfinished workouts are denied and private workouts stay out of feed", async () => {
    await sql`UPDATE workouts SET privacy = 'private' WHERE id = ${workoutId}`;
    expect((await details()).status).toBe(404);
    expect(await (await request("/friends/feed")).json()).toEqual([]);
    await sql`UPDATE workouts SET privacy = 'friends', end_time = NULL WHERE id = ${workoutId}`;
    expect((await details()).status).toBe(404);
    await sql`UPDATE workouts SET end_time = NOW() WHERE id = ${workoutId}`;
  });
  test("old workout edits preserve combined layout while new edits can select split", async () => {
    const saved = await (await request(`/workouts/${workoutId}`, owner)).json();
    const exercises = saved.exercises.map((e: any) => ({
      exercise_id: e.exercise_id,
      sets: e.sets.map((s: any) => ({
        reps: Number(s.reps),
        weight: Number(s.weight),
        weight_unit: s.weightUnit,
        side: s.side ?? undefined,
      })),
    }));
    expect((await request(`/workouts/${workoutId}`, owner, "PUT", { exercises })).status).toBe(200);
    expect((await (await details()).json()).exercises[1].sets[0].layout).toBe("combined");
    exercises[1].sets[0].layout = null;
    await request(`/workouts/${workoutId}`, owner, "PUT", { exercises });
    expect((await (await details()).json()).exercises[1].sets[0].layout).toBeUndefined();
  });
});
