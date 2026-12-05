import catalog from "../catalog/movies.json";
import {
  migrateLegacy,
  PROFILE_IDS,
  validateRecord,
  visibleRecords,
  type StoredRecord,
} from "../app/server/ritual-model";
const movies = new Set(catalog.map((movie) => movie.id));
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
const fromRow = (row: any): StoredRecord => ({
  id: row.id,
  type: row.kind,
  revision: row.revision,
  data: JSON.parse(row.payload),
  updatedAt: row.updated_at,
});

export async function ritualApi(
  request: Request,
  db: D1Database,
): Promise<Response> {
  const url = new URL(request.url);
  const actor = url.searchParams.get("profile") || "";
  if (!PROFILE_IDS.includes(actor))
    return json({ error: "Selecione quem está usando." }, 400);
  const read = async (id: string) => {
    const row = await db
      .prepare("SELECT * FROM ritual_records WHERE id=?")
      .bind(id)
      .first();
    return row ? fromRow(row) : null;
  };
  try {
    if (request.method === "GET" && url.pathname === "/api/ritual") {
      const marker = await read("migration:v1");
      if (!marker) {
        const old = await db
          .prepare("SELECT payload FROM room_state WHERE id=1")
          .first<{ payload: string }>();
        const records = migrateLegacy(old ? JSON.parse(old.payload) : {});
        const now = new Date().toISOString();
        for (let start = 0; start < records.length; start += 50)
          await db.batch(
            records
              .slice(start, start + 50)
              .map((r) =>
                db
                  .prepare(
                    "INSERT OR IGNORE INTO ritual_records(id,kind,revision,payload,updated_at,last_mutation_id) VALUES (?,?,1,?,?,?)",
                  )
                  .bind(r.id, r.type, JSON.stringify(r.data), now, "migration"),
              ),
          );
        await db
          .prepare(
            "INSERT OR IGNORE INTO ritual_records(id,kind,revision,payload,updated_at,last_mutation_id) VALUES ('migration:v1','migration',1,'{}',?,'migration')",
          )
          .bind(now)
          .run();
      }
      for (const [profileId, name] of [
        ["p1", "Sérgio"],
        ["p2", "Alissa"],
      ])
        await db
          .prepare(
            "INSERT OR IGNORE INTO ritual_records(id,kind,revision,payload,updated_at,last_mutation_id) VALUES (?,'profile',1,?,?,'initial')",
          )
          .bind(
            "profile:" + profileId,
            JSON.stringify({ profileId, name }),
            new Date().toISOString(),
          )
          .run();
      const all = await db
        .prepare("SELECT * FROM ritual_records WHERE kind!='migration'")
        .all();
      return json({ records: visibleRecords(all.results.map(fromRow), actor) });
    }
    if (request.method !== "PUT" || url.pathname !== "/api/ritual/record")
      return json({ error: "Rota indisponível." }, 404);
    if (request.headers.get("Origin") !== url.origin)
      return json({ error: "Origem não permitida." }, 403);
    const raw = await request.text();
    if (raw.length > 100000)
      return json({ error: "Registro grande demais." }, 413);
    const input = JSON.parse(raw);
    if (
      !Number.isSafeInteger(input.expectedRevision) ||
      input.expectedRevision < 0 ||
      typeof input.mutationId !== "string" ||
      !/^[\w-]{1,100}$/.test(input.mutationId)
    )
      return json({ error: "Revisão inválida." }, 400);
    const record = validateRecord(input.record, movies, actor);
    const current = await db
      .prepare("SELECT * FROM ritual_records WHERE id=?")
      .bind(record.id)
      .first<any>();
    if (current?.last_mutation_id === input.mutationId) {
      if (current.payload !== JSON.stringify(record.data))
        return json({ error: "Identificador de operação já utilizado." }, 400);
      return json({ record: fromRow(current) });
    }
    if ((current?.revision || 0) !== input.expectedRevision)
      return json(
        {
          error: "Este registro mudou em outro aparelho.",
          record: current ? fromRow(current) : null,
        },
        409,
      );
    if (current && current.kind !== record.type)
      return json({ error: "Tipo imutável." }, 400);
    if (record.type === "review" && !(await read(record.data.sessionId)))
      return json({ error: "Sessão não encontrada." }, 400);
    if (
      record.type === "session" &&
      current &&
      JSON.parse(current.payload).movieId !== record.data.movieId
    )
      return json({ error: "O filme da sessão não pode ser alterado." }, 400);
    const now = new Date().toISOString();
    const row =
      input.expectedRevision === 0
        ? await db
            .prepare(
              "INSERT INTO ritual_records(id,kind,revision,payload,updated_at,last_mutation_id) VALUES (?,?,1,?,?,?) ON CONFLICT(id) DO NOTHING RETURNING *",
            )
            .bind(
              record.id,
              record.type,
              JSON.stringify(record.data),
              now,
              input.mutationId,
            )
            .first()
        : await db
            .prepare(
              "UPDATE ritual_records SET payload=?,revision=revision+1,updated_at=?,last_mutation_id=? WHERE id=? AND revision=? RETURNING *",
            )
            .bind(
              JSON.stringify(record.data),
              now,
              input.mutationId,
              record.id,
              input.expectedRevision,
            )
            .first();
    if (!row)
      return json(
        {
          error: "Este registro mudou em outro aparelho.",
          record: await read(record.id),
        },
        409,
      );
    return json({ record: fromRow(row) });
  } catch (error) {
    if (
      error instanceof SyntaxError ||
      (error instanceof Error &&
        /inválid|grande|encontrada/.test(error.message))
    )
      return json({ error: error.message }, 400);
    return json(
      {
        error:
          "Não foi possível acessar os dados. Suas alterações ficam neste aparelho.",
      },
      503,
    );
  }
}
