import express from 'express';
import path from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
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
  findProvider as findProviderShared,
  roomAIChoice as roomAIChoiceShared,
  type AIProvider,
} from './src/rules';
import { parseProviders, aiDefault, callProvider, LIMITS, ERR, makeRoomCode, mirrorPrompt, emptySessionFields, APP_VERSION } from './src/shared';

const PORT = Number(process.env.PORT || 3000);
/* IA opcional: qualquer serviço compatível com a API de chat da OpenAI.
   AI_PROVIDERS (JSON) lista os provedores; sem ela o app roda 100% local. */

const AI_PROVIDERS = parseProviders(process.env);
/** Provedor padrão do servidor: AI_DEFAULT ou o primeiro da lista. */
const AI_DEFAULT = aiDefault(process.env, AI_PROVIDERS);

/** Escolha da sala. Sem escolha, ou com provedor que saiu da env, cai no padrão. */

function findProvider(id: string | null | undefined) {
  return findProviderShared(AI_PROVIDERS, id);
}
function roomAIChoice(session: CouncilSession) {
  return roomAIChoiceShared(session, AI_PROVIDERS, AI_DEFAULT);
}
function ruleCtx(session: CouncilSession) {
  return {
    providers: AI_PROVIDERS,
    newId: () => randomUUID(),
    touch: (playerId: string) => touch(session, playerId),
    hostOnline: () => hostOnline(session),
    now: () => now(),
  };
}

const rooms = new Map<string, CouncilSession>();
const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data', 'rooms');
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(process.cwd(), 'data', 'backups');
/** Quantas versões antigas de cada sala ficam guardadas no disco. */
const BACKUP_KEEP = LIMITS.backupKeep;
/** Sem sinal de vida por este tempo, a condução fica livre para outra pessoa. */
const HOST_ABSENT_MS = LIMITS.hostAbsentMs;

/* ------------------------------------------------------------------ */
/* Presença: só na memória, nunca gravada e nunca gera backup         */
/* ------------------------------------------------------------------ */

const presence = new Map<string, number>();

function presenceKey(session: CouncilSession, playerId: string) {
  return `${session.code}:${playerId}`;
}

function touch(session: CouncilSession, playerId: string | null | undefined) {
  if (playerId) presence.set(presenceKey(session, playerId), now());
}

/** Alguém está na sala agora? Sem registro = saiu. */
function isPresent(session: CouncilSession, playerId: string | null) {
  if (!playerId) return false;
  const seen = presence.get(presenceKey(session, playerId));
  return Boolean(seen && now() - seen < HOST_ABSENT_MS);
}

/** Quem conduz ainda está na sala? Sala vazia ou facilitador fora = condução livre. */
function hostOnline(session: CouncilSession) {
  if (!session.hostId) return false;
  if (!session.players.some((p) => p.id === session.hostId)) return false;
  return isPresent(session, session.hostId);
}

/* ------------------------------------------------------------------ */
/* Acesso: chave da sala (no link) e crachá de quem conduz            */
/* ------------------------------------------------------------------ */

function newSecret(bytes = 16) {
  return randomBytes(bytes).toString('base64url');
}

/** Link completo da sala. A chave vai no hash: não vai para o servidor nem para logs. */
function roomPath(session: CouncilSession) {
  return `/?sala=${session.code}#k=${session.key}`;
}

/** Limite de tentativas com chave errada, por IP, só na memória. */
const KEY_WINDOW_MS = LIMITS.keyWindowMs;
const KEY_MAX_FAILS = LIMITS.keyMaxFails;
const keyFails = new Map<string, { count: number; resetAt: number }>();

function keyBlocked(ip: string) {
  const entry = keyFails.get(ip);
  if (!entry) return false;
  if (now() > entry.resetAt) {
    keyFails.delete(ip);
    return false;
  }
  return entry.count >= KEY_MAX_FAILS;
}

function noteKeyFail(ip: string) {
  const entry = keyFails.get(ip);
  if (!entry || now() > entry.resetAt) {
    keyFails.set(ip, { count: 1, resetAt: now() + KEY_WINDOW_MS });
    return;
  }
  entry.count += 1;
}

/** Só a sala certa, com a chave certa, abre. */
function roomKeyError(req: express.Request, session: CouncilSession) {
  if (!session.key) return null;
  if (String(req.get('x-room-key') || '') === session.key) return null;
  return ERR.roomKey;
}

/* ------------------------------------------------------------------ */
/* Persistência: uma sala por arquivo, gravação atômica               */
/* ------------------------------------------------------------------ */

const saves = new Map<string, Promise<void>>();
/** Último conteúdo gravado de cada sala: serve de backup quando a mesa muda. */
const roomFiles = new Map<string, string>();

/** Guarda a versão anterior da sala em data/backups/<CODIGO>/ e apaga só as mais velhas. */
async function backupRoom(code: string, content: string) {
  const dir = path.join(BACKUP_DIR, code);
  await mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await writeFile(path.join(dir, `${stamp}.json`), content, 'utf8');
  const files = (await readdir(dir)).filter((file) => file.endsWith('.json')).sort();
  for (const old of files.slice(0, Math.max(0, files.length - BACKUP_KEEP))) {
    await unlink(path.join(dir, old)).catch(() => undefined);
  }
}

async function writeRoom(session: CouncilSession) {
  const file = path.join(DATA_DIR, `${session.code}.json`);
  const temp = `${file}.tmp`;
  const content = JSON.stringify(session, null, 2);
  const previous = roomFiles.get(session.code);
  // Antes de sobrescrever, guarda a versão que está no disco. Sem pulo: nada se perde.
  if (previous && previous !== content) {
    await backupRoom(session.code, previous).catch((error) =>
      console.error(`Falha ao gerar backup da sala ${session.code}:`, error),
    );
  }
  await writeFile(temp, content, 'utf8');
  await rename(temp, file);
  roomFiles.set(session.code, content);
}

/** Grava em fila por sala: a última versão sempre vence, sem arquivo pela metade. */
function saveRoom(session: CouncilSession) {
  const previous = saves.get(session.code) ?? Promise.resolve();
  const next = previous
    .then(() => writeRoom(session))
    .catch((error) => console.error(`Falha ao gravar a sala ${session.code}:`, error));
  saves.set(session.code, next);
}

/** Retoma as salas do disco. Arquivo ilegível fica onde está: nada é apagado. */
async function loadRooms() {
  await mkdir(DATA_DIR, { recursive: true });
  const files = await readdir(DATA_DIR).catch(() => [] as string[]);
  for (const file of files) {
    if (!file.endsWith('.json')) continue;
    try {
      const raw = await readFile(path.join(DATA_DIR, file), 'utf8');
      const session = JSON.parse(raw) as CouncilSession;
      if (!session?.code || !session.stage) throw new Error('sala sem código ou etapa');
      // Migração: sala antiga não tem pessoas separadas das forças.
      // Nada é descartado: as forças ficam como estão e a lista nasce vazia.
      let migrated = false;
      if (!Array.isArray(session.people)) {
        session.people = [];
        migrated = true;
      }
      rooms.set(session.code, session);
      roomFiles.set(session.code, raw);
      if (migrated) saveRoom(session);
      // Após reiniciar, todos contam como presentes por um tempo: quem conduz
      // não perde o comando só porque o servidor subiu de novo.
      for (const player of session.players) presence.set(presenceKey(session, player.id), now());
      // Sala antiga ganha chave agora. Sem a chave, ninguém abre sem o link novo.
      if (!session.key) {
        session.key = newSecret();
        if (!session.hostKey) session.hostKey = newSecret();
        saveRoom(session);
        console.log(`Sala ${session.code} ganhou chave. Novo link: ${roomPath(session)}`);
      } else if (!session.hostKey) {
        session.hostKey = newSecret();
        saveRoom(session);
      }
    } catch (error) {
      console.error(`Sala ilegível em ${file}, mantida no disco:`, error);
    }
  }
  console.log(`${rooms.size} sala(s) retomada(s) de ${DATA_DIR}`);
}

function now() {
  return Date.now();
}

function freshCode(): string {
  let code = makeRoomCode();
  while (rooms.has(code)) code = makeRoomCode();
  return code;
}

function newSession(theme: string, example = false): CouncilSession {
  const session: CouncilSession = {
    id: randomUUID(),
    code: freshCode(),
    ...emptySessionFields(),
    theme,
    example,
    createdAt: now(),
    // Segredos da sala: ficam só no disco e nunca saem no serialize.
    key: newSecret(),
    hostKey: newSecret(),
  };
  rooms.set(session.code, session);
  saveRoom(session);
  return session;
}

/** Rule of the bell: all active councilors ready -> 10s countdown -> sealed doors. */

function evaluateRoom(session: CouncilSession) {
  const changedBell = evaluateBell(session, now());
  const changedAdvance = evaluateStageAdvance(session, now());
  if (changedBell || changedAdvance) saveRoom(session);
}

function findRoom(codeParam: string): CouncilSession | undefined {
  return rooms.get(String(codeParam || '').toUpperCase());
}

async function deleteRoomFile(codeOrSession: string | CouncilSession) {
  const code = typeof codeOrSession === 'string' ? codeOrSession : codeOrSession.code;
  await (saves.get(code) ?? Promise.resolve()).catch(() => undefined);
  // Uma gravação pedida justo antes da remoção pode entrar na fila enquanto
  // esperamos: espera de novo, senão ela recria o arquivo depois do apagar.
  await (saves.get(code) ?? Promise.resolve()).catch(() => undefined);
  rooms.delete(code);
  roomFiles.delete(code);
  saves.delete(code);
  for (const key of [...presence.keys()]) {
    if (key.startsWith(`${code}:`)) presence.delete(key);
  }
  const file = path.join(DATA_DIR, `${code}.json`);
  await unlink(file).catch(() => undefined);
  await unlink(`${file}.tmp`).catch(() => undefined);
}

/**
 * Sala de exemplo vencida: apaga sozinha. Roda no carregamento e na
 * varredura periódica local — onde há acesso a quem entra, a sala some.
 * Também remove do disco sala de exemplo vencida que nunca entrou na
 * memória (ficou só o arquivo): sem isso, ela voltaria a cada reinício.
 */
async function sweepExpiredExamples() {
  for (const session of [...rooms.values()]) {
    if (exampleExpired(session, now(), session.createdAt)) await deleteRoomFile(session);
  }
  const files = await readdir(DATA_DIR).catch(() => [] as string[]);
  for (const file of files) {
    if (!file.endsWith('.json')) continue;
    const code = file.slice(0, -'.json'.length);
    if (rooms.has(code)) continue;
    try {
      const stale = JSON.parse(await readFile(path.join(DATA_DIR, file), 'utf8')) as CouncilSession;
      if (exampleExpired(stale, now(), stale.createdAt)) await deleteRoomFile(code);
    } catch {
      // Arquivo ilegível fora da memória: fica onde está, igual ao loadRooms.
    }
  }
}

/** Assinatura do conteúdo: muda quando a mesa muda, então a ata pode ficar velha. */
function sessionSignature(session: CouncilSession) {
  return createHash('sha256')
    .update(`${JSON.stringify(sessionDigest(session))}|${session.stage}`)
    .digest('hex')
    .slice(0, 12);
}

/** Cabine hermetica: rascunhos ocultos saem do servidor sem o texto. */
function serialize(session: CouncilSession, viewerId: string | null): CouncilSession {
  const declaration = session.declaration;
  const clean = { ...session };
  delete clean.key;
  delete clean.hostKey;
  return {
    ...clean,
    declarationStale: Boolean(declaration?.signature && declaration.signature !== sessionSignature(session)),
    hostOnline: hostOnline(session),
    aiInUse: roomAIChoice(session),
    // A fila de pedidos é da pessoa que conduz, e de mais ninguém.
    requests: viewerId && viewerId === session.hostId ? pendingRequests(session) : [],
    stories: session.stories.map((story) =>
      story.revealed || (viewerId && story.authorId === viewerId)
        ? story
        : { ...story, blindDraft: '', mirrored: null },
    ),
  };
}

/* ------------------------------------------------------------------ */
/* IA opcional: endpoint compatível com OpenAI (/chat/completions)    */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Declaração oficial: síntese com IA, com fallback local determinístico   */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* HTTP                                                               */
/* ------------------------------------------------------------------ */

async function start() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/rooms', (req, res) => {
    const theme = String(req.body?.theme || '').slice(0, LIMITS.theme);
    // Sala de exemplo só nasce do botão da tela. Tema digitado não marca.
    const example = req.body?.example === true && theme === 'Exemplo — pode apagar quando terminar';
    const session = newSession(theme, example);
    // A chave só aparece aqui e no link. Depois disso, só com ela.
    res.status(201).json({ session: serialize(session, null), key: session.key });
  });

  app.get('/api/rooms/:code', async (req, res) => {
    const session = findRoom(req.params.code);
    if (!session) {
      res.status(404).json({ error: ERR.roomNotFound });
      return;
    }
    if (exampleExpired(session, now(), session.createdAt)) {
      await deleteRoomFile(session);
      res.status(410).json({ error: ERR.exampleExpired, gone: true, expired: true });
      return;
    }
    const denied = roomKeyError(req, session);
    if (denied) {
      // Leitura não conta tentativa: uma aba sem chave fica em 403 e para.
      res.status(403).json({ error: denied });
      return;
    }
    evaluateRoom(session);
    touch(session, req.get('x-player-id'));
    res.json(serialize(session, req.get('x-player-id') || null));
  });

  // Apagar a sala: só quem conduz (chave da sala + crachá válidos), igual ao worker.
  app.delete('/api/rooms/:code', async (req, res) => {
    const session = findRoom(req.params.code);
    if (!session) {
      res.status(404).json({ error: ERR.roomNotFound });
      return;
    }
    const denied = roomKeyError(req, session);
    if (denied) {
      res.status(403).json({ error: denied });
      return;
    }
    if (!session.hostKey || String(req.get('x-host-key') || '') !== session.hostKey) {
      res.status(403).json({ error: ERR.hostDeleteOnly });
      return;
    }
    // Espera a gravação pendente acabar: senão ela recria o arquivo depois do apagar.
    await deleteRoomFile(session);
    res.json({ ok: true, code: session.code, deleted: true });
  });

  app.post('/api/rooms/:code/join', async (req, res) => {
    const session = findRoom(req.params.code);
    if (!session) {
      res.status(404).json({ error: ERR.roomNotFound });
      return;
    }
    if (exampleExpired(session, now(), session.createdAt)) {
      await deleteRoomFile(session);
      res.status(410).json({ error: ERR.exampleExpired, gone: true, expired: true });
      return;
    }
    const ip = req.ip || 'sem-ip';
    // Só a entrada na sala conta tentativa: é o passo que alguém repete.
    const denied = roomKeyError(req, session);
    if (denied) {
      if (keyBlocked(ip)) {
        res.status(429).json({ error: ERR.tooManyTries });
        return;
      }
      noteKeyFail(ip);
      res.status(403).json({ error: denied });
      return;
    }
    // Chave certa zera o contador: rede compartilhada não pune quem tem o link.
    keyFails.delete(ip);
    const name = String(req.body?.name || '').trim().slice(0, LIMITS.name);
    if (!name) {
      res.status(400).json({ error: ERR.nameNeeded });
      return;
    }
    // Cada nome é um crachá único: ninguém fala pela voz de outra pessoa.
    const seated = session.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (seated) {
      res.status(409).json({
        error: `O nome "${seated.name}" já está na mesa. Use outro nome ou apelido.`,
      });
      return;
    }
    const player = {
      id: randomUUID(),
      name,
      avatar: String(req.body?.avatar || '🙂'),
      role: session.isSealed || req.body?.role === 'listener' ? ('listener' as const) : ('councilor' as const),
      ready: false,
    };
    session.players.push(player);
    // Quem abre a sala conduz a expedição (pode voltar uma etapa).
    const becameHost = !session.hostId;
    if (becameHost) {
      session.hostId = player.id;
      // O crachá nasce com a primeira pessoa que entra na sala.
      session.hostKey = newSecret();
    }
    touch(session, player.id);
    evaluateRoom(session);
    saveRoom(session);
    res.status(201).json({
      playerId: player.id,
      session: serialize(session, player.id),
      ...(becameHost ? { hostKey: session.hostKey } : {}),
    });
  });

  app.post('/api/rooms/:code/actions', async (req, res) => {
    const session = findRoom(req.params.code);
    if (!session) {
      res.status(404).json({ error: ERR.roomNotFound });
      return;
    }
    if (exampleExpired(session, now(), session.createdAt)) {
      await deleteRoomFile(session);
      res.status(410).json({ error: ERR.exampleExpired, gone: true, expired: true });
      return;
    }
    const denied = roomKeyError(req, session);
    if (denied) {
      res.status(403).json({ error: denied });
      return;
    }
    const action = req.body as SessionAction;
    // O crachá não fica com a pessoa: fica com quem conduz.
    if (requiresHostBadge(session, action) && session.hostKey) {
      if (String(req.get('x-host-key') || '') !== session.hostKey) {
        res.status(403).json({ error: ERR.hostOnly });
        return;
      }
    }
    const previousHost = session.hostId;
    const result = applyRule(session, action, ruleCtx(session));
    if (result.rejected) {
      res.status(400).json({ error: result.rejected });
      return;
    }
    const rotated = session.hostId !== previousHost;
    if (rotated) session.hostKey = newSecret();
    evaluateRoom(session);
    touch(session, req.get('x-player-id'));
    saveRoom(session);
    res.json({
      ...serialize(session, req.get('x-player-id') || null),
      ...(rotated ? { hostKey: session.hostKey } : {}),
    });
  });

  /** Pedido de entrada de quem só tem o código. Não abre a sala sozinho. */
  app.post('/api/rooms/:code/request', (req, res) => {
    const session = findRoom(req.params.code);
    if (!session) {
      res.status(404).json({ error: ERR.roomNotFound });
      return;
    }
    const ip = req.ip || 'sem-ip';
    if (keyBlocked(ip)) {
      res.status(429).json({ error: ERR.tooManyTries });
      return;
    }
    const name = String(req.body?.name || '').trim().slice(0, LIMITS.name);
    if (!name) {
      res.status(400).json({ error: ERR.nameNeeded });
      return;
    }
    if (session.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      res.status(409).json({ error: `O nome "${name}" já está na mesa. Use outro nome ou peça o link.` });
      return;
    }
    pruneRequests(session, now());
    const pending = pendingRequests(session);
    if (pending.some((request) => request.name.toLowerCase() === name.toLowerCase())) {
      res.status(409).json({ error: 'Já existe um pedido com esse nome. Espere a resposta.' });
      return;
    }
    if (pending.length >= 5) {
      res.status(429).json({ error: 'Muitos pedidos na fila. Peça o link da sala.' });
      return;
    }
    const request = {
      id: randomUUID(),
      name,
      avatar: String(req.body?.avatar || '🙂'),
      at: now(),
      status: 'pending' as const,
    };
    session.requests = [...(session.requests ?? []), request];
    saveRoom(session);
    res.status(201).json({ requestId: request.id });
  });

  /** Quem pediu espera aqui. Aprovado = recebe a chave e entra. */
  app.get('/api/rooms/:code/request/:requestId', (req, res) => {
    const session = findRoom(req.params.code);
    if (!session) {
      res.status(404).json({ error: ERR.roomNotFound });
      return;
    }
    const request = (session.requests ?? []).find((item) => item.id === req.params.requestId);
    if (!request) {
      res.status(404).json({ status: 'expired', error: 'Este pedido expirou. Peça o link da sala.' });
      return;
    }
    if (request.status === 'denied') {
      res.json({ status: 'denied', note: 'Quem conduz a sala recusou seu pedido.' });
      return;
    }
    if (request.status === 'pending' && request.at <= now() - REQUEST_TTL_MS) {
      res.status(410).json({ status: 'expired', error: 'Seu pedido expirou sem resposta. Peça de novo ou peça o link da sala.' });
      return;
    }
    if (request.status !== 'approved' || !request.playerId) {
      res.json({ status: 'pending' });
      return;
    }
    res.json({
      status: 'approved',
      playerId: request.playerId,
      key: session.key,
      session: serialize(session, request.playerId),
    });
  });

  /** Espelho: com modelo de IA, reescreve o relato; sem modelo, devolve o texto como está. */
  app.post('/api/rooms/:code/mirror', async (req, res) => {
    const session = findRoom(req.params.code);
    if (!session) {
      res.status(404).json({ error: ERR.roomNotFound });
      return;
    }
    const denied = roomKeyError(req, session);
    if (denied) {
      res.status(403).json({ error: denied });
      return;
    }
    const playerId = String(req.body?.playerId || req.get('x-player-id') || '');
    const story = session.stories.find((s) => s.id === req.body?.storyId);
    if (!story) {
      res.status(404).json({ error: 'Relato não encontrado.' });
      return;
    }
    if (story.authorId !== playerId) {
      res.status(403).json({ error: 'Só o autor pode revisar o próprio relato.' });
      return;
    }
    if (story.revealed) {
      res.status(409).json({ error: 'Este relato já foi revelado à mesa.' });
      return;
    }

    const prompt = mirrorPrompt(story.blindDraft);

    const choice = roomAIChoice(session);
    const provider = findProvider(choice);
    if (!provider) {
      res.json({
        mirrored: story.blindDraft,
        source: 'local',
        note: 'Espelho local: sem modelo de IA, o relato fica como você escreveu.',
      });
      return;
    }
    const result = await callProvider(provider, prompt, 700);
    if (!result.ok) {
      // Provedor caiu: o espelho local assume, sem erro na cara de quem escreveu.
      console.error(`Espelho ${choice} falhou (${result.status}): ${result.message}`);
      res.json({
        mirrored: story.blindDraft,
        source: 'local',
        fallbackFrom: choice,
        note: `Espelho local: ${choice} não respondeu. Seu relato segue como você escreveu — revise com as três checagens abaixo.`,
      });
      return;
    }
    applyRule(session, { type: 'updateMirror', storyId: story.id, mirrored: result.text }, ruleCtx(session));
    evaluateRoom(session);
    touch(session, playerId);
    saveRoom(session);
    res.json({ mirrored: result.text, source: choice, note: 'Relato lapidado pelo Espelho Empático.' });
  });

  app.post('/api/rooms/:code/synthesize', async (req, res) => {
    const session = findRoom(req.params.code);
    if (!session) {
      res.status(404).json({ error: ERR.roomNotFound });
      return;
    }
    const denied = roomKeyError(req, session);
    if (denied) {
      res.status(403).json({ error: denied });
      return;
    }
    const saveDeclaration = (declaration: Declaration) => {
      session.declaration = declaration;
      saveRoom(session);
      res.json(declaration);
    };

    const localDeclaration = (extra: Partial<Declaration> = {}): Declaration => ({
      markdown: buildLocalDeclaration(session),
      generatedAt: new Date().toISOString(),
      source: 'local',
      signature: sessionSignature(session),
      ...extra,
    });

    const choice = roomAIChoice(session);
    const provider = findProvider(choice);
    if (!provider) {
      saveDeclaration(localDeclaration());
      return;
    }

    const prompt = [
      ...ATA_RULES,
      '',
      'Dados da sessão (JSON):',
      JSON.stringify(sessionDigest(session), null, 2),
    ].join('\n');

    const result = await callProvider(provider, prompt, 2048);
    if (!result.ok) {
      // Provedor caiu: a mesa não perde a ata. O local assume e registra a queda.
      console.error(`Ata ${choice} falhou (${result.status}): ${result.message}`);
      saveDeclaration(
        localDeclaration({
          fallbackFrom: choice,
          warning: `O provedor ${choice} falhou (HTTP ${result.status}). Esta ata foi gerada localmente.`,
        }),
      );
      return;
    }
    const declaration: Declaration = {
      markdown: result.text,
      generatedAt: new Date().toISOString(),
      source: choice,
      signature: sessionSignature(session),
    };
    session.declaration = declaration;
    saveRoom(session);
    res.json(declaration);
  });

  /** Opções de IA: só nome e modelo. Chave fica no servidor, sempre. */
  app.get('/api/ai/options', (_req, res) => {
    res.json({
      providers: AI_PROVIDERS.map(({ name, model, id }) => ({ name, model, id })),
      default: AI_DEFAULT,
    });
  });

  app.get('/api/health', (_req, res) => {
    void sweepExpiredExamples();
    res.json({ ok: true, version: APP_VERSION, rooms: rooms.size, ai: AI_DEFAULT, aiProviders: AI_PROVIDERS.length });
  });

  await loadRooms();
  // Sala de exemplo vencida some mesmo sem ninguém entrar nela (só no local;
  // em produção, Sites não tem cron: a expiração acontece no acesso à sala).
  // No carregamento, retira também a que sobrou só no disco.
  await sweepExpiredExamples();
  setInterval(() => void sweepExpiredExamples().catch(() => undefined), 60_000).unref?.();

  if (process.env.NODE_ENV === 'production') {
    const dist = path.join(process.cwd(), 'dist');
    app.use(express.static(dist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(dist, 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    // O preview passa por proxy: libere os domínios da plataforma, nunca todos.
    const allowedHosts = [
      ...['.freebuff.site', '.agent37.app'],
      ...(process.env.ALLOWED_HOSTS || '')
        .split(',')
        .map((host) => host.trim())
        .filter(Boolean),
    ];
    const vite = await createServer({
      server: { middlewareMode: true, allowedHosts },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bússola Coletiva em http://localhost:${PORT}`);
  });
}

start();
