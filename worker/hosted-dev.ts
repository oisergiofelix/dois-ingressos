import catalog from '../catalog/movies.json';
import { blankState, validateState } from '../app/server/state-model';
import { ritualApi } from './ritual-api';

const ids = new Set(catalog.map(movie => movie.id));
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

// Enabled only on the separate DEV Site. The platform controls visitor access.
// Its DB binding belongs to that Site; no production URL or credentials are used.
export async function hostedDevApi(request: Request, db: D1Database): Promise<Response> {
  const path = new URL(request.url).pathname;
  if (path.startsWith('/api/ritual')) return ritualApi(request, db);
  if (request.method === 'GET' && path === '/api/account') return json({
    canEdit: true, isOwner: true, signedIn: true, accountKey: 'hosted-dev',
    displayName: 'Teste', roomName: 'Desenvolvimento',
  });
  if (request.method === 'GET' && path === '/api/auth/config') return json({ development: true });
  if (request.method === 'GET' && path === '/api/catalog') return json(catalog);
  if (path !== '/api/state' || !['GET', 'PUT'].includes(request.method)) return json({ error: 'Rota indisponível no DEV.' }, 404);

  await db.prepare('INSERT OR IGNORE INTO room_state(id,revision,payload,updated_at) VALUES (1,0,?,?)')
    .bind(JSON.stringify(blankState()), new Date().toISOString()).run();
  const read = async () => {
    const row = await db.prepare('SELECT revision,payload FROM room_state WHERE id=1').first<{revision: number; payload: string}>();
    if (!row) throw new Error('Dev storage unavailable');
    return { revision: row.revision, state: JSON.parse(row.payload) };
  };
  if (request.method === 'GET') return json(await read());
  if (request.headers.get('Origin') !== new URL(request.url).origin) return json({ error: 'Origem não permitida.' }, 403);
  try {
    const text = await request.text();
    if (text.length > 2_000_000) return json({ error: 'Conteúdo grande demais.' }, 413);
    const input = JSON.parse(text);
    if (!Number.isSafeInteger(input.revision) || input.revision < 0) return json({ error: 'Versão inválida.' }, 400);
    const state = validateState(input.state, ids);
    const existing = await read();
    if (existing.revision !== input.revision) return json(existing, 409);
    for (const field of ['sessions', 'draws'] as const) {
      const incoming = new Set(state[field].map((item: {id: string}) => item.id));
      if (existing.state[field].some((item: {id: string}) => !incoming.has(item.id))) return json({ error: 'Preserve os registros existentes.' }, 400);
    }
    const updated = await db.prepare('UPDATE room_state SET payload=?,revision=revision+1,updated_at=? WHERE id=1 AND revision=? RETURNING revision')
      .bind(JSON.stringify(state), new Date().toISOString(), input.revision).first<{revision: number}>();
    return updated ? json({ revision: updated.revision, state }) : json(await read(), 409);
  } catch { return json({ error: 'Não foi possível salvar os dados de teste.' }, 400); }
}
