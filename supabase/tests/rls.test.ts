// Tests the database access rules on a plain PostgreSQL server.
//
// Run with: TEST_DATABASE_URL=postgres://postgres@localhost/leesavontuur_test npm test
// The database is wiped and rebuilt from the migrations, so point this at a
// throwaway database only. Without TEST_DATABASE_URL these tests are skipped.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const dir = join(__dirname, "..");

describe.skipIf(!url)("database access rules", () => {
  const db = new Client({ connectionString: url });
  const ids = {
    parentA: "00000000-0000-0000-0000-00000000000a",
    parentB: "00000000-0000-0000-0000-00000000000b",
    admin: "00000000-0000-0000-0000-0000000000ad",
  };

  /** Runs queries as a signed-in user (or anonymous visitor), then rolls back unless `commit`. */
  async function as<T>(who: string | null, fn: (q: Client["query"]) => Promise<T>, commit = false): Promise<T> {
    await db.query("begin");
    try {
      await db.query(`set local role ${who ? "authenticated" : "anon"}`);
      await db.query("select set_config('request.jwt.claim.sub', $1, true)", [who ?? ""]);
      const result = await fn(db.query.bind(db) as Client["query"]);
      await db.query(commit ? "commit" : "rollback");
      return result;
    } catch (e) {
      await db.query("rollback");
      throw e;
    }
  }

  beforeAll(async () => {
    await db.connect();
    await db.query("drop schema if exists public cascade; drop schema if exists auth cascade; drop schema if exists extensions cascade; create schema public;");
    await db.query("drop type if exists public.user_role cascade");
    await db.query(readFileSync(join(dir, "tests/supabase-shim.sql"), "utf8"));
    for (const f of readdirSync(join(dir, "migrations")).sort()) await db.query(readFileSync(join(dir, "migrations", f), "utf8"));

    const meta = JSON.stringify({ display_name: "Ouer", locale: "af", privacy_version: "2026-09" });
    for (const [key, id] of Object.entries(ids))
      await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@example.com`, meta]);
    await db.query("update public.profiles set role = 'admin' where id = $1", [ids.admin]);

    const item = (id: string, status: string) =>
      db.query(
        `insert into public.content_items (id, type, language, level, topic, status, title, data)
         values ($1, 'lesson', 'af', 1, 'animals', $2, $1, '{}')`,
        [id, status],
      );
    await item("published-item", "published");
    await item("review-item", "in_review");
    await item("draft-item", "draft");
    await item("retired-item", "retired");
    await item("lesson-two", "published");
  });

  afterAll(async () => {
    await db.end();
  });

  it("creates a profile with the privacy consent on sign-up", async () => {
    const { rows } = await db.query("select role, locale, privacy_version, privacy_accepted_at from public.profiles where id = $1", [ids.parentA]);
    expect(rows[0]).toMatchObject({ role: "parent", locale: "af", privacy_version: "2026-09" });
    expect(rows[0].privacy_accepted_at).not.toBeNull();
  });

  it("shows parents only published content", async () => {
    const rows = await as(ids.parentA, async (q) => (await q("select id from public.content_items order by id")).rows);
    expect(rows.map((r) => r.id)).toEqual(["lesson-two", "published-item"]);
  });

  it("does not show unpublished content even when asked for it by id", async () => {
    const rows = await as(ids.parentA, async (q) => (await q("select id from public.content_items where id = 'draft-item'")).rows);
    expect(rows).toHaveLength(0);
  });

  it("shows staff all content", async () => {
    const rows = await as(ids.admin, async (q) => (await q("select id from public.content_items")).rows);
    expect(rows).toHaveLength(5);
  });

  it("gives visitors who are not signed in no access at all", async () => {
    await expect(as(null, (q) => q("select id from public.content_items"))).rejects.toThrow(/permission denied/);
    await expect(as(null, (q) => q("select id from public.learners"))).rejects.toThrow(/permission denied/);
  });

  it("stops parents from adding or changing content", async () => {
    await expect(
      as(ids.parentA, (q) =>
        q(`insert into public.content_items (id, type, language, level, topic, status, title, data)
           values ('sneaky', 'lesson', 'af', 1, 'animals', 'published', 'x', '{}')`),
      ),
    ).rejects.toThrow(/row-level security/);
    const updated = await as(ids.parentA, async (q) => (await q("update public.content_items set status = 'published' where id = 'draft-item'")).rowCount);
    expect(updated).toBe(0);
  });

  it("stops parents from making themselves admin", async () => {
    await expect(as(ids.parentA, (q) => q("update public.profiles set role = 'admin' where id = $1", [ids.parentA]))).rejects.toThrow(
      /permission denied/,
    );
    const changed = await as(ids.parentA, async (q) => (await q("update public.profiles set locale = 'en' where id = $1", [ids.parentA])).rowCount);
    expect(changed).toBe(1);
  });

  it("keeps each family's children private", async () => {
    await as(
      ids.parentA,
      async (q) => {
        const { rows } = await q("insert into public.learners (name, grade) values ('Rone', 3) returning id");
        await q("insert into public.learner_languages (learner_id, language, level) values ($1, 'af', 3), ($1, 'en', 2)", [rows[0].id]);
      },
      true,
    );
    const own = await as(ids.parentA, async (q) => (await q("select name from public.learners")).rows);
    expect(own.map((r) => r.name)).toEqual(["Rone"]);
    const other = await as(ids.parentB, async (q) => (await q("select name from public.learners")).rows);
    expect(other).toHaveLength(0);
    const otherLanguages = await as(ids.parentB, async (q) => (await q("select * from public.learner_languages")).rows);
    expect(otherLanguages).toHaveLength(0);
    const staff = await as(ids.admin, async (q) => (await q("select name from public.learners")).rows);
    expect(staff).toHaveLength(0);
  });

  it("lets a parent add a child with levels in one step, but not a visitor", async () => {
    const levels = await as(ids.parentB, async (q) => {
      const { rows } = await q("select public.create_learner('Sipho', 2::smallint, 1::smallint, 2::smallint) as id");
      return (await q("select language, level from public.learner_languages where learner_id = $1 order by language", [rows[0].id])).rows;
    });
    expect(levels).toEqual([
      { language: "af", level: 1 },
      { language: "en", level: 2 },
    ]);
    await expect(as(null, (q) => q("select public.create_learner('X', null, 1::smallint, 1::smallint)"))).rejects.toThrow(/permission denied/);
  });

  it("stops a parent from adding a child to another account or moving one", async () => {
    await expect(
      as(ids.parentB, (q) => q("insert into public.learners (parent_id, name) values ($1, 'X')", [ids.parentA])),
    ).rejects.toThrow(/row-level security/);
    await expect(as(ids.parentA, (q) => q("update public.learners set parent_id = $1", [ids.parentB]))).rejects.toThrow(/permission denied/);
    const renamed = await as(ids.parentB, async (q) => (await q("update public.learners set name = 'Hacked'")).rowCount);
    expect(renamed).toBe(0);
  });

  it("records who published what, and when", async () => {
    await as(ids.admin, (q) => q("update public.content_items set status = 'published', review_note = 'Looks good' where id = 'review-item'"), true);
    const { rows } = await db.query("select published_by, published_at from public.content_items where id = 'review-item'");
    expect(rows[0].published_by).toBe(ids.admin);
    expect(rows[0].published_at).not.toBeNull();
    const log = await as(ids.admin, async (q) => (await q("select from_status, to_status, note, changed_by from public.content_status_log where content_id = 'review-item' order by id")).rows);
    expect(log.at(-1)).toEqual({ from_status: "in_review", to_status: "published", note: "Looks good", changed_by: ids.admin });
    const parentLog = await as(ids.parentA, async (q) => (await q("select * from public.content_status_log")).rows);
    expect(parentLog).toHaveLength(0);
  });

  it("hides retired content from parents", async () => {
    await as(ids.admin, (q) => q("update public.content_items set status = 'retired' where id = 'published-item'"), true);
    const rows = await as(ids.parentA, async (q) => (await q("select id from public.content_items")).rows);
    expect(rows.map((r) => r.id)).toEqual(["lesson-two", "review-item"]);
  });

  it("allows at most 2 children per family", async () => {
    await as(ids.parentB, (q) => q("insert into public.learners (name) values ('Lerato'), ('Thabo')"), true);
    await expect(as(ids.parentB, (q) => q("insert into public.learners (name) values ('Derde')"))).rejects.toThrow(/learner_limit/);
    await expect(as(ids.parentB, (q) => q("select public.create_learner('Derde', null, 1::smallint, 1::smallint)"))).rejects.toThrow(/learner_limit/);
  });

  const record = (learner: string, content: string, wpm: number, fast = false) =>
    `select public.record_lesson_result('${learner}', '${content}', ${wpm}, ${fast}, 80::smallint, 90::smallint, 100::smallint, 60::smallint, 'lines', 300)`;

  it("saves a finished lesson and the child's new reading speed", async () => {
    const rone = (await db.query("select id from public.learners where name = 'Rone'")).rows[0].id;
    await as(ids.parentA, (q) => q(record(rone, "lesson-two", 95)), true);
    const rows = await as(ids.parentA, async (q) => (await q("select content_title, words_per_minute, comprehension_pct, vocabulary_pct from public.lesson_results")).rows);
    expect(rows).toEqual([{ content_title: "lesson-two", words_per_minute: 95, comprehension_pct: 80, vocabulary_pct: 60 }]);
    const speed = await as(ids.parentA, async (q) => (await q("select reading_wpm from public.learner_languages where learner_id = $1 and language = 'af'", [rone])).rows[0].reading_wpm);
    expect(speed).toBe(95);
    // An impossibly fast reading is saved, but does not change the speed.
    await as(ids.parentA, (q) => q(record(rone, "lesson-two", 500, true)), true);
    const after = await as(ids.parentA, async (q) => (await q("select reading_wpm from public.learner_languages where learner_id = $1 and language = 'af'", [rone])).rows[0].reading_wpm);
    expect(after).toBe(95);
  });

  it("only saves results for your own child and for published lessons", async () => {
    const rone = (await db.query("select id from public.learners where name = 'Rone'")).rows[0].id;
    await expect(as(ids.parentB, (q) => q(record(rone, "lesson-two", 90)))).rejects.toThrow(/not_your_learner/);
    await expect(as(ids.parentA, (q) => q(record(rone, "draft-item", 90)))).rejects.toThrow(/not_published/);
    await expect(
      as(ids.parentA, (q) => q("insert into public.lesson_results (learner_id, content_title, content_type, language, level) values ($1, 'x', 'lesson', 'af', 1)", [rone])),
    ).rejects.toThrow(/permission denied/);
    const others = await as(ids.parentB, async (q) => (await q("select * from public.lesson_results")).rows);
    expect(others).toHaveLength(0);
    const staff = await as(ids.admin, async (q) => (await q("select * from public.lesson_results")).rows);
    expect(staff).toHaveLength(0);
  });

  it("lets parents read the thresholds, but only the admin change them", async () => {
    const rows = await as(ids.parentB, async (q) => (await q("select value from public.app_settings where key = 'challenge_pass_pct'")).rows);
    expect(Number(rows[0].value)).toBe(80);
    const changed = await as(ids.parentB, async (q) => (await q("update public.app_settings set value = 10 where key = 'challenge_pass_pct'")).rowCount);
    expect(changed).toBe(0);
    const byAdmin = await as(ids.admin, async (q) => (await q("update public.app_settings set value = 80 where key = 'challenge_pass_pct'")).rowCount);
    expect(byAdmin).toBe(1);
  });

  it("lets parents choose settings for their own child only", async () => {
    const rone = (await db.query("select id from public.learners where name = 'Rone'")).rows[0].id;
    const own = await as(ids.parentA, async (q) => (await q("update public.learners set display_style = 'tint', eye_mode_fixed = 'pacer', level_up_mode = 'auto' where id = $1", [rone])).rowCount);
    expect(own).toBe(1);
    const other = await as(ids.parentB, async (q) => (await q("update public.learners set display_style = 'plain' where id = $1", [rone])).rowCount);
    expect(other).toBe(0);
  });

  it("runs a challenge lesson: pass moves the child up and tells the parent", async () => {
    const rone = (await db.query("select id from public.learners where name = 'Rone'")).rows[0].id;
    await as(
      ids.parentA,
      async (q) => {
        await q("update public.learner_languages set level = 1 where learner_id = $1 and language = 'af'", [rone]);
        const { rows } = await q("insert into public.level_requests (learner_id, language, from_level, to_level, status) values ($1, 'af', 1, 2, 'approved') returning id", [rone]);
        // Only one open request per child and language.
        await q("savepoint s");
        await expect(q("insert into public.level_requests (learner_id, language, from_level, to_level) values ($1, 'af', 1, 2)", [rone])).rejects.toThrow(/duplicate key/);
        await q("rollback to savepoint s");
        const passed = (await q("select public.finish_challenge($1, null, 85) as passed", [rows[0].id])).rows[0].passed;
        expect(passed).toBe(true);
      },
      true,
    );
    const level = (await db.query("select level from public.learner_languages where learner_id = $1 and language = 'af'", [rone])).rows[0].level;
    expect(level).toBe(2);
    const notes = await as(ids.parentA, async (q) => (await q("select kind, level from public.notifications")).rows);
    expect(notes).toEqual([{ kind: "moved_up", level: 2 }]);
    const othersNotes = await as(ids.parentB, async (q) => (await q("select * from public.notifications")).rows);
    expect(othersNotes).toHaveLength(0);
  });

  it("runs a challenge lesson: not passing keeps the level", async () => {
    const rone = (await db.query("select id from public.learners where name = 'Rone'")).rows[0].id;
    const passed = await as(ids.parentA, async (q) => {
      const { rows } = await q("insert into public.level_requests (learner_id, language, from_level, to_level, status) values ($1, 'af', 2, 3, 'approved') returning id", [rone]);
      return (await q("select public.finish_challenge($1, null, 60) as passed", [rows[0].id])).rows[0].passed;
    }, true);
    expect(passed).toBe(false);
    const level = (await db.query("select level from public.learner_languages where learner_id = $1 and language = 'af'", [rone])).rows[0].level;
    expect(level).toBe(2);
    await expect(as(ids.parentB, (q) => q("insert into public.level_requests (learner_id, language, from_level, to_level) values ($1, 'en', 1, 2)", [rone]))).rejects.toThrow(
      /row-level security/,
    );
  });

  it("protects the parent area with a PIN that locks after 5 wrong tries", async () => {
    await expect(as(ids.parentB, (q) => q("select public.set_parent_pin('12a4')"))).rejects.toThrow(/pin_must_be_4_digits/);
    expect(await as(ids.parentB, async (q) => (await q("select public.has_parent_pin() as h")).rows[0].h)).toBe(false);
    await as(ids.parentB, (q) => q("select public.set_parent_pin('2468')"), true);
    const check = (pin: string) => as(ids.parentB, async (q) => (await q("select public.check_parent_pin($1) as r", [pin])).rows[0].r, true);
    expect(await check("2468")).toBe("ok");
    for (let i = 0; i < 4; i++) expect(await check("0000")).toBe("wrong");
    expect(await check("0000")).toBe("locked");
    expect(await check("2468")).toBe("locked");
    // Another parent's PIN check is about their own account.
    expect(await as(ids.admin, async (q) => (await q("select public.check_parent_pin('2468') as r")).rows[0].r)).toBe("no_pin");
    const hash = (await db.query("select pin_hash from public.profiles where id = $1", [ids.parentB])).rows[0].pin_hash;
    expect(hash).not.toContain("2468");
    await expect(as(ids.parentB, (q) => q("update public.profiles set pin_failures = 0 where id = $1", [ids.parentB]))).rejects.toThrow(/permission denied/);
  });

  it("keeps 2 to 4 favourite topics per child, for the child's own parent only", async () => {
    const rone = (await db.query("select id from public.learners where name = 'Rone'")).rows[0].id;
    const add = (who: string, topic: string) => as(who, (q) => q("insert into public.learner_topics (learner_id, topic) values ($1, $2)", [rone, topic]), true);
    for (const t of ["animals", "space", "sport", "food"]) await add(ids.parentA, t);
    await expect(add(ids.parentA, "nature")).rejects.toThrow(/topic_limit/);
    await expect(add(ids.parentB, "nature")).rejects.toThrow(/row-level security/);
    const seen = await as(ids.parentB, async (q) => (await q("select * from public.learner_topics")).rows);
    expect(seen).toHaveLength(0);
  });

  it("handles topic requests: parent asks, admin links a topic, publishing makes it ready", async () => {
    const rone = (await db.query("select id from public.learners where name = 'Rone'")).rows[0].id;
    const level = (await db.query("select level from public.learner_languages where learner_id = $1 and language = 'en'", [rone])).rows[0].level;
    const id = await as(ids.parentA, async (q) => (await q("select public.request_topic('  Perde   en ponies ', $1, 'en') as id", [rone])).rows[0].id, true);
    const row = (await db.query("select * from public.topic_requests where id = $1", [id])).rows[0];
    expect(row).toMatchObject({ request: "Perde en ponies", language: "en", level, status: "received", parent_id: ids.parentA });

    // Only the parent's own child, and nobody else sees the request.
    await expect(as(ids.parentB, (q) => q("select public.request_topic('rugby', $1, 'en')", [rone]))).rejects.toThrow(/not_your_child/);
    expect(await as(ids.parentB, async (q) => (await q("select * from public.topic_requests")).rows)).toHaveLength(0);
    const changed = await as(ids.parentA, async (q) => (await q("update public.topic_requests set status = 'declined' where id = $1", [id])).rowCount, true);
    expect(changed).toBe(0);
    await expect(as(ids.parentA, (q) => q("insert into public.topic_requests (parent_id, request, language, level) values ($1, 'x x', 'en', 1)", [ids.parentA]))).rejects.toThrow(/permission denied/);

    // The admin adds a topic and links the request: "being prepared".
    await as(ids.admin, (q) => q("insert into public.topics (key, name_en, name_af, sort_order) values ('horses', 'Horses', 'Perde', 9)"), true);
    await as(ids.admin, (q) => q("update public.topic_requests set topic = 'horses' where id = $1", [id]), true);
    expect((await db.query("select status from public.topic_requests where id = $1", [id])).rows[0].status).toBe("preparing");

    // A draft does nothing; publishing a lesson at the child's level makes it ready and tells the parent.
    await as(
      ids.admin,
      (q) =>
        q(`insert into public.content_items (id, type, language, level, topic, status, title, data) values ('horse-1', 'lesson', 'en', $1, 'horses', 'draft', 'Horse', '{}')`, [level]),
      true,
    );
    expect((await db.query("select status from public.topic_requests where id = $1", [id])).rows[0].status).toBe("preparing");
    await as(ids.admin, (q) => q("update public.content_items set status = 'published' where id = 'horse-1'"), true);
    expect((await db.query("select status from public.topic_requests where id = $1", [id])).rows[0].status).toBe("ready");
    const notes = await as(ids.parentA, async (q) => (await q("select kind, topic_request_id from public.notifications where kind like 'topic_%'")).rows);
    expect(notes).toEqual([{ kind: "topic_ready", topic_request_id: id }]);

    // Declining tells the parent too, with the reply.
    const second = await as(ids.parentA, async (q) => (await q("select public.request_topic('Monster trucks', $1, 'af') as id", [rone])).rows[0].id, true);
    await as(ids.admin, (q) => q("update public.topic_requests set status = 'declined', reply = 'Sorry!' where id = $1", [second]), true);
    const kinds = await as(ids.parentA, async (q) => (await q("select kind from public.notifications where kind like 'topic_%' order by id")).rows.map((r) => r.kind));
    expect(kinds).toEqual(["topic_ready", "topic_declined"]);
  });

  it("shows visitors published articles only; only staff write articles", async () => {
    const drafts = (await db.query("select count(*)::int as n from public.articles where status = 'draft'")).rows[0].n;
    expect(drafts).toBe(12);
    // The later articles keep Afrikaans exactly (ê, ë, ô and 'n).
    const bilingual = (await db.query("select title, body from public.articles where slug = 'tweetalig-lees-afrikaans-en-engels'")).rows[0];
    expect(bilingual.title).toBe("Tweetalig grootword: lees in Afrikaans én Engels");
    expect(bilingual.body).toContain("ê, ë, ô en 'n");
    expect(await as(null, async (q) => (await q("select * from public.articles")).rows)).toHaveLength(0);
    await as(ids.admin, (q) => q("update public.articles set status = 'published' where slug = 'tips-for-parents'"), true);
    const visible = await as(null, async (q) => (await q("select slug, published_at from public.articles")).rows);
    expect(visible.map((r) => r.slug)).toEqual(["tips-for-parents"]);
    expect(visible[0].published_at).not.toBeNull();
    expect(await as(ids.parentB, async (q) => (await q("select slug from public.articles")).rows)).toHaveLength(1);
    await expect(as(ids.parentB, (q) => q("insert into public.articles (slug, language, title) values ('x', 'en', 'X')"))).rejects.toThrow(/row-level security/);
    await expect(as(null, (q) => q("update public.articles set title = 'Hacked'"))).rejects.toThrow(/permission denied/);
    const afrikaans = (await db.query("select title, summary from public.articles where slug = 'hoe-kinders-leer-lees'")).rows[0];
    expect(afrikaans.summary).toContain("'n hele paar");
  });

  it("keeps game time per child for the child's own parent only", async () => {
    const rone = (await db.query("select id from public.learners where name = 'Rone'")).rows[0].id;
    await as(ids.parentA, (q) => q("insert into public.game_sessions (learner_id, game, language, level, seconds, words_played, words_won) values ($1, 'galgie', 'af', 1, 120, 3, 2)", [rone]), true);
    await expect(
      as(ids.parentB, (q) => q("insert into public.game_sessions (learner_id, game, language, level, seconds) values ($1, 'galgie', 'af', 1, 60)", [rone])),
    ).rejects.toThrow(/row-level security/);
    expect(await as(ids.parentB, async (q) => (await q("select * from public.game_sessions")).rows)).toHaveLength(0);
    expect(await as(ids.parentA, async (q) => (await q("select seconds from public.game_sessions")).rows)).toEqual([{ seconds: 120 }]);
  });

  it("remembers eye-game difficulty per child, for the child's own parent only", async () => {
    const rone = (await db.query("select id from public.learners where name = 'Rone'")).rows[0].id;
    const save = (who: string, step: number) =>
      as(who, (q) => q("insert into public.game_progress (learner_id, game, step) values ($1, 'vuurvliegie', $2) on conflict (learner_id, game) do update set step = excluded.step", [rone, step]), true);
    await save(ids.parentA, 3);
    await save(ids.parentA, 4);
    await expect(save(ids.parentB, 9)).rejects.toThrow(/row-level security/);
    await expect(save(ids.parentA, 25)).rejects.toThrow(/check constraint/);
    expect(await as(ids.parentA, async (q) => (await q("select step from public.game_progress")).rows)).toEqual([{ step: 4 }]);
    expect(await as(ids.parentB, async (q) => (await q("select step from public.game_progress")).rows)).toHaveLength(0);
    await as(ids.parentA, (q) => q("insert into public.game_sessions (learner_id, game, language, level, seconds, words_played, words_won) values ($1, 'soek', 'en', 1, 80, 3, 3)", [rone]), true);
    await expect(as(ids.parentA, (q) => q("insert into public.game_sessions (learner_id, game, language, level, seconds) values ($1, 'snake', 'en', 1, 80)", [rone]))).rejects.toThrow(/check constraint/);
  });

  it("lets anyone view word-card pictures, but only staff add or remove them", async () => {
    const id = await as(ids.admin, async (q) => (await q("insert into public.pictures (data, source) values ('AAAA', 'test') returning id")).rows[0].id, true);
    expect(await as(null, async (q) => (await q("select data from public.pictures where id = $1", [id])).rows)).toEqual([{ data: "AAAA" }]);
    await expect(as(ids.parentB, (q) => q("insert into public.pictures (data) values ('BBBB')"))).rejects.toThrow(/row-level security/);
    await expect(as(null, (q) => q("insert into public.pictures (data) values ('BBBB')"))).rejects.toThrow(/permission denied/);
    const removed = await as(ids.parentB, async (q) => (await q("delete from public.pictures where id = $1", [id])).rowCount, true);
    expect(removed).toBe(0);
    expect(await as(ids.admin, async (q) => (await q("delete from public.pictures where id = $1", [id])).rowCount, true)).toBe(1);
  });

  it("gives one free lesson per child once charging is on; pilot and paid-up families carry on", async () => {
    const fam = "00000000-0000-0000-0000-0000000000c1";
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'fam@example.com', '{}')", [fam]);
    await db.query("insert into public.content_items (id, type, language, level, topic, status, title, data) values ('pay-item', 'lesson', 'af', 1, 'animals', 'published', 'Pay', '{}')");
    const child = await as(fam, async (q) => (await q("select public.create_learner('Lerato', 2::smallint, 1::smallint, 1::smallint) as id")).rows[0].id, true);
    const lesson = (who: string, id = "pay-item") =>
      as(
        who,
        (q) => q("select public.record_lesson_result($1, $2, 80, false, 80::smallint, 80::smallint, 80::smallint, 80::smallint, null, 60, false)", [child, id]),
        true,
      );
    const may = async (who: string) => (await as(who, async (q) => (await q("select public.learner_may_continue($1) as ok", [child])).rows[0].ok)) as boolean;
    const game = (who: string) => as(who, (q) => q("insert into public.game_sessions (learner_id, game, language, level, seconds) values ($1, 'galgie', 'af', 1, 30)", [child]), true);

    // Charging off (the pilot): everything is free.
    await lesson(fam);
    await lesson(fam);
    expect(await may(fam)).toBe(true);

    // Charging on: this child has used the free lesson.
    await db.query("update public.app_settings set value = 1 where key = 'billing_on'");
    try {
      expect(await may(fam)).toBe(false);
      await expect(lesson(fam)).rejects.toThrow(/subscription_needed/);
      await expect(game(fam)).rejects.toThrow(/row-level security/);
      // Never answers for someone else's child.
      expect(await may(ids.parentA)).toBe(false);

      // A new child still gets one free lesson, then must stop.
      const second = await as(fam, async (q) => (await q("select public.create_learner('Thabo', 1::smallint, 1::smallint, 1::smallint) as id")).rows[0].id, true);
      const saveFor = (id: string) =>
        as(fam, (q) => q("select public.record_lesson_result($1, 'pay-item', 80, false, 80::smallint, 80::smallint, 80::smallint, 80::smallint, null, 60, false)", [id]), true);
      await saveFor(second);
      await expect(saveFor(second)).rejects.toThrow(/subscription_needed/);

      // Parents can't give themselves access.
      await expect(as(fam, (q) => q("insert into public.subscriptions (parent_id, pilot) values ($1, true)", [fam]))).rejects.toThrow(/permission denied/);

      // A pilot family carries on.
      await db.query("insert into public.subscriptions (parent_id, pilot) values ($1, true)", [fam]);
      expect(await may(fam)).toBe(true);
      await lesson(fam);
      await game(fam);

      // A paid-up family carries on; when the paid time runs out, it stops.
      await db.query("update public.subscriptions set pilot = false, status = 'active', paid_until = now() + interval '1 month' where parent_id = $1", [fam]);
      expect(await may(fam)).toBe(true);
      const mine = await as(fam, async (q) => (await q("select billing_on, has_access, status from public.my_access()")).rows[0]);
      expect(mine).toEqual({ billing_on: true, has_access: true, status: "active" });
      await db.query("update public.subscriptions set status = 'cancelled', paid_until = now() - interval '1 day' where parent_id = $1", [fam]);
      expect(await may(fam)).toBe(false);

      // Each parent sees only their own subscription; staff see all; nobody else sees payment events.
      expect(await as(ids.parentA, async (q) => (await q("select * from public.subscriptions")).rows)).toHaveLength(0);
      expect(await as(fam, async (q) => (await q("select * from public.subscriptions")).rows)).toHaveLength(1);
      expect(await as(ids.admin, async (q) => (await q("select * from public.subscriptions")).rows)).toHaveLength(1);
      await db.query("insert into public.payment_events (parent_id, payment_status) values ($1, 'COMPLETE')", [fam]);
      expect(await as(fam, async (q) => (await q("select * from public.payment_events")).rows)).toHaveLength(0);
      expect(await as(ids.admin, async (q) => (await q("select * from public.payment_events")).rows)).toHaveLength(1);
      await expect(as(null, (q) => q("select * from public.subscriptions"))).rejects.toThrow(/permission denied/);
    } finally {
      await db.query("update public.app_settings set value = 0 where key = 'billing_on'");
    }
    // Deleting the account removes the subscription and payment records too.
    await db.query("delete from auth.users where id = $1", [fam]);
    expect((await db.query("select count(*)::int as n from public.subscriptions")).rows[0].n).toBe(0);
    expect((await db.query("select count(*)::int as n from public.payment_events")).rows[0].n).toBe(0);
  });

  it("lets parents read the EFT banking details; only the admin changes them", async () => {
    await as(ids.admin, (q) => q("update public.eft_details set bank = 'FNB', account_number = '123' where id = 1"), true);
    expect(await as(ids.parentB, async (q) => (await q("select bank, account_number from public.eft_details")).rows)).toEqual([{ bank: "FNB", account_number: "123" }]);
    const changed = await as(ids.parentB, async (q) => (await q("update public.eft_details set account_number = '999' where id = 1")).rowCount, true);
    expect(changed).toBe(0);
    await expect(as(ids.parentB, (q) => q("insert into public.eft_details (id) values (1)"))).rejects.toThrow(/permission denied/);
    await expect(as(null, (q) => q("select * from public.eft_details"))).rejects.toThrow(/permission denied/);
    expect((await db.query("select account_number from public.eft_details")).rows[0].account_number).toBe("123");
  });

  it("keeps a parent's phone number for that parent and the admin only; only the admin sets the group link", async () => {
    // Parent A signs up with "invite me to the WhatsApp group" ticked.
    const meta = JSON.stringify({ display_name: "Wa", locale: "af", privacy_version: "2026-11", whatsapp_group: true });
    const waParent = "00000000-0000-0000-0000-0000000000aa";
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'wa@example.com', $2)", [waParent, meta]);
    expect((await db.query("select wants_group, phone from public.parent_contacts where parent_id = $1", [waParent])).rows).toEqual([{ wants_group: true, phone: null }]);
    expect((await db.query("select count(*)::int as n from public.parent_contacts where parent_id = $1", [ids.parentA])).rows[0].n).toBe(0);

    await as(waParent, (q) => q("update public.parent_contacts set phone = '+27821234567' where parent_id = $1", [waParent]), true);
    await as(ids.parentB, (q) => q("insert into public.parent_contacts (parent_id, wants_group) values ($1, false)", [ids.parentB]), true);
    expect(await as(ids.parentB, async (q) => (await q("select parent_id from public.parent_contacts")).rows)).toEqual([{ parent_id: ids.parentB }]);
    const changed = await as(ids.parentB, async (q) => (await q("update public.parent_contacts set phone = '+27820000000' where parent_id = $1", [waParent])).rowCount, true);
    expect(changed).toBe(0);
    await expect(as(ids.parentB, (q) => q("insert into public.parent_contacts (parent_id) values ($1)", [ids.parentA]))).rejects.toThrow(/row-level security/);
    await expect(as(waParent, (q) => q("update public.parent_contacts set phone = '082 123' where parent_id = $1", [waParent]))).rejects.toThrow(/check constraint/);
    expect((await as(ids.admin, async (q) => (await q("select phone from public.parent_contacts where parent_id = $1", [waParent])).rows))[0].phone).toBe("+27821234567");
    await expect(as(null, (q) => q("select * from public.parent_contacts"))).rejects.toThrow(/permission denied/);

    // The group link: parents read it, only the admin changes it, and only WhatsApp invite links are accepted.
    await as(ids.admin, (q) => q("update public.support_group set invite_link = 'https://chat.whatsapp.com/AbCdEf123456GhIjK' where id = 1"), true);
    expect(await as(ids.parentB, async (q) => (await q("select invite_link from public.support_group")).rows)).toEqual([{ invite_link: "https://chat.whatsapp.com/AbCdEf123456GhIjK" }]);
    expect(await as(ids.parentB, async (q) => (await q("update public.support_group set invite_link = '' where id = 1")).rowCount, true)).toBe(0);
    await expect(as(ids.admin, (q) => q("update public.support_group set invite_link = 'https://example.com/x' where id = 1"))).rejects.toThrow(/check constraint/);
    await expect(as(null, (q) => q("select * from public.support_group"))).rejects.toThrow(/permission denied/);

    // Deleting the account removes the number too.
    await db.query("delete from auth.users where id = $1", [waParent]);
    expect((await db.query("select count(*)::int as n from public.parent_contacts where parent_id = $1", [waParent])).rows[0].n).toBe(0);
  });

  it("shows Klankavontuur content to signed-in users only when published; staff see and change everything", async () => {
    const n = async (who: string | null, sql: string) => Number((await as(who, async (q) => (await q(sql)).rows))[0].n);
    // The imported content is there. Put one round in review, as the import does with flagged items.
    expect(Number((await db.query("select count(*) as n from public.klank_words")).rows[0].n)).toBeGreaterThan(200);
    await db.query("update public.klank_rounds set status = 'in_review' where id = (select min(id) from public.klank_rounds)");
    const review = Number((await db.query("select count(*) as n from public.klank_rounds where status = 'in_review'")).rows[0].n);
    expect(review).toBeGreaterThan(0);
    const all = Number((await db.query("select count(*) as n from public.klank_rounds")).rows[0].n);
    expect(await n(ids.parentA, "select count(*) as n from public.klank_rounds")).toBe(all - review);
    expect(await n(ids.parentA, "select count(*) as n from public.klank_rounds where status <> 'published'")).toBe(0);
    expect(await n(ids.admin, "select count(*) as n from public.klank_rounds")).toBe(all);
    // A draft word is hidden from parents, even asked for by name.
    await db.query("update public.klank_words set status = 'draft' where language = 'af' and level = 1 and word = 'kat'");
    expect(await n(ids.parentA, "select count(*) as n from public.klank_words where word = 'kat' and language = 'af'")).toBe(0);
    await db.query("update public.klank_words set status = 'published' where language = 'af' and level = 1 and word = 'kat'");
    // Parents can't add or change content; visitors can't read it at all.
    await expect(as(ids.parentA, (q) => q("insert into public.klank_words (language, level, word, chunks) values ('af', 1, 'zzz', '{z,z,z}')"))).rejects.toThrow(/row-level security/);
    expect(await as(ids.parentA, async (q) => (await q("update public.klank_words set image = 'x.webp' where word = 'kat'")).rowCount, true)).toBe(0);
    await expect(as(null, (q) => q("select * from public.klank_words"))).rejects.toThrow(/permission denied/);
    await expect(as(null, (q) => q("select * from public.klank_ui_text"))).rejects.toThrow(/permission denied/);
    // Afrikaans stays exactly as written.
    expect((await db.query("select word from public.klank_sight_words where language = 'af' and word = 'sê'")).rows).toHaveLength(1);
  });

  it("keeps Klankavontuur levels and sessions for the child's own parent only, with totals worked out by the database", async () => {
    const rone = (await db.query("select id from public.learners where name = 'Rone' and parent_id = $1", [ids.parentA])).rows[0].id;
    await db.query("update public.app_settings set value = 1 where key = 'klank_open'");
    // The parent sets a level; another family can neither see nor set it.
    await as(ids.parentA, (q) => q("insert into public.klank_child_levels (learner_id, language, level) values ($1, 'af', 2)", [rone]), true);
    await expect(as(ids.parentB, (q) => q("insert into public.klank_child_levels (learner_id, language, level) values ($1, 'en', 2)", [rone]))).rejects.toThrow(/row-level security/);
    expect(await as(ids.parentB, async (q) => (await q("select * from public.klank_child_levels")).rows)).toHaveLength(0);

    // A finished session is saved through the function, which works out the totals.
    const games = [
      { id: "mol", rounds: 3, first: 3, secs: 40, miss: [] },
      { id: "train", rounds: 4, first: 2, secs: 120, miss: ["kat", "s"] },
      { id: "bee", rounds: 3, first: 3, secs: 60, miss: [] },
    ];
    await as(ids.parentA, (q) => q("select public.record_klank_session($1, 'af', 2::smallint, $2::jsonb)", [rone, JSON.stringify(games)]), true);
    const saved = await as(ids.parentA, async (q) => (await q("select rounds, first_try, pct, seconds, practise from public.klank_sessions where learner_id = $1", [rone])).rows);
    expect(saved).toEqual([{ rounds: 10, first_try: 8, pct: 80, seconds: 220, practise: ["kat", "s"] }]);

    // Not for someone else's child, not with made-up games, and never written directly.
    await expect(as(ids.parentB, (q) => q("select public.record_klank_session($1, 'af', 1::smallint, $2::jsonb)", [rone, JSON.stringify(games)]))).rejects.toThrow(/not_your_child/);
    await expect(
      as(ids.parentA, (q) => q("select public.record_klank_session($1, 'af', 1::smallint, $2::jsonb)", [rone, JSON.stringify([{ id: "nope", rounds: 1, first: 1, secs: 1, miss: [] }])])),
    ).rejects.toThrow(/bad_game/);
    await expect(
      as(ids.parentA, (q) => q("select public.record_klank_session($1, 'af', 1::smallint, $2::jsonb)", [rone, JSON.stringify([{ id: "mol", rounds: 2, first: 5, secs: 1, miss: [] }])])),
    ).rejects.toThrow(/bad_game/);
    await expect(as(ids.parentA, (q) => q("insert into public.klank_sessions (learner_id, language, level, games, rounds, first_try, pct, seconds) values ($1, 'af', 1, '[{}]', 1, 1, 100, 1)", [rone]))).rejects.toThrow(/permission denied/);
    // Other families and staff don't see a child's sessions.
    expect(await as(ids.parentB, async (q) => (await q("select * from public.klank_sessions")).rows)).toHaveLength(0);
    expect(await as(ids.admin, async (q) => (await q("select * from public.klank_sessions")).rows)).toHaveLength(0);
  });

  it("gives each child one free Klankavontuur session, then needs Klankavontuur or both; pilot families only get Leesavontuur free", async () => {
    const setting = (key: string, value: number) => db.query("update public.app_settings set value = $2 where key = $1", [key, value]);
    const may = async (who: string, learner: string) => (await as(who, async (q) => (await q("select * from public.klank_may_play($1)", [learner])).rows))[0];
    const record = (who: string, learner: string) =>
      as(who, (q) => q("select public.record_klank_session($1, 'af', 1::smallint, $2::jsonb)", [learner, JSON.stringify([{ id: "mol", rounds: 3, first: 3, secs: 30, miss: [] }])]), true);
    // A new family for this test (the others already have two children).
    const fam = "00000000-0000-0000-0000-0000000000cc";
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'klank@example.com', '{\"privacy_version\": \"2026-12\"}')", [fam]);
    const kid = await as(fam, async (q) => (await q("insert into public.learners (name) values ('Klein') returning id")).rows[0].id, true);
    await setting("billing_on", 1);
    try {
      // Closed: only staff may play.
      await setting("klank_open", 0);
      expect(await may(fam, kid)).toEqual({ may_play: false, has_access: false, trial: false });
      await setting("klank_open", 1);
      // The free session, then a subscription is needed.
      expect(await may(fam, kid)).toEqual({ may_play: true, has_access: false, trial: true });
      await record(fam, kid);
      expect((await may(fam, kid)).may_play).toBe(false);
      await expect(record(fam, kid)).rejects.toThrow(/subscription_needed/);
      // A pilot family keeps Leesavontuur free, but not Klankavontuur.
      await db.query("insert into public.subscriptions (parent_id, pilot) values ($1, true) on conflict (parent_id) do update set pilot = true, paid_until = null, product = 'lees'", [fam]);
      expect((await may(fam, kid)).may_play).toBe(false);
      expect((await as(fam, async (q) => (await q("select * from public.my_access()")).rows))[0]).toMatchObject({ has_access: true, klank_access: false });
      // Paying for Klankavontuur opens it (and not Leesavontuur); both opens both.
      await db.query("update public.subscriptions set pilot = false, status = 'active', product = 'klank', paid_until = now() + interval '20 days' where parent_id = $1", [fam]);
      expect(await may(fam, kid)).toEqual({ may_play: true, has_access: true, trial: false });
      expect((await as(fam, async (q) => (await q("select * from public.my_access()")).rows))[0]).toMatchObject({ has_access: false, klank_access: true, product: "klank" });
      await db.query("update public.subscriptions set product = 'bundle' where parent_id = $1", [fam]);
      expect((await as(fam, async (q) => (await q("select * from public.my_access()")).rows))[0]).toMatchObject({ has_access: true, klank_access: true });
      // Leesavontuur only: Klankavontuur is locked after the free session.
      await db.query("update public.subscriptions set product = 'lees' where parent_id = $1", [fam]);
      expect((await may(fam, kid)).may_play).toBe(false);
      // Another family's child: never.
      expect((await may(ids.parentA, kid)).may_play).toBe(false);
      // Parents can't give themselves a product.
      expect(await as(fam, async (q) => (await q("update public.subscriptions set product = 'bundle'")).rowCount, true).catch(() => 0)).toBe(0);
    } finally {
      await setting("billing_on", 0);
      await db.query("delete from public.subscriptions where parent_id = $1", [fam]);
      await db.query("delete from auth.users where id = $1", [fam]);
    }
  });

  it("keeps Klankavontuur's unknown words for staff only, with nothing about the child; uploads replace a file with a new version", async () => {
    const rows = (who: string, sql: string) => as(who, async (q) => (await q(sql)).rows);
    // A family's device adds words (cleaned up, duplicates and non-words left out); a word seen again counts up.
    await as(ids.parentA, (q) => q("select public.record_klank_unknown('af', 1::smallint, array['Sok', 'sok', 'x', '<b>', 'baie'])"), true);
    await as(ids.parentB, (q) => q("select public.record_klank_unknown('af', 1::smallint, array['sok'])"), true);
    const list = (await db.query("select word, times, status from public.klank_unknown_words order by word")).rows;
    expect(list).toEqual([
      { word: "baie", times: 1, status: "new" },
      { word: "sok", times: 2, status: "new" },
    ]);
    // Only the word, language, level and dates are kept.
    const cols = (await db.query("select column_name from information_schema.columns where table_name = 'klank_unknown_words' order by column_name")).rows.map((r) => r.column_name);
    expect(cols).toEqual(["first_seen", "language", "last_seen", "level", "status", "times", "word"]);
    // Parents can't read, add or change the list directly; visitors can't use the function; staff manage it.
    expect(await rows(ids.parentA, "select * from public.klank_unknown_words")).toHaveLength(0);
    await expect(as(ids.parentA, (q) => q("insert into public.klank_unknown_words (language, level, word) values ('af', 1, 'zz')"))).rejects.toThrow(/permission denied/);
    await expect(as(null, (q) => q("select public.record_klank_unknown('af', 1::smallint, array['kat'])"))).rejects.toThrow(/permission denied/);
    expect(await rows(ids.admin, "select * from public.klank_unknown_words")).toHaveLength(2);
    expect(await as(ids.admin, async (q) => (await q("update public.klank_unknown_words set status = 'ignored' where word = 'baie'")).rowCount, true)).toBe(1);
    // An upload must be complete (file, type and time together); parents can't upload.
    await expect(db.query("update public.klank_media set data = 'AAAA' where path = (select min(path) from public.klank_media)")).rejects.toThrow(/klank_media_upload_complete/);
    const path = (await db.query("select min(path) as p from public.klank_media where kind = 'image'")).rows[0].p;
    expect(await as(ids.parentA, async (q) => (await q("update public.klank_media set data = 'AAAA', mime = 'image/webp', uploaded_at = now() where path = $1", [path])).rowCount, true)).toBe(0);
    expect(
      await as(ids.admin, async (q) => (await q("update public.klank_media set data = 'AAAA', mime = 'image/webp', uploaded_at = now(), version = version + 1 where path = $1", [path])).rowCount, true),
    ).toBe(1);
    expect((await db.query("select version from public.klank_media where path = $1", [path])).rows[0].version).toBe(2);
  });

  it("deletes a family's children when the account is deleted", async () => {
    await db.query("delete from auth.users where id = $1", [ids.parentA]);
    const { rows } = await db.query("select count(*)::int as n from public.learners where parent_id = $1", [ids.parentA]);
    expect(rows[0].n).toBe(0);
    const results = await db.query("select count(*)::int as n from public.lesson_results");
    expect(results.rows[0].n).toBe(0);
  });
});
