/// <reference types="@cloudflare/workers-types" />
/*
 * Bússola Coletiva — Worker dos Sites do Freebuff (Fase 1).
 * Mesmas rotas /api do server.ts (Express local), sem disco:
 * salas e presença/limites no D1, cópias antigas no R2.
 * Chaves de IA vêm de env (Secrets dos Sites), nunca do código.
 */
import type { CouncilSession, Declaration, SessionAction } from './src/types';
import {
  applyAction as applyRule,
  evaluateBell,
  evaluateStageAdvance,
  exampleExpired,
  requiresHostBadge,
  pendingRequests,
  pruneRequests,
  REQUEST_TTL_MS,
  sessionDigest,
  buildLocalDeclaration,
  ATA_RULES,
  findProvider,
  roomAIChoice,
  type AIProvider,
  type RuleContext,
} from './src/rules';
import { parseProviders, aiDefault, callProvider, LIMITS, ERR, makeRoomCode, mirrorPrompt, emptySessionFields, APP_VERSION } from './src/shared';
import { createRealtimeTicket, publishRealtime } from './freebuff-realtime/server.js';

interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  ASSETS: Fetcher;
  REALTIME?: any;
  APP_ORIGIN?: string;
  AI_PROVIDERS?: string;
  AI_DEFAULT?: string;
  AI_MODEL?: string;
  AI_API_KEY?: string;
  AI_BASE_URL?: string;
}

// Tempo real dos Sites: canal gerenciado, sem chave de conta no código.
// O aviso diz só "a sala mudou" (com a versão). Quem recebe, busca a sala
// de novo e recebe a sua versão (história oculta/pedidos filtrados como já era).
// Sem REALTIME (local antigo), o aviso é ignorado e a tela usa a busca de reserva.
async function publishChanged(env: Env, code: string, version?: number) {
  if (!env.REALTIME) return;
  try {
    await publishRealtime(env as any, {
      room: `bussola:${code}`,
      event: 'room-changed',
      data: { code, version: version ?? null },
    });
  } catch (error) {
    console.error('Aviso tempo real falhou:', error instanceof Error ? error.message : 'falha desconhecida');
  }
}

function appOrigin(request: Request, env: Env, url: URL) {
  // Origem guardada no servidor (Sites). Nunca o Host do pedido.
  if (env.APP_ORIGIN) return env.APP_ORIGIN.replace(/\/+$/, '');
  return url.origin;
}

const BACKUP_KEEP = LIMITS.backupKeep;
const HOST_ABSENT_MS = LIMITS.hostAbsentMs;
const KEY_WINDOW_MS = LIMITS.keyWindowMs;
const KEY_MAX_FAILS = LIMITS.keyMaxFails;
const MAX_ROOMS = 200;
const CREATE_WINDOW_MS = 60 * 60_000;
const CREATE_MAX_PER_IP = 20;
const PRESENCE_TOUCH_MIN_MS = 30_000;

function now() {
  return Date.now();
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/* ------------------------------------------------------------------ */
/* Segredos e códigos                                                  */
/* ------------------------------------------------------------------ */

function newSecret(bytes = 16) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  let s = '';
  arr.forEach((b) => {
    s += String.fromCharCode(b);
  });
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

async function sha256hex(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* ------------------------------------------------------------------ */
/* D1: salas, presença e limite de tentativas                          */
/* ------------------------------------------------------------------ */

let schemaReady: Promise<void> | null = null;

function ensureSchema(env: Env) {
  if (!schemaReady) {
    schemaReady = (async () => {
      await env.DB.prepare(
        'CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL)',
      ).run();
      await env.DB.prepare(
        'CREATE TABLE IF NOT EXISTS presence (room_code TEXT NOT NULL, player_id TEXT NOT NULL, seen_at INTEGER NOT NULL, PRIMARY KEY (room_code, player_id))',
      ).run();
      await env.DB.prepare(
        'CREATE TABLE IF NOT EXISTS key_fails (ip TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)',
      ).run();
      await env.DB.prepare(
        'CREATE TABLE IF NOT EXISTS room_creates (ip TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)',
      ).run();
    })();
  }
  return schemaReady;
}

type LoadedRow = { data: string; session: CouncilSession; updatedAt: number };

async function loadRoomRow(env: Env, code: string): Promise<LoadedRow | null> {
  const row = await env.DB.prepare('SELECT data, updated_at FROM rooms WHERE code = ?').bind(code).first<{ data: string; updated_at: number }>();
  if (!row?.data) return null;
  try {
    const session = JSON.parse(row.data) as CouncilSession;
    // Migração: sala gravada antes da separação entre forças e pessoas.
    // As forças antigas ficam intactas; a lista de pessoas nasce vazia.
    if (!Array.isArray(session.people)) session.people = [];
    return { data: row.data, session, updatedAt: Number(row.updated_at ?? now()) };
  } catch (error) {
    console.error(`Sala ${code} ilegível no banco, mantida lá:`, error instanceof Error ? error.message : 'erro desconhecido');
    return null;
  }
}

async function roomCount(env: Env) {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM rooms').first<{ n: number }>();
  return row?.n ?? 0;
}

async function deleteRoomRows(env: Env, code: string) {
  await env.DB.prepare('DELETE FROM presence WHERE room_code = ?').bind(code).run();
  await env.DB.prepare('DELETE FROM rooms WHERE code = ?').bind(code).run();
}

/**
 * Sala de exemplo vencida: apaga sozinha no acesso. Sem cron nos Sites,
 * é o carregamento da sala que cobra o prazo — e ninguém entra nela vencida.
 */
async function sweepExample(env: Env, code: string, loaded: LoadedRow): Promise<boolean> {
  if (!loaded.session.example) return false;
  // updatedAt é a última gravação: sala de exemplo quase não muda sozinha.
  const since = loaded.session.createdAt ?? loaded.updatedAt;
  if (!exampleExpired(loaded.session, now(), since)) return false;
  await deleteRoomRows(env, code);
  const ctx = (globalThis as any).__bussolaCtx;
  if (ctx?.waitUntil) ctx.waitUntil(publishChanged(env, code));
  else void publishChanged(env, code);
  return true;
}

async function loadPresence(env: Env, code: string) {
  const map = new Map<string, number>();
  const { results } = await env.DB.prepare('SELECT player_id, seen_at FROM presence WHERE room_code = ?')
    .bind(code)
    .all<{ player_id: string; seen_at: number }>();
  for (const r of results ?? []) map.set(r.player_id, r.seen_at);
  return map;
}

function ruleCtx(session: CouncilSession, presenceMap: Map<string, number>, providers: AIProvider[]): RuleContext {
  return {
    providers,
    newId: () => crypto.randomUUID(),
    touch: (playerId: string) => presenceMap.set(playerId, now()),
    hostOnline: () => hostOnline(session, presenceMap),
    now: () => now(),
  };
}

async function touchDb(env: Env, code: string, playerId: string | null | undefined, presenceMap?: Map<string, number>) {
  if (!playerId) return;
  const t = now();
  // Leitura não precisa gravar toda vez. Presença vale por 90s;
  // grava só se já passou tempo suficiente desde o último toque.
  if (presenceMap) {
    const last = presenceMap.get(playerId) ?? 0;
    if (t - last < PRESENCE_TOUCH_MIN_MS) return;
  }
  await env.DB.prepare(
    'INSERT INTO presence (room_code, player_id, seen_at) VALUES (?, ?, ?) ON CONFLICT(room_code, player_id) DO UPDATE SET seen_at = excluded.seen_at',
  )
    .bind(code, playerId, t)
    .run();
  presenceMap?.set(playerId, t);
}

async function createBlocked(env: Env, ip: string) {
  if ((await roomCount(env)) >= MAX_ROOMS) return true;
  const row = await env.DB.prepare('SELECT count, reset_at FROM room_creates WHERE ip = ?').bind(ip).first<{ count: number; reset_at: number }>();
  if (!row) return false;
  if (now() > row.reset_at) {
    await env.DB.prepare('DELETE FROM room_creates WHERE ip = ?').bind(ip).run();
    return false;
  }
  return row.count >= CREATE_MAX_PER_IP;
}

async function noteCreate(env: Env, ip: string) {
  const row = await env.DB.prepare('SELECT count, reset_at FROM room_creates WHERE ip = ?').bind(ip).first<{ count: number; reset_at: number }>();
  if (!row || now() > row.reset_at) {
    await env.DB.prepare(
      'INSERT INTO room_creates (ip, count, reset_at) VALUES (?, 1, ?) ON CONFLICT(ip) DO UPDATE SET count = 1, reset_at = excluded.reset_at',
    )
      .bind(ip, now() + CREATE_WINDOW_MS)
      .run();
    return;
  }
  await env.DB.prepare('UPDATE room_creates SET count = count + 1 WHERE ip = ?').bind(ip).run();
}

function isPresent(presenceMap: Map<string, number>, playerId: string | null) {
  if (!playerId) return false;
  const seen = presenceMap.get(playerId);
  return Boolean(seen && now() - seen < HOST_ABSENT_MS);
}

function hostOnline(session: CouncilSession, presenceMap: Map<string, number>) {
  if (!session.hostId) return false;
  if (!session.players.some((p) => p.id === session.hostId)) return false;
  return isPresent(presenceMap, session.hostId);
}

async function keyBlocked(env: Env, ip: string) {
  const row = await env.DB.prepare('SELECT count, reset_at FROM key_fails WHERE ip = ?').bind(ip).first<{ count: number; reset_at: number }>();
  if (!row) return false;
  if (now() > row.reset_at) {
    await env.DB.prepare('DELETE FROM key_fails WHERE ip = ?').bind(ip).run();
    return false;
  }
  return row.count >= KEY_MAX_FAILS;
}

async function noteKeyFail(env: Env, ip: string) {
  const row = await env.DB.prepare('SELECT count, reset_at FROM key_fails WHERE ip = ?').bind(ip).first<{ count: number; reset_at: number }>();
  if (!row || now() > row.reset_at) {
    await env.DB.prepare(
      'INSERT INTO key_fails (ip, count, reset_at) VALUES (?, 1, ?) ON CONFLICT(ip) DO UPDATE SET count = 1, reset_at = excluded.reset_at',
    )
      .bind(ip, now() + KEY_WINDOW_MS)
      .run();
    return;
  }
  await env.DB.prepare('UPDATE key_fails SET count = count + 1 WHERE ip = ?').bind(ip).run();
}

async function clearKeyFails(env: Env, ip: string) {
  await env.DB.prepare('DELETE FROM key_fails WHERE ip = ?').bind(ip).run();
}

/* ------------------------------------------------------------------ */
/* R2: cópias antigas de cada sala (antes de sobrescrever)             */
/* ------------------------------------------------------------------ */

async function backupToR2(env: Env, code: string, content: string) {
  if (!env.FILES) return;
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    await env.FILES.put(`backups/${code}/${stamp}.json`, content, {
      httpMetadata: { contentType: 'application/json' },
    });
    const listed = await env.FILES.list({ prefix: `backups/${code}/` });
    const keys = (listed.objects ?? []).map((o) => o.key).sort();
    const extra = keys.slice(0, Math.max(0, keys.length - BACKUP_KEEP));
    if (extra.length) {
      await Promise.all(extra.map((k) => env.FILES.delete(k).catch(() => undefined)));
    }
  } catch (error) {
    console.error('Falha ao gerar backup da sala:', error instanceof Error ? error.message : 'erro desconhecido');
  }
}

let lastSavedTs = 0;
function nextVersionTs() {
  // updated_at é a versão otimista: precisa avançar sempre, mesmo no mesmo milissegundo.
  lastSavedTs = Math.max(now(), lastSavedTs + 1);
  return lastSavedTs;
}

async function saveRoom(env: Env, session: CouncilSession, expectedUpdatedAt?: number | null) {
  const content = JSON.stringify(session, null, 2);
  const ts = nextVersionTs();
  // Corrida: duas ações ao mesmo tempo leem a mesma versão.
  // Só grava se a versão lida ainda é a atual; senão, devolve a versão nova.
  const result =
    expectedUpdatedAt === undefined
      ? await env.DB.prepare(
          'INSERT INTO rooms (code, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(code) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at',
        )
          .bind(session.code, content, ts)
          .run()
      : expectedUpdatedAt === null
        ? await env.DB.prepare('INSERT INTO rooms (code, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(code) DO NOTHING')
            .bind(session.code, content, ts)
            .run()
        : await env.DB.prepare(
            'UPDATE rooms SET data = ?, updated_at = ? WHERE code = ? AND updated_at = ?',
          )
            .bind(content, ts, session.code, expectedUpdatedAt)
            .run();
  const changed = Number((result as any)?.meta?.changes ?? 0);
  if (changed === 0) return null; // versão mudou: quem chamou relê e tenta de novo
  if (expectedUpdatedAt !== undefined) {
    // Aviso depois de gravar. Não atrasa a resposta de quem agiu.
    const ctx = (globalThis as any).__bussolaCtx;
    if (ctx?.waitUntil) ctx.waitUntil(publishChanged(env, session.code, ts));
    else void publishChanged(env, session.code, ts);
  }
  return ts;
}

// Roda `mutate` sobre a versão atual da sala. Se outra requisição gravar
// no meio, relê a sala nova e repete a ação — nada se perde em silêncio.
async function mutateRoom<T>(
  env: Env,
  code: string,
  mutate: (loaded: LoadedRow) => Promise<T> | T,
): Promise<{ value: T; row: LoadedRow } | null> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const loaded = await loadRoomRow(env, code);
    if (!loaded) return null;
    const value = await mutate(loaded);
    const ts = await saveRoom(env, loaded.session, loaded.updatedAt);
    if (ts !== null) return { value, row: { ...loaded, updatedAt: ts } };
  }
  return null;
}

async function newSession(env: Env, theme: string, example = false): Promise<CouncilSession> {
  let code = makeRoomCode();
  for (;;) {
    const existing = await env.DB.prepare('SELECT code FROM rooms WHERE code = ?').bind(code).first();
    if (!existing) break;
    code = makeRoomCode();
  }
  const session: CouncilSession = {
    id: crypto.randomUUID(),
    code,
    ...emptySessionFields(),
    theme,
    example,
    createdAt: now(),
    key: newSecret(),
    hostKey: newSecret(),
  };
  await saveRoom(env, session);
  return session;
}

// Entrada no canal de tempo real: só quem tem a chave da sala e está na sala.
// userId é o id da pessoa no jogo (nunca vem do navegador como número de conta).
async function handleRealtimeTicket(request: Request, env: Env, url: URL) {
  if (request.method !== 'POST') return json({ error: 'Método não permitido.' }, 405);
  const body = (await request.json().catch(() => ({}))) as Record<string, any>;
  const code = String(body.room || '').toUpperCase().replace(/^BUSSOLA:/, '').replace(/[^A-Z0-9]/g, '');
  const playerId = String(body.playerId || request.headers.get('x-player-id') || '');
  if (!code) return json({ error: 'Informe a sala.' }, 400);
  const loaded = await loadRoomRow(env, code);
  if (!loaded) return json({ error: ERR.roomNotFound }, 404);
  if (await sweepExample(env, code, loaded)) return json({ error: ERR.exampleExpired, gone: true, expired: true }, 410);
  const denied = roomKeyError(request.headers, loaded.session);
  if (denied) return json({ error: denied }, 403);
  if (!playerId || !loaded.session.players.some((p) => p.id === playerId)) {
    return json({ error: 'Você não está nesta sala.' }, 403);
  }
  if (!env.REALTIME) return json({ realtime: false }, 200);
  try {
    const ticket = await createRealtimeTicket(env as any, {
      room: `bussola:${code}`,
      userId: playerId,
      origin: appOrigin(request, env, url),
      publish: false,
      presence: false,
    });
    return json(ticket, 200);
  } catch (error) {
    // Canal indisponível: a tela segue com a busca de reserva.
    console.error('Ticket tempo real falhou:', error instanceof Error ? error.message : 'erro desconhecido');
    return json({ realtime: false }, 200);
  }
}

function roomKeyError(headers: Headers, session: CouncilSession) {
  if (!session.key) return null;
  if (String(headers.get('x-room-key') || '') === session.key) return null;
  return ERR.roomKey;
}

async function sessionSignature(session: CouncilSession) {
  return (await sha256hex(`${JSON.stringify(sessionDigest(session))}|${session.stage}`)).slice(0, 12);
}

async function serialize(
  session: CouncilSession,
  viewerId: string | null,
  presenceMap: Map<string, number>,
  providers: AIProvider[],
  def: string,
  version?: number,
): Promise<CouncilSession> {
  const declaration = session.declaration;
  const clean = { ...session };
  delete clean.key;
  delete clean.hostKey;
  return {
    ...clean,
    version,

    declarationStale: Boolean(declaration?.signature && declaration.signature !== (await sessionSignature(session))),
    hostOnline: hostOnline(session, presenceMap),
    aiInUse: roomAIChoice(session, providers, def),
    requests: viewerId && viewerId === session.hostId ? pendingRequests(session) : [],
    stories: session.stories.map((story) =>
      story.revealed || (viewerId && story.authorId === viewerId)
        ? story
        : { ...story, blindDraft: '', mirrored: null },
    ),
  };
}

/* ------------------------------------------------------------------ */
/* HTTP: mesmas rotas /api do servidor local                           */
/* ------------------------------------------------------------------ */

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  await ensureSchema(env);
  const providers = parseProviders(env);
  const def = aiDefault(env, providers);
  const path = url.pathname;
  const method = request.method;
  // A rota de ticket lê o corpo sozinha. Aqui não lê para não esvaziar o corpo.
  const body: Record<string, any> =
    method === 'POST' && path !== '/api/realtime/ticket'
      ? ((await request.json().catch(() => ({}))) as Record<string, any>)
      : {};
  const ip = request.headers.get('cf-connecting-ip') || 'sem-ip';

  const roomMatch = path.match(/^\/api\/rooms\/([^/]+)(?:\/(.*))?$/);

  if (path === '/api/health' && method === 'GET') {
    return json({ ok: true, version: APP_VERSION, rooms: await roomCount(env), ai: def, aiProviders: providers.length });
  }

  if (path === '/api/realtime/ticket') {
    return handleRealtimeTicket(request, env, url);
  }

  if (path === '/api/ai/options' && method === 'GET') {
    return json({ providers: providers.map(({ name, model, id }) => ({ name, model, id })), default: def });
  }

  if (path === '/api/rooms' && method === 'POST') {
    if (await createBlocked(env, ip)) {
      return json({ error: 'Limite de salas atingido. Tente mais tarde.' }, 429);
    }
    const theme = String(body.theme || '').slice(0, LIMITS.theme);
    // Sala de exemplo só nasce do botão da tela. Tema digitado não marca.
    const example = body.example === true && theme === 'Exemplo — pode apagar quando terminar';
    const session = await newSession(env, theme, example);
    await noteCreate(env, ip);
    const presenceMap = new Map<string, number>();
    return json({ session: await serialize(session, null, presenceMap, providers, def), key: session.key }, 201);
  }

  if (!roomMatch) return json({ error: 'Rota não encontrada.' }, 404);
  const code = decodeURIComponent(roomMatch[1]).toUpperCase();
  const rest = roomMatch[2] || '';
  const loaded = await loadRoomRow(env, code);
  if (!loaded) return json({ error: ERR.roomNotFound }, 404);
  // Prazo da sala de exemplo: vencida, apaga e não serve mais.
  if (await sweepExample(env, code, loaded)) {
    return json({ error: ERR.exampleExpired, gone: true, expired: true }, 410);
  }
  const session = loaded.session;
  const presenceMap = await loadPresence(env, code);
  const viewerId = request.headers.get('x-player-id') || null;

  const touchViewer = async () => {
    // Primeiro decide se grava no banco (com base no seen_at antigo),
    // depois atualiza a memória só para a resposta atual.
    await touchDb(env, code, viewerId, presenceMap);
    if (viewerId) presenceMap.set(viewerId, now());
  };

  // Apagar a sala: só quem conduz (chave da sala + crachá válidos).
  if (rest === '' && method === 'DELETE') {
    const denied = roomKeyError(request.headers, session);
    if (denied) return json({ error: denied }, 403);
    if (!session.hostKey || String(request.headers.get('x-host-key') || '') !== session.hostKey) {
      return json({ error: ERR.hostDeleteOnly }, 403);
    }
    await deleteRoomRows(env, code);
    const ctx = (globalThis as any).__bussolaCtx;
    if (ctx?.waitUntil) ctx.waitUntil(publishChanged(env, code));
    else void publishChanged(env, code);
    return json({ ok: true, code, deleted: true });
  }

  if (rest === '' && method === 'GET') {
    const denied = roomKeyError(request.headers, session);
    if (denied) return json({ error: denied }, 403);
    // Só grava se o sino mudou; senão é só leitura (sem corrida, sem escrita).
    if (evaluateBell(session, now()) || evaluateStageAdvance(session, now())) {
      const applied = await mutateRoom(env, code, (loaded) => {
        const changedBell = evaluateBell(loaded.session, now());
        const changedAdvance = evaluateStageAdvance(loaded.session, now());
        return changedBell || changedAdvance;
      });
      if (applied) session.cards = applied.row.session.cards; // mantém objeto atual
      // serializa a partir da versão gravada quando houve mudança
      await touchViewer();
      return json(await serialize(applied ? applied.row.session : session, viewerId, presenceMap, providers, def, applied?.row.updatedAt ?? loaded.updatedAt));
    }
    await touchViewer();
    return json(await serialize(session, viewerId, presenceMap, providers, def, loaded.updatedAt));
  }

  if (rest === 'join' && method === 'POST') {
    const denied = roomKeyError(request.headers, session);
    if (denied) {
      if (await keyBlocked(env, ip)) return json({ error: ERR.tooManyTries }, 429);
      await noteKeyFail(env, ip);
      return json({ error: denied }, 403);
    }
    await clearKeyFails(env, ip);
    const name = String(body.name || '').trim().slice(0, LIMITS.name);
    if (!name) return json({ error: ERR.nameNeeded }, 400);
    const result = await mutateRoom(env, code, async (loaded) => {
      const s = loaded.session;
      const seated = s.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
      if (seated) return { status: 409 as const, error: `O nome "${seated.name}" já está na mesa. Use outro nome ou apelido.` };
      const player = {
        id: crypto.randomUUID(),
        name,
        avatar: String(body.avatar || '🙂'),
        role: s.isSealed || body.role === 'listener' ? ('listener' as const) : ('councilor' as const),
        ready: false,
      };
      s.players.push(player);
      const becameHost = !s.hostId;
      if (becameHost) {
        s.hostId = player.id;
        s.hostKey = newSecret();
      }
      presenceMap.set(player.id, now());
      await touchDb(env, code, player.id);
      evaluateBell(s, now());
      return { status: 201 as const, player, becameHost, hostKey: s.hostKey };
    });
    if (!result) return json({ error: 'Sala ocupada agora. Tente de novo.' }, 409);
    const v = result.value;
    if (v.status === 409) return json({ error: v.error }, 409);
    return json(
      {
        playerId: v.player.id,
        session: await serialize(result.row.session, v.player.id, presenceMap, providers, def, result.row.updatedAt),
        ...(v.becameHost ? { hostKey: v.hostKey } : {}),
      },
      201,
    );
  }

  if (rest === 'actions' && method === 'POST') {
    const denied = roomKeyError(request.headers, session);
    if (denied) return json({ error: denied }, 403);
    const action = body as unknown as SessionAction;
    if (requiresHostBadge(session, action)) {
      if (!session.hostKey || String(request.headers.get('x-host-key') || '') !== session.hostKey) {
        return json({ error: ERR.hostOnly }, 403);
      }
    }
    const result = await mutateRoom(env, code, async (loaded) => {
      const s = loaded.session;
      // Revalida o crachá na versão nova: outra ação pode ter trocado o comando.
      if (requiresHostBadge(s, action)) {
        if (!s.hostKey || String(request.headers.get('x-host-key') || '') !== s.hostKey) {
          return { denied: true as const };
        }
      }
      const previousHost = s.hostId;
      const applied = applyRule(s, action, ruleCtx(s, presenceMap, providers));
      if (applied.rejected) return { denied: false as const, rejected: applied.rejected, rotated: false, hostKey: s.hostKey };
      const rotated = s.hostId !== previousHost;
      if (rotated) s.hostKey = newSecret();
      evaluateBell(s, now());
      evaluateStageAdvance(s, now());
      return { denied: false as const, rotated, hostKey: s.hostKey };
    });
    if (!result) return json({ error: 'Sala ocupada agora. Tente de novo.' }, 409);
    if (result.value.denied) return json({ error: ERR.hostOnly }, 403);
    if ('rejected' in result.value && result.value.rejected) return json({ error: result.value.rejected }, 400);
    await touchViewer();
    for (const p of result.row.session.players) {
      if (presenceMap.get(p.id) === now()) await touchDb(env, code, p.id);
    }
    return json({
      ...(await serialize(result.row.session, viewerId, presenceMap, providers, def, result.row.updatedAt)),
      ...(result.value.rotated ? { hostKey: result.value.hostKey } : {}),
    });
  }

  if (rest === 'request' && method === 'POST') {
    if (await keyBlocked(env, ip)) return json({ error: ERR.tooManyTries }, 429);
    const name = String(body.name || '').trim().slice(0, LIMITS.name);
    if (!name) return json({ error: ERR.nameNeeded }, 400);
    const result = await mutateRoom(env, code, (loaded) => {
      const s = loaded.session;
      if (s.players.some((p) => p.name.toLowerCase() === name.toLowerCase()))
        return { status: 409 as const, error: `O nome "${name}" já está na mesa. Use outro nome ou peça o link.` };
      pruneRequests(s, now());
      const pending = pendingRequests(s);
      if (pending.some((r) => r.name.toLowerCase() === name.toLowerCase()))
        return { status: 409 as const, error: 'Já existe um pedido com esse nome. Espere a resposta.' };
      if (pending.length >= 5) return { status: 429 as const, error: 'Muitos pedidos na fila. Peça o link da sala.' };
      const req = { id: crypto.randomUUID(), name, avatar: String(body.avatar || '🙂'), at: now(), status: 'pending' as const };
      s.requests = [...(s.requests ?? []), req];
      return { status: 201 as const, requestId: req.id };
    });
    if (!result) return json({ error: 'Sala ocupada agora. Tente de novo.' }, 409);
    if (result.value.status === 201) return json({ requestId: result.value.requestId }, 201);
    return json({ error: result.value.error }, result.value.status);
  }

  const requestStatusMatch = rest.match(/^request\/([^/]+)$/);
  if (requestStatusMatch && method === 'GET') {
    const requestId = decodeURIComponent(requestStatusMatch[1]);
    const req = (session.requests ?? []).find((item) => item.id === requestId);
    if (!req) return json({ status: 'expired', error: 'Este pedido expirou. Peça o link da sala.' }, 404);
    if (req.status === 'denied') {
      return json({ status: 'denied', note: 'Quem conduz a sala recusou seu pedido.' });
    }
    if (req.status === 'pending' && req.at <= now() - REQUEST_TTL_MS) {
      return json({ status: 'expired', error: 'Seu pedido expirou sem resposta. Peça de novo ou peça o link da sala.' }, 410);
    }
    if (req.status !== 'approved' || !req.playerId) return json({ status: 'pending' });
    return json({
      status: 'approved',
      playerId: req.playerId,
      key: session.key,
      session: await serialize(session, req.playerId, presenceMap, providers, def, loaded.updatedAt),
    });
  }

  if (rest === 'mirror' && method === 'POST') {
    const denied = roomKeyError(request.headers, session);
    if (denied) return json({ error: denied }, 403);
    const playerId = String(body.playerId || viewerId || '');
    const story = session.stories.find((s) => s.id === body.storyId);
    if (!story) return json({ error: 'Relato não encontrado.' }, 404);
    if (story.authorId !== playerId) return json({ error: 'Só o autor pode lapidar o próprio relato.' }, 403);
    if (story.revealed) return json({ error: 'Este relato já foi revelado à mesa.' }, 409);
    const prompt = mirrorPrompt(story.blindDraft);
    const choice = roomAIChoice(session, providers, def);
    const provider = findProvider(providers, choice);
    if (!provider) {
      return json({
        mirrored: story.blindDraft,
        source: 'local',
        note: 'Espelho local: sem modelo de IA configurado o relato é mantido como você escreveu.',
      });
    }
    const result = await callProvider(provider, prompt, 700);
    if (!result.ok) {
      console.error(`Espelho falhou (${result.status}).`);
      return json({
        mirrored: story.blindDraft,
        source: 'local',
        fallbackFrom: choice,
        note: `Espelho local: o provedor não respondeu. Seu relato segue como você escreveu — revise com as três checagens abaixo.`,
      });
    }
    const applied = await mutateRoom(env, code, (loaded) => {
      applyRule(loaded.session, { type: 'updateMirror', storyId: story.id, mirrored: result.text }, ruleCtx(loaded.session, presenceMap, providers));
      evaluateBell(loaded.session, now());
      return true;
    });
    if (!applied) return json({ error: 'Sala ocupada agora. Tente de novo.' }, 409);
    await touchDb(env, code, playerId);
    return json({ mirrored: result.text, source: choice, note: 'Relato lapidado pelo Espelho Empático.' });
  }

  if (rest === 'synthesize' && method === 'POST') {
    const denied = roomKeyError(request.headers, session);
    if (denied) return json({ error: denied }, 403);
    const signature = await sessionSignature(session);
    const localDeclaration = (extra: Partial<Declaration> = {}): Declaration => ({
      markdown: buildLocalDeclaration(session),
      generatedAt: new Date().toISOString(),
      source: 'local',
      signature,
      ...extra,
    });
    const choice = roomAIChoice(session, providers, def);
    const provider = findProvider(providers, choice);
    if (!provider) {
      const declaration = localDeclaration();
      const applied = await mutateRoom(env, code, (loaded) => { loaded.session.declaration = declaration; return true; });
      if (!applied) return json({ error: 'Sala ocupada agora. Tente de novo.' }, 409);
      return json(declaration);
    }
    const prompt = [...ATA_RULES, '', 'Dados da sessão (JSON):', JSON.stringify(sessionDigest(session), null, 2)].join('\n');
    const result = await callProvider(provider, prompt, 2048);
    if (!result.ok) {
      console.error(`Ata falhou (${result.status}).`);
      const declaration = localDeclaration({
        fallbackFrom: choice,
        warning: `O provedor falhou (HTTP ${result.status}). Esta ata foi gerada localmente.`,
      });
      session.declaration = declaration;
      const applied = await mutateRoom(env, code, (loaded) => { loaded.session.declaration = declaration; return true; });
      if (!applied) return json({ error: 'Sala ocupada agora. Tente de novo.' }, 409);
      return json(declaration);
    }
    const declaration: Declaration = {
      markdown: result.text,
      generatedAt: new Date().toISOString(),
      source: choice,
      signature,
    };
    session.declaration = declaration;
    const applied = await mutateRoom(env, code, (loaded) => { loaded.session.declaration = declaration; return true; });
    if (!applied) return json({ error: 'Sala ocupada agora. Tente de novo.' }, 409);
    return json(declaration);
  }

  return json({ error: 'Rota não encontrada.' }, 404);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/api/')) {
        (globalThis as any).__bussolaCtx = ctx;
        return await handleApi(request, env, url);
      }
      if (env.ASSETS) {
        const assetResponse = await env.ASSETS.fetch(request);
        if (assetResponse.status !== 404 || request.method !== 'GET') return assetResponse;
        // SPA: rota sem arquivo volta para o index.html.
        const indexRequest = new Request(new URL('/index.html', url.origin), request);
        return env.ASSETS.fetch(indexRequest);
      }
      return json({ error: 'Não encontrado.' }, 404);
    } catch (error) {
      console.error('Erro no Worker:', error instanceof Error ? error.message : 'falha desconhecida');
      return json({ error: 'Erro interno.' }, 500);
    }
  },
};
