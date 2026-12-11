import { useCallback, useEffect, useRef, useState } from 'react';
import { api, forgetRoomCredentials, getRoomKey, loadRoomCredentials, saveRoomKey, setViewerId } from './api';
import { connectRealtime } from '../freebuff-realtime/browser.js';
import { clearRoomDrafts } from './drafts';
import type { CouncilSession, Player, PlayerRole, SessionAction } from './types';
import ExpeditionHeader from './components/ExpeditionHeader';
import LobbyView from './components/LobbyView';
import DynamicBoardsView from './components/DynamicBoardsView';
import StoriesView from './components/StoriesView';
import RumsView from './components/RumsView';
import PactView from './components/PactView';
import DeclarationView from './components/DeclarationView';
import RequestAccess from './components/RequestAccess';

/**
 * Só abre a sala que vem no endereço. Sem `?sala=` no endereço, volta
 * para a tela inicial: abrir a raiz do site nunca entra sozinho numa sala.
 * A identidade (jogador, chave, crachá) fica só nesta aba, em
 * sessionStorage: duas abas não viram a mesma pessoa.
 */
function readRoomFromUrl(): string | null {
  const fromUrl = new URLSearchParams(window.location.search).get('sala');
  return fromUrl ? fromUrl.toUpperCase() : null;
}

export const EXAMPLE_THEME = 'Exemplo — pode apagar quando terminar';

export default function App() {
  const [code, setCode] = useState<string | null>(readRoomFromUrl);
  const [session, setSession] = useState<CouncilSession | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [aiProviders, setAiProviders] = useState<Array<{ name: string; model: string; id: string }>>([]);
  // Sem o link completo, não há o que buscar: para de tentar em vez de insistir.
  const [noKey, setNoKey] = useState(false);
  const [roomGone, setRoomGone] = useState(false);
  // Aviso discreto de pedido novo, sem tirar quem conduz do que está fazendo.
  const [toast, setToast] = useState<string | null>(null);
  const seenRequests = useRef<Set<string>>(new Set());
  const bellOpen = useRef(false);
  // Envio pendente de uma ação: o botão clicado mostra "enviando", os demais
  // botões de ação travam e um aviso no topo fica visível até o servidor confirmar.
  const [pendingType, setPendingType] = useState<string | null>(null);
  const pendingRef = useRef(false);
  const pending = pendingType !== null;
  const sessionVersionRef = useRef<number | undefined>(undefined);
  // Fim da contagem de avanço, lido pela busca de reserva sem reiniciar a conexão.
  const advanceEndsAtRef = useRef<number | null>(null);

  // Aplica a sala devolvida, sem deixar uma busca antiga (mais lenta) apagar
  // um resultado mais novo que já chegou pela resposta do POST de quem clicou.
  const applySession = useCallback((data: CouncilSession) => {
    const version = data.version;
    const current = sessionVersionRef.current;
    if (typeof version === 'number' && typeof current === 'number' && version < current) return;
    if (typeof version === 'number') sessionVersionRef.current = version;
    setSession(data);
  }, []);

  // identity is per room, saved locally on this browser only
  useEffect(() => {
    if (!code) {
      setPlayerId(null);
      return;
    }
    // O link traz a chave no hash: guarda neste navegador e usa nas chamadas.
    const fromLink = new URLSearchParams(window.location.hash.slice(1)).get('k');
    if (fromLink) saveRoomKey(code, fromLink);
    // Sempre recarrega o crachá salvo: sem ele, quem conduz perde os poderes ao recarregar.
    loadRoomCredentials(code);
    const stored = window.sessionStorage.getItem(`bussola:player:${code}`);
    setPlayerId(stored);
    setViewerId(stored);
    setRoomGone(false);
    sessionVersionRef.current = undefined;
    const url = new URL(window.location.href);
    url.searchParams.set('sala', code);
    window.history.replaceState({}, '', url);
  }, [code]);

  // Lista de provedores: só nome e modelo, nunca a chave.
  useEffect(() => {
    api
      .aiOptions()
      .then((data) => setAiProviders(data.providers))
      .catch(() => setAiProviders([]));
  }, []);

  useEffect(() => {
    const list = session?.requests ?? [];
    const fresh = list.filter((request) => !seenRequests.current.has(request.id));
    for (const request of list) seenRequests.current.add(request.id);
    if (fresh.length === 0) return;
    setToast(
      fresh.length === 1
        ? `🚪 ${fresh[0].name} quer entrar na sala`
        : `🚪 ${fresh.length} pessoas querem entrar na sala`,
    );
    const timer = window.setTimeout(() => setToast(null), 8000);
    return () => window.clearTimeout(timer);
  }, [session?.requests]);

  const refresh = useCallback(async () => {
    if (!code) return;
    try {
      const data = await api.getRoom(code);
      applySession(data);
      setError(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Não foi possível carregar a sala.';
      setError(message);
      if (message.startsWith('Esta sala pede convite')) setNoKey(true);
      if (message.startsWith('Sala não encontrada') || message.startsWith('Esta sala de exemplo expirou')) {
        setRoomGone(true);
        setSession(null);
      }
    }
  }, [code, applySession]);

  // Antes de entrar (check-in), ainda sem crachá: busca a sala para mostrar
  // o tema e saber se as portas selaram. Para assim que entra.
  useEffect(() => {
    if (!code || noKey || playerId || roomGone) return;
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [code, noKey, playerId, roomGone, refresh]);

  useEffect(() => {
    bellOpen.current = Boolean(session?.bellEndsAt && !session.isSealed);
  }, [session?.bellEndsAt, session?.isSealed]);

  useEffect(() => {
    advanceEndsAtRef.current = session?.stageAdvanceEndsAt ?? null;
  }, [session?.stageAdvanceEndsAt]);

  // No fim da contagem, uma busca só fecha o passo: nenhuma tela espera o
  // próximo tique da busca de reserva.
  useEffect(() => {
    const endsAt = session?.stageAdvanceEndsAt;
    if (!endsAt) return;
    const timer = window.setTimeout(() => void refresh(), Math.max(0, endsAt - Date.now()) + 200);
    return () => window.clearTimeout(timer);
  }, [session?.stageAdvanceEndsAt, refresh]);

  // Tempo real híbrido: uma conexão só. O aviso "a sala mudou" dispara uma
  // única busca. Se a conexão cair, volta a buscar a cada 5s até reconectar.
  // A busca de reserva é também o sinal de presença (quem conduz online).
  useEffect(() => {
    if (!code || noKey || !playerId) return;
    void refresh();
    let alive = true;
    let connected = false;
    let refreshTimer: number | undefined;
    const scheduleRefresh = (version?: number) => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        void refresh();
      }, 60);
      void version;
    };
    const connection = connectRealtime({
      room: `bussola:${code}`,
      ticketUrl: '/api/realtime/ticket',
      ticketHeaders: { 'x-room-key': getRoomKey() || '', 'x-player-id': playerId },
      ticketBody: { playerId },
      onStatus(status: string) {
        if (!alive) return;
        connected = status === 'connected';
        if (connected) void refresh();
      },
      onMessage(message) {
        if (!alive) return;
        if (message?.type === 'ready' || (message?.type === 'broadcast' && message?.event === 'room-changed')) {
          scheduleRefresh(message?.data?.version);
        }
      },
    });
    // Um relógio só: sem conexão ou ocioso busca a cada 5s, que cabe dentro
    // dos 10s da contagem (toda tela vê o passo); com a contagem correndo,
    // busca a cada 1s; com o sino aberto, a cada 2s. Aba oculta não busca.
    let lastPoll = 0;
    const advanceRunning = () => {
      const endsAt = advanceEndsAtRef.current;
      // Segura a busca curta um pouco depois do fim: é ela que fecha o passo.
      return typeof endsAt === 'number' && endsAt > Date.now() - 5000;
    };
    const poll = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      const due = advanceRunning() ? 1000 : bellOpen.current ? 2000 : 5000;
      if (now - lastPoll >= due) { lastPoll = now; void refresh(); }
    }, 1000);
    return () => {
      alive = false;
      connection.close();
      window.clearInterval(poll);
      window.clearTimeout(refreshTimer);
    };
  }, [code, noKey, playerId, refresh]);

  // Devolve true só quando o servidor confirma. Em erro, o texto digitado
  // fica intacto nos formulários: quem chama só limpa o campo no sucesso.
  // Enquanto um envio está pendente, outro clique é ignorado (sem duplicar).
  const act = useCallback(
    async (action: SessionAction): Promise<boolean> => {
      if (!code || pendingRef.current) return false;
      pendingRef.current = true;
      setPendingType(action.type);
      try {
        const data = await api.act(code, action);
        applySession(data);
        setError(null);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Ação recusada pelo servidor.');
        return false;
      } finally {
        pendingRef.current = false;
        setPendingType(null);
      }
    },
    [code, applySession],
  );

  const join = useCallback(
    async (name: string, avatar: string, role: PlayerRole) => {
      if (!code) return;
      setBusy(true);
      try {
        const data = await api.join(code, { name, avatar, role });
        window.sessionStorage.setItem(`bussola:player:${code}`, data.playerId);
        setPlayerId(data.playerId);
        setViewerId(data.playerId);
        applySession(data.session);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Não foi possível entrar.');
      } finally {
        setBusy(false);
      }
    },
    [code, applySession],
  );

  // Quem conduz aceitou: a chave da sala vem junto com o crachá de entrada.
  const approveAccess = useCallback(
    (id: string, roomKey: string, next: CouncilSession) => {
      if (!code) return;
      saveRoomKey(code, roomKey);
      window.sessionStorage.setItem(`bussola:player:${code}`, id);
      setPlayerId(id);
      setViewerId(id);
      applySession(next);
      setNoKey(false);
      setError(null);
    },
    [code],
  );

  const deleteRoom = useCallback(async () => {
    if (!code) return;
    try {
      await api.deleteRoom(code);
      clearRoomDrafts(code);
      window.sessionStorage.removeItem(`bussola:player:${code}`);
      window.sessionStorage.removeItem(`bussola:key:${code}`);
      window.sessionStorage.removeItem(`bussola:host:${code}`);
      sessionVersionRef.current = undefined;
      setSession(null);
      setPlayerId(null);
      setViewerId(null);
      setError(null);
      setNoKey(false);
      forgetRoomCredentials();
      const url = new URL(window.location.href);
      url.searchParams.delete('sala');
      url.hash = '';
      window.history.replaceState({}, '', url);
      setCode(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível apagar a sala.');
    }
  }, [code]);

  const leaveRoom = useCallback(() => {
    if (code) clearRoomDrafts(code);
    forgetRoomCredentials();
    const url = new URL(window.location.href);
    url.searchParams.delete('sala');
    url.hash = '';
    window.history.replaceState({}, '', url);
    setCode(null);
    sessionVersionRef.current = undefined;
    setSession(null);
    setError(null);
    setNoKey(false);
  }, [code]);

  if (!code) {
    return (
      <HomeScreen
        onEnter={(value, key) => {
          // Link colado já traz o convite: guarda antes de abrir a sala.
          if (key) saveRoomKey(value, key);
          setCode(value);
        }}
      />
    );
  }

  const me: Player | null = session?.players.find((p) => p.id === playerId) ?? null;

  return (
    <div className="app-shell">
      <ExpeditionHeader session={session} code={code} me={me} onAct={act} pending={pending} aiProviders={aiProviders} onDeleteRoom={deleteRoom} />
      {session?.theme === EXAMPLE_THEME && (
        <div className="banner banner-warn" role="status">
          Sala de exemplo descartável. Ela expira sozinha em 2 horas. Apague-a quando terminar de testar.
        </div>
      )}
      {pending && (
        <div className="banner banner-pending" role="status" aria-live="polite">
          <span>⏳ Enviando… sua alteração aparece aqui quando o servidor confirmar.</span>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <span>{toast}</span>
          <button type="button" className="btn-link" onClick={() => setToast(null)}>
            fechar
          </button>
        </div>
      )}
      {error && (
        <div className="banner banner-error">
          <span>{error}</span>
          <span className="row-actions">
            <button type="button" className="btn-link" onClick={leaveRoom}>
              sair da sala
            </button>
            <button type="button" className="btn-link" onClick={() => setError(null)}>
              fechar
            </button>
          </span>
        </div>
      )}
      {roomGone ? (
        <main className="stage-area">
          <section className="panel">
            <h2>Sala apagada</h2>
            <p className="muted">Esta sala foi apagada por quem conduzia. Não há mais nada aqui.</p>
            <button type="button" className="btn btn-primary" onClick={leaveRoom}>
              Voltar ao início
            </button>
          </section>
        </main>
      ) : !session && noKey ? (
        <main className="stage-area">
          <RequestAccess code={code} onApproved={approveAccess} onExit={leaveRoom} />
        </main>
      ) : !session ? (
        <main className="loading">Conectando ao conselho…</main>
      ) : (
        <main className="stage-area">
          {!me ? (
            <LobbyView
              session={session}
              me={null}
              busy={busy}
              pending={pending}
              pendingType={pendingType}
              onJoin={join}
              onAct={act}
              onExit={leaveRoom}
            />
          ) : (
            <>
              {session.stage === 'lobby' && (
                <LobbyView
                  session={session}
                  me={me}
                  busy={busy}
                  pending={pending}
                  pendingType={pendingType}
                  onJoin={join}
                  onAct={act}
                  onExit={leaveRoom}
                />
              )}
              {session.stage === 'council' && (
                <DynamicBoardsView session={session} me={me} onAct={act} pending={pending} pendingType={pendingType} />
              )}
              {session.stage === 'stories' && (
                <StoriesView session={session} me={me} onAct={act} pending={pending} pendingType={pendingType} onRefresh={refresh} aiProvidersCount={aiProviders.length} />
              )}
              {session.stage === 'rums' && <RumsView session={session} me={me} onAct={act} pending={pending} pendingType={pendingType} />}
              {session.stage === 'pact' && <PactView session={session} me={me} onAct={act} pending={pending} pendingType={pendingType} />}
              {session.stage === 'declaration' && <DeclarationView session={session} me={me} aiProvidersCount={aiProviders.length} />}
            </>
          )}
        </main>
      )}
    </div>
  );
}

/** Aceita o link inteiro ou só o código. A chave só vem no link. */
function readInvite(value: string): { code: string; key?: string } | null {
  const text = value.trim();
  if (!text) return null;
  try {
    const url = new URL(text, window.location.origin);
    const sala = url.searchParams.get('sala');
    if (sala) {
      const key = new URLSearchParams(url.hash.replace(/^#/, '')).get('k');
      return { code: sala.toUpperCase(), key: key || undefined };
    }
  } catch {
    /* não parece link: tenta como código */
  }
  const code = text.toUpperCase();
  if (!/^[A-Z0-9]{4,10}$/.test(code)) return null;
  return { code };
}

function HomeScreen({ onEnter }: { onEnter: (code: string, key?: string) => void }) {
  const [theme, setTheme] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  function enterRoom() {
    const invite = readInvite(joinCode);
    if (!invite) {
      setError('Cole o link da sala ou o código de 5 caracteres.');
      return;
    }
    onEnter(invite.code, invite.key);
  }

  async function createRoom() {
    try {
      const data = await api.createRoom(theme);
      onEnter(data.session.code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao criar a sala.');
    }
  }

  async function createSampleRoom() {
    setError(null);
    try {
      const created = await api.createRoom(EXAMPLE_THEME, true);
      const code = created.session.code;
      const joined = await api.join(code, { name: 'Exemplo', avatar: '🧭', role: 'councilor' });
      const playerId = joined.playerId;
      const frames = ['concerns', 'data', 'issues', 'solutions'] as const;
      const samples: Record<string, string> = {
        concerns: 'Exemplo: medo de decidir sem todas as pessoas',
        data: 'Exemplo: temos 2 horas por semana',
        issues: 'Exemplo: como decidir juntos?',
        solutions: 'Exemplo: testar por 2 semanas e revisar',
      };
      for (const frame of frames) {
        await api.act(code, {
          type: 'addCard',
          card: { id: crypto.randomUUID(), frame, text: samples[frame], authorId: playerId, authorName: 'Exemplo' },
        });
      }
      await api.act(code, { type: 'seal' });
      window.sessionStorage.setItem(`bussola:player:${code}`, playerId);
      setViewerId(playerId);
      onEnter(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao criar a sala de exemplo.');
    }
  }

  return (
    <div className="home">
      <div className="home-hero">
        <p className="eyebrow">Conselho de Sabedoria · Facilitação Dinâmica · forças materiais</p>
        <h1>Bússola Coletiva</h1>
        <p className="home-lead">
          Um conselho em tempo real para transformar conflito em escolha consciente. A plataforma mantém as
          divergências reais vivas — e mapeia as forças materiais que ditam o comportamento do grupo.
        </p>
      </div>
      <div className="home-grid">
        <section className="panel">
          <h2>Criar um conselho</h2>
          <label className="field">
            <span>Tema / dilema compartilhado</span>
            <textarea
              rows={3}
              value={theme}
              placeholder="Ex.: Como decidimos juntos sem deixar ninguém de fora?"
              onChange={(event) => setTheme(event.target.value)}
            />
          </label>
          <button type="button" className="btn btn-primary" onClick={createRoom}>
            Abrir a sala
          </button>
          <button type="button" className="btn" onClick={createSampleRoom}>
            Criar sala de exemplo
          </button>
          <p className="muted tiny">A sala de exemplo já vem pronta para testar. Ela expira sozinha em 2 horas — apague-a quando terminar.</p>
        </section>
        <section className="panel">
          <h2>Entrar numa sala</h2>
          <label className="field">
            <span>Link ou código da sala</span>
            <input
              value={joinCode}
              placeholder="Cole o link do convite ou o código ABC12"
              onChange={(event) => setJoinCode(event.target.value)}
            />
          </label>
          <p className="muted tiny">
            Use o link do convite e entre direto, com um nome novo nesta aba. Apenas com o código, você pede entrada e quem conduz aprova.
          </p>
          <button type="button" className="btn" disabled={joinCode.trim().length < 4} onClick={enterRoom}>
            Entrar na roda
          </button>
        </section>
      </div>
      {error && <p className="banner banner-error">{error}</p>}
    </div>
  );
}
