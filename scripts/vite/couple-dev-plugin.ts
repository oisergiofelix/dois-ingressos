import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Plugin } from "vite";
import { blankState, validateState } from "../../app/server/state-model";
import { ritualApi } from "../../worker/ritual-api";

// Explicit opt-in, dev server only. Never talks to the hosted database.
export function coupleDev(): Plugin {
  let queue: Promise<unknown> = Promise.resolve();
  return {
    name: "dois-ingressos-isolated-dev",
    apply: "serve",
    async configureServer(server) {
      if (process.env.DOIS_INGRESSOS_DEV !== "1") return;
      const directory = resolve(server.config.root, ".sites-runtime/dev");
      const file = resolve(directory, "state.json");
      const catalog = JSON.parse(
        await readFile(
          resolve(server.config.root, "catalog/movies.json"),
          "utf8",
        ),
      );
      const ids = new Set<number>(
        catalog.map((movie: { id: number }) => movie.id),
      );
      await mkdir(directory, { recursive: true });
      let saved: { revision: number; state: ReturnType<typeof validateState> };
      try {
        saved = JSON.parse(await readFile(file, "utf8"));
        saved.state = validateState(saved.state, ids);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        saved = { revision: 0, state: blankState() };
      }
      const { DatabaseSync } = await import("node:sqlite");
      const sqlite = new DatabaseSync(resolve(directory, "ritual.sqlite"));
      sqlite.exec(
        "CREATE TABLE IF NOT EXISTS local_migrations(name TEXT PRIMARY KEY)",
      );
      for (const name of (await readdir(resolve(server.config.root, "drizzle")))
        .filter((name) => name.endsWith(".sql"))
        .sort()) {
        if (
          sqlite
            .prepare("SELECT name FROM local_migrations WHERE name=?")
            .get(name)
        )
          continue;
        sqlite.exec("BEGIN");
        try {
          sqlite.exec(
            await readFile(
              resolve(server.config.root, "drizzle", name),
              "utf8",
            ),
          );
          sqlite
            .prepare("INSERT INTO local_migrations(name) VALUES (?)")
            .run(name);
          sqlite.exec("COMMIT");
        } catch (error) {
          sqlite.exec("ROLLBACK");
          throw error;
        }
      }
      sqlite
        .prepare(
          "INSERT OR IGNORE INTO room_state(id,revision,payload,updated_at) VALUES (1,?,?,?)",
        )
        .run(
          saved.revision,
          JSON.stringify(saved.state),
          new Date().toISOString(),
        );
      const localDb = {
        prepare(sql: string) {
          let values: any[] = [];
          return {
            bind(...args: any[]) {
              values = args;
              return this;
            },
            async run() {
              return sqlite.prepare(sql).run(...values);
            },
            async first() {
              return sqlite.prepare(sql).get(...values) || null;
            },
            async all() {
              return { results: sqlite.prepare(sql).all(...values) };
            },
          };
        },
        async batch(statements: any[]) {
          sqlite.exec("BEGIN");
          try {
            const results = [];
            for (const statement of statements)
              results.push(await statement.run());
            sqlite.exec("COMMIT");
            return results;
          } catch (error) {
            sqlite.exec("ROLLBACK");
            throw error;
          }
        },
      } as unknown as D1Database;
      server.httpServer?.on("close", () => sqlite.close());
      server.middlewares.use((request, response, next) => {
        const path = (request.url || "").split("?")[0];
        if (path.startsWith("/api/ritual")) {
          let raw = "";
          request.on("data", (chunk) => {
            raw += chunk;
            if (raw.length > 100000) request.destroy();
          });
          request.on("end", () => {
            queue = queue
              .then(async () => {
                const origin = "http://" + request.headers.host;
                const headers = new Headers();
                if (request.headers.origin)
                  headers.set("Origin", request.headers.origin);
                const incoming = new Request(origin + request.url, {
                  method: request.method,
                  headers,
                  ...(request.method === "PUT" ? { body: raw } : {}),
                });
                const result = await ritualApi(incoming, localDb);
                response.statusCode = result.status;
                result.headers.forEach((value, key) =>
                  response.setHeader(key, value),
                );
                response.end(await result.text());
              })
              .catch(() => {
                response.statusCode = 500;
                response.end(JSON.stringify({ error: "Dev indisponível." }));
              });
          });
          return;
        }
        if (request.method === "GET" && (path === "/" || path === "/ui.html")) {
          void readFile(resolve(server.config.root, "ui.html"), "utf8")
            .then((html) => {
              response.setHeader("Content-Type", "text/html; charset=utf-8");
              response.setHeader("Cache-Control", "no-store");
              response.end(
                html
                  .replace("<title>", "<title>DEV · ")
                  .replace(
                    '<body class="auth-loading">',
                    '<body class="auth-loading"><div style="position:relative;z-index:10000;padding:10px 16px;background:#ffe08a;color:#171717;font:600 14px system-ui;text-align:center" role="note">DEV · Dados de teste separados · Interface atual, antes da revisão</div>',
                  ),
              );
            })
            .catch(() => {
              response.statusCode = 500;
              response.end("Dev indisponível");
            });
          return;
        }
        if (!path.startsWith("/api/")) return next();
        const json = (data: unknown, code = 200) => {
          response.statusCode = code;
          response.setHeader("Content-Type", "application/json; charset=utf-8");
          response.setHeader("Cache-Control", "no-store");
          response.end(JSON.stringify(data));
        };
        if (request.method === "GET" && path === "/api/account") {
          return json({
            canEdit: true,
            isOwner: true,
            signedIn: true,
            accountKey: "isolated-dev",
            displayName: "Teste",
            roomName: "Ambiente de desenvolvimento",
          });
        }
        if (request.method === "GET" && path === "/api/auth/config")
          return json({ development: true });
        if (request.method === "GET" && path === "/api/catalog")
          return json(catalog);
        if (request.method === "GET" && path === "/api/state")
          return json(saved);
        if (request.method !== "PUT" || path !== "/api/state")
          return json({ error: "Rota indisponível no Dev isolado." }, 404);
        // LAN preview has no credentials. Reject browser requests from other origins.
        const origin = request.headers.origin;
        try {
          if (!origin || new URL(origin).host !== request.headers.host)
            return json({ error: "Origem não permitida." }, 403);
        } catch {
          return json({ error: "Origem não permitida." }, 403);
        }
        let body = "";
        request.on("data", (chunk) => {
          body += chunk;
          if (Buffer.byteLength(body) > 2_000_000) request.destroy();
        });
        request.on("end", () => {
          queue = queue
            .then(async () => {
              try {
                const input = JSON.parse(body);
                if (!Number.isSafeInteger(input.revision) || input.revision < 0)
                  return json({ error: "Versão inválida." }, 400);
                if (input.revision !== saved.revision) return json(saved, 409);
                const state = validateState(input.state, ids);
                for (const field of ["sessions", "draws"] as const) {
                  const incoming = new Set(
                    state[field].map((item: { id: string }) => item.id),
                  );
                  if (
                    saved.state[field].some(
                      (item: { id: string }) => !incoming.has(item.id),
                    )
                  )
                    return json(
                      { error: "Preserve os registros existentes." },
                      400,
                    );
                }
                const updated = { revision: saved.revision + 1, state };
                await writeFile(file + ".tmp", JSON.stringify(updated), {
                  mode: 0o600,
                });
                await rename(file + ".tmp", file);
                saved = updated;
                json(saved);
              } catch {
                json(
                  { error: "Não foi possível salvar os dados de teste." },
                  400,
                );
              }
            })
            .catch(() => json({ error: "Falha no ambiente de teste." }, 500));
        });
      });
    },
  };
}
