import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import ts from "typescript";
const asModule = (text) =>
  "data:text/javascript;base64," + Buffer.from(text).toString("base64");
const compile = (text) =>
  ts.transpileModule(text, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
const modelUrl = asModule(
  compile(
    readFileSync(
      new URL("../app/server/ritual-model.ts", import.meta.url),
      "utf8",
    ),
  ),
);
const { validateRecord, migrateLegacy } = await import(modelUrl);
const apiSource = readFileSync(
  new URL("../worker/ritual-api.ts", import.meta.url),
  "utf8",
)
  .replace(
    /import catalog from ['"]\.\.\/catalog\/movies\.json['"];?/,
    "const catalog = " +
      readFileSync(new URL("../catalog/movies.json", import.meta.url), "utf8") +
      ";",
  )
  .replace(/['"]\.\.\/app\/server\/ritual-model['"]/, JSON.stringify(modelUrl));
const { ritualApi } = await import(asModule(compile(apiSource)));
const stamp = "2026-12-05T12:00:00Z";
const session = (id = "session:test") => ({
  id,
  type: "session",
  data: {
    movieId: 20,
    status: "watched",
    createdAt: stamp,
    watchedOn: "2026-12-05",
    revealedAt: null,
    legacyNotes: "",
  },
});
function setup(legacy) {
  const sqlite = new DatabaseSync(":memory:");
  for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((n) => n.endsWith(".sql"))
    .sort())
    sqlite.exec(
      readFileSync(new URL("../drizzle/" + name, import.meta.url), "utf8"),
    );
  if (legacy)
    sqlite
      .prepare(
        "INSERT INTO room_state(id,revision,payload,updated_at) VALUES(1,0,?,?)",
      )
      .run(JSON.stringify(legacy), stamp);
  const db = {
    prepare(sql) {
      let params = [];
      return {
        bind(...args) {
          params = args;
          return this;
        },
        async run() {
          return sqlite.prepare(sql).run(...params);
        },
        async first() {
          return sqlite.prepare(sql).get(...params) || null;
        },
        async all() {
          return { results: sqlite.prepare(sql).all(...params) };
        },
      };
    },
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const result = [];
        for (const s of statements) result.push(await s.run());
        sqlite.exec("COMMIT");
        return result;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
  };
  let sequence = 0;
  const request = (path, actor = "p1", body, origin = "https://dev.example") =>
    ritualApi(
      new Request("https://dev.example" + path + "?profile=" + actor, {
        method: body ? "PUT" : "GET",
        headers: { Origin: origin },
        body: body ? JSON.stringify(body) : undefined,
      }),
      db,
    );
  const get = async (actor) => (await request("/api/ritual", actor)).json();
  const put = (
    record,
    actor = "p1",
    expectedRevision = 0,
    mutationId = "op-" + ++sequence,
  ) =>
    request("/api/ritual/record", actor, {
      record,
      expectedRevision,
      mutationId,
    });
  return { sqlite, get, put, request };
}
const review = (actor, text) => ({
  id: "review:session:test:" + actor,
  type: "review",
  data: {
    sessionId: "session:test",
    profileId: actor,
    text,
    rating: 4,
    status: "submitted",
    submittedAt: stamp,
  },
});

test("migrates existing shared notes without invented authors, preserves draws and next choice, once only", async () => {
  const legacy = {
    sessions: [
      {
        id: "old",
        movieId: 20,
        createdAt: stamp,
        watchedOn: "2026-12-01",
        notes: "Anotação original",
        undoneAt: null,
      },
    ],
    draws: [
      {
        id: "draw-old",
        movieId: 20,
        createdAt: stamp,
        decision: "accepted",
        eligibleMovieIds: [20],
        filters: { providers: ["MUBI"] },
      },
    ],
    nextMovieId: 31,
  };
  const x = setup(legacy);
  const first = await x.get("p1"),
    again = await x.get("p1");
  assert.equal(first.records.length, 5);
  assert.equal(again.records.length, 5);
  assert.equal(
    first.records.find((r) => r.id === "legacy:old").data.legacyNotes,
    "Anotação original",
  );
  assert.equal(first.records.filter((r) => r.type === "review").length, 0);
  assert.deepEqual(
    first.records.find((r) => r.type === "draw").data.filters.providers,
    ["MUBI"],
  );
  assert.equal(migrateLegacy(legacy).length, 3);
  x.sqlite.close();
});
test("two authors save independently, drafts stay hidden on server until explicit reveal", async () => {
  const x = setup();
  await x.get("p1");
  assert.equal((await x.put(session())).status, 200);
  await Promise.all([
    x.put(review("p1", "Minha opinião"), "p1"),
    x.put(review("p2", "Outra opinião"), "p2"),
  ]);
  let p1 = await x.get("p1");
  assert.equal(
    p1.records.find((r) => r.id.endsWith(":p1") && r.type === "review").data
      .text,
    "Minha opinião",
  );
  assert.equal(
    p1.records.find((r) => r.id.endsWith(":p2") && r.type === "review").data
      .text,
    undefined,
  );
  assert.equal(
    (await x.put({ ...review("p1", "Tentativa") }, "p2", 1)).status,
    400,
  );
  const revealed = session();
  revealed.data.revealedAt = stamp;
  await x.put(revealed, "p1", 1);
  p1 = await x.get("p1");
  assert.equal(
    p1.records.find((r) => r.id.endsWith(":p2") && r.type === "review").data
      .text,
    "Outra opinião",
  );
  x.sqlite.close();
});
test("stale same-record edits conflict without replacing data; retries are idempotent", async () => {
  const x = setup();
  await x.get("p1");
  await x.put(session());
  const r = review("p1", "Original");
  const first = await (await x.put(r, "p1", 0, "same-operation")).json();
  assert.equal(first.record.revision, 1);
  const retry = await (await x.put(r, "p1", 0, "same-operation")).json();
  assert.equal(retry.record.revision, 1);
  assert.equal(
    (await x.put(review("p1", "Different"), "p1", 0, "same-operation")).status,
    400,
  );
  const newer = review("p1", "Salvo em outro aparelho");
  assert.equal((await x.put(newer, "p1", 1)).status, 200);
  assert.equal(
    (await x.put(review("p1", "Edição antiga"), "p1", 1)).status,
    409,
  );
  const stored = (await x.get("p1")).records.find((r) => r.type === "review");
  assert.equal(stored.data.text, "Salvo em outro aparelho");
  assert.equal(stored.revision, 2);
  x.sqlite.close();
});
test("rewatches preserve previous sessions; different dates and notes remain independent", async () => {
  const x = setup();
  await x.get("p1");
  await x.put(session());
  await x.put(session("session:rewatch"));
  await x.put(review("p1", "Primeira vez"));
  const a = (await x.get("p1")).records;
  assert.equal(a.filter((r) => r.type === "session").length, 2);
  assert.equal(a.find((r) => r.type === "review").data.text, "Primeira vez");
  x.sqlite.close();
});
test("rejects cross-origin writes, broken dates, unsupported ratings, credential URLs and empty submissions", async () => {
  const x = setup();
  await x.get("p1");
  assert.equal(
    (
      await x.request(
        "/api/ritual/record",
        "p1",
        { record: session(), expectedRevision: 0, mutationId: "op" },
        "https://other.example",
      )
    ).status,
    403,
  );
  const invalid = session();
  invalid.data.watchedOn = "2026-02-31";
  assert.throws(() => validateRecord(invalid, new Set([20]), "p1"));
  assert.throws(() =>
    validateRecord(
      { ...review("p1", ""), data: { ...review("p1", "").data, rating: null } },
      new Set([20]),
      "p1",
    ),
  );
  const bad = review("p1", "text");
  bad.data.rating = 6;
  assert.throws(() => validateRecord(bad, new Set([20]), "p1"));
  assert.throws(() =>
    validateRecord(
      {
        id: "source:x",
        type: "source",
        data: {
          movieId: 20,
          url: "https://user:password@example.com",
          author: "Critic",
          publication: "Paper",
          argument: "",
          theme: "",
          date: "",
          language: "",
        },
      },
      new Set([20]),
      "p1",
    ),
  );
  x.sqlite.close();
});

test("persists each author comparison without touching the other review or losing original text", async () => {
  const x = setup();
  await x.get("p1");
  await x.put(session());
  for (const actor of ["p1", "p2"]) {
    const r = review(actor, "Opinião de " + actor);
    r.data.comparisons = [
      {
        url: "https://www.rogerebert.com/reviews/parasite-movie-review-2019",
        stance: actor === "p1" ? "agree" : "disagree",
        note: "Minha leitura de " + actor,
      },
    ];
    assert.equal((await x.put(r, actor)).status, 200);
  }
  const revealed = session();
  revealed.data.revealedAt = stamp;
  await x.put(revealed, "p1", 1);
  const all = (await x.get("p1")).records.filter((r) => r.type === "review");
  assert.equal(
    all.find((r) => r.data.profileId === "p1").data.comparisons[0].stance,
    "agree",
  );
  assert.equal(
    all.find((r) => r.data.profileId === "p2").data.comparisons[0].stance,
    "disagree",
  );
  assert.equal(
    all.find((r) => r.data.profileId === "p2").data.text,
    "Opinião de p2",
  );
  x.sqlite.close();
});
