import type { CouncilSession, Declaration, PlayerRole, SealType, SessionAction } from './types';

let viewerId: string | null = null;
/** Chave da sala: só quem tem o link tem a chave. */
let roomKey: string | null = null;
/** Crachá de quem conduz: muda de mão a cada troca de comando. */
let hostKey: string | null = null;

export function setViewerId(id: string | null) {
  viewerId = id;
}

/**
 * A chave e o crachá da sala ficam só nesta aba (sessionStorage).
 * Duas abas do mesmo navegador não dividem mais a mesma pessoa:
 * abrir o link numa segunda aba pede um nome novo nas duas situações
 * em que o armazenamento local dividia a identidade.
 */
export function loadRoomCredentials(code: string) {
  roomKey = window.sessionStorage.getItem(`bussola:key:${code}`);
  hostKey = window.sessionStorage.getItem(`bussola:host:${code}`);
}

export function saveRoomKey(code: string, key: string) {
  roomKey = key;
  window.sessionStorage.setItem(`bussola:key:${code}`, key);
}

export function forgetRoomCredentials() {
  roomKey = null;
  hostKey = null;
}

export function getRoomKey() {
  return roomKey;
}

function rememberHostKey(code: string, key: string | undefined) {
  if (!key) return;
  hostKey = key;
  window.sessionStorage.setItem(`bussola:host:${code}`, key);
}

/** Link completo da sala, com a chave no hash. */
export function roomLink(code: string) {
  const key = getRoomKey();
  return `${window.location.origin}/?sala=${encodeURIComponent(code)}${key ? `#k=${encodeURIComponent(key)}` : ''}`;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) || {}),
  };
  if (viewerId) headers['x-player-id'] = viewerId;
  if (roomKey) headers['x-room-key'] = roomKey;
  if (hostKey) headers['x-host-key'] = hostKey;
  const response = await fetch(url, { ...init, headers });
  if (!response.ok) {
    let message = `Erro ${response.status}`;
    try {
      const data = (await response.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      /* keep default message */
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

export const api = {
  async createRoom(theme: string, example = false) {
    const data = await request<{ session: CouncilSession; key: string }>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({ theme, example }),
    });
    saveRoomKey(data.session.code, data.key);
    return data;
  },
  getRoom(code: string) {
    return request<CouncilSession>(`/api/rooms/${encodeURIComponent(code)}`);
  },
  async join(code: string, body: { name: string; avatar: string; role: PlayerRole }) {
    const data = await request<{ playerId: string; session: CouncilSession; hostKey?: string }>(
      `/api/rooms/${encodeURIComponent(code)}/join`,
      { method: 'POST', body: JSON.stringify(body) },
    );
    rememberHostKey(code, data.hostKey);
    return data;
  },
  async act(code: string, action: SessionAction) {
    const data = await request<CouncilSession & { hostKey?: string }>(
      `/api/rooms/${encodeURIComponent(code)}/actions`,
      { method: 'POST', body: JSON.stringify(action) },
    );
    // O crachá só vem quando troca de mão.
    rememberHostKey(code, data.hostKey);
    return data;
  },
  aiOptions() {
    return request<{ providers: Array<{ name: string; model: string; id: string }>; default: string }>(
      '/api/ai/options',
    );
  },
  requestJoin(code: string, body: { name: string; avatar: string }) {
    return request<{ requestId: string }>(`/api/rooms/${encodeURIComponent(code)}/request`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  requestStatus(code: string, requestId: string) {
    return request<
      | { status: 'pending' }
      | { status: 'denied'; note: string }
      | { status: 'approved'; playerId: string; key: string; session: CouncilSession }
    >(`/api/rooms/${encodeURIComponent(code)}/request/${encodeURIComponent(requestId)}`);
  },
  synthesize(code: string) {
    return request<Declaration>(`/api/rooms/${encodeURIComponent(code)}/synthesize`, {
      method: 'POST',
    });
  },
  async deleteRoom(code: string) {
    return request<{ ok: boolean; code: string; deleted: boolean }>(`/api/rooms/${encodeURIComponent(code)}`, {
      method: 'DELETE',
    });
  },
  mirror(code: string, storyId: string) {
    return request<{ mirrored: string; source: string; note: string; fallbackFrom?: string }>(
      `/api/rooms/${encodeURIComponent(code)}/mirror`,
      { method: 'POST', body: JSON.stringify({ storyId }) },
    );
  },
};

export const AVATARS = ['🦉', '🦅', '🐺', '🦊', '🐬', '🐙', '🌱', '🔥', '🌊', '🪨', '🧭', '🦋'];

export const SEAL_TYPES: Array<{ key: SealType; label: string; icon: string; hint: string }> = [
  { key: 'word', label: 'Palavra Marcante', icon: '✴️', hint: 'Uma palavra ou frase que ficou com você.' },
  { key: 'image', label: 'Imagem / Metáfora', icon: '🌄', hint: 'A imagem que o relato trouxe.' },
  { key: 'touchpoint', label: 'Ponto de Toque Pessoal', icon: '💠', hint: 'Onde isso tocou sua própria história.' },
  { key: 'transport', label: 'Transporte', icon: '🚪', hint: 'Para onde o relato levou você.' },
];

export const FRAMES = [
  {
    key: 'concerns' as const,
    title: 'Preocupações / Frustrações',
    hint: 'Medos, incômodos, queixas e riscos percebidos. Desabafar aqui é dado, não ruído.',
    icon: '🌩️',
  },
  {
    key: 'data' as const,
    title: 'Dados / Informações',
    hint: 'Fatos observáveis, números, restrições e vivências concretas.',
    icon: '📊',
  },
  {
    key: 'issues' as const,
    title: 'Desafios Centrais',
    hint: 'Transforme uma preocupação em pergunta para o grupo. Ex.: “Como nós podemos cuidar da horta sem sobrecarregar uma pessoa só?”',
    icon: '❓',
  },
  {
    key: 'solutions' as const,
    title: 'Soluções / Possibilidades',
    hint: 'Ideias livres, sem censura inicial.',
    icon: '💡',
  },
];

export const STAGE_LABELS: Array<{ key: CouncilSession['stage']; label: string }> = [
  { key: 'lobby', label: '1 · Sala de Espera' },
  { key: 'council', label: '2 · Conselho' },
  { key: 'stories', label: '3 · Histórias' },
  { key: 'rums', label: '4 · Rumos' },
  { key: 'pact', label: '5 · Pacto' },
  { key: 'declaration', label: '6 · Declaração' },
];
