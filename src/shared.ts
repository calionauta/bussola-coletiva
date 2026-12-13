import type { AIProvider } from './rules';
import { APP_VERSION as GENERATED_VERSION } from './version';

/** Versão ativa do site no ar: hash curto do commit no build publicado, ou "dev" fora dele. */
export const APP_VERSION = GENERATED_VERSION || 'dev';

/*
 * Valores e avisos usados pelos dois servidores.
 * Um lugar só: número ou mensagem aqui muda nos dois.
 */
export const LIMITS = {
  theme: 400,
  name: 40,
  actorLabel: 120,
  personLabel: 120,
  cardText: 600,
  storyText: 2000,
  sealText: 400,
  shortText: 600,
  bellCountdownMs: 10_000,
  bellExtensionMs: 45_000,
  stageAdvanceMs: 10_000,
  hostAbsentMs: 90_000,
  keyWindowMs: 10 * 60_000,
  keyMaxFails: 20,
  requestTtlMs: 10 * 60_000,
  backupKeep: 8,
  /** Sala de exemplo: depois deste prazo o servidor a apaga sozinha. */
  exampleTtlMs: 2 * 60 * 60_000,
  aiTimeoutMs: 30_000,
} as const;

export const ERR = {
  roomNotFound: 'Sala não encontrada.',
  roomKey: 'Esta sala pede convite. O código sozinho não entra — peça o link para quem conduz.',
  hostOnly: 'Só quem conduz a sala pode fazer isso.',
  hostDeleteOnly: 'Só quem conduz a sala pode apagar a sala.',
  tooManyTries: 'Muitas tentativas. Espere alguns minutos.',
  nameNeeded: 'Informe seu nome ou apelido.',
  themeClosed: 'O tema fechou quando as portas selaram. Não dá mais para mudar.',
  councilNotReady:
    'Entrar no Conselho usa o mesmo sinal do sino: todos os conselheiros ativos precisam marcar “estou pronto”.',
  noCouncilors: 'Nesta mesa não há conselheiro ativo. Quem conduz pode selar as portas agora.',
  /** Sala de exemplo vencida: o servidor já apagou. A tela mostra a sala apagada. */
  exampleExpired: 'Esta sala de exemplo expirou e foi apagada. Crie outra quando quiser testar.',
} as const;

export const DEFAULT_AI_BASE_URL = 'https://api.openai.com/v1';

export type AiEnv = {
  AI_PROVIDERS?: string;
  AI_DEFAULT?: string;
  AI_MODEL?: string;
  AI_API_KEY?: string;
  AI_BASE_URL?: string;
};

/**
 * Lê os provedores da env. Sem modelo, retorna lista vazia (modo local).
 * Com AI_PROVIDERS inválido, falha na hora: erro feio cedo vale mais
 * que cair em silêncio para o formato antigo sem ninguém saber.
 */
export function parseProviders(env: AiEnv): AIProvider[] {
  const list: AIProvider[] = [];
  const raw = (env.AI_PROVIDERS || '').trim();
  if (raw) {
    let parsed: Array<Record<string, unknown>>;
    try {
      parsed = JSON.parse(raw) as Array<Record<string, unknown>>;
    } catch {
      throw new Error('AI_PROVIDERS inválido: não é JSON válido.');
    }
    if (!Array.isArray(parsed)) throw new Error('AI_PROVIDERS inválido: esperado uma lista JSON.');
    for (const item of parsed) {
      const name = String(item?.name ?? '').trim();
      const model = String(item?.model ?? '').trim();
      if (!name || !model) throw new Error('AI_PROVIDERS inválido: cada item precisa de name e model.');
      list.push({
        name,
        model,
        baseUrl: String(item?.baseUrl ?? DEFAULT_AI_BASE_URL).replace(/\/+$/, ''),
        key: String(item?.key ?? ''),
        id: `${name}/${model}`,
      });
    }
    if (list.length === 0) throw new Error('AI_PROVIDERS inválido: lista vazia.');
  }
  if (list.length === 0 && env.AI_MODEL) {
    const model = env.AI_MODEL.trim();
    if (!model) throw new Error('AI_MODEL inválido: vazio.');
    list.push({
      name: 'ai',
      model,
      baseUrl: (env.AI_BASE_URL || DEFAULT_AI_BASE_URL).replace(/\/+$/, ''),
      key: env.AI_API_KEY || '',
      id: `ai/${model}`,
    });
  }
  return list;
}

/** Provedor padrão: AI_DEFAULT se existir na lista, senão o primeiro, senão local. */
export function aiDefault(env: AiEnv, providers: AIProvider[]): string {
  const wanted = (env.AI_DEFAULT || '').trim();
  if (wanted && providers.some((p) => p.id === wanted)) return wanted;
  return providers[0]?.id || 'local';
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Código curto da sala. Sem letras confusas (I, O, 0, 1). */
export function makeRoomCode(random: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 5; i += 1) code += ROOM_CODE_ALPHABET[Math.floor(random() * ROOM_CODE_ALPHABET.length)];
  return code;
}

export type AIResult = { ok: true; text: string } | { ok: false; status: number; message: string };

/** Chama um provedor compatível com OpenAI. Erro vira resultado, nunca exceção solta. */
export async function callProvider(provider: AIProvider, prompt: string, maxTokens: number): Promise<AIResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIMITS.aiTimeoutMs);
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (provider.key) headers.Authorization = `Bearer ${provider.key}`;
    const response = await fetch(`${provider.baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: provider.model,
        temperature: 0.6,
        max_tokens: maxTokens,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!response.ok) {
      let detail = '';
      try {
        const error = (await response.json()) as { error?: { message?: string } };
        detail = error?.error?.message || '';
      } catch {
        /* corpo não é JSON: vale o status */
      }
      return { ok: false, status: response.status, message: detail || `o serviço respondeu HTTP ${response.status}` };
    }
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = (data.choices?.[0]?.message?.content || '').trim();
    if (!text) return { ok: false, status: 502, message: 'a IA respondeu sem texto' };
    return { ok: true, text };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'falha de rede desconhecida';
    return { ok: false, status: 502, message };
  } finally {
    clearTimeout(timer);
  }
}


/** Texto do prompt do Espelho Empático. Um lugar só nos dois servidores. */
export function mirrorPrompt(text: string): string {
  return [
    'Você é o Espelho Empático de um conselho comunitário (práticas narrativas e Deep Canvassing).',
    'Reescreva o relato abaixo em primeira pessoa, em português do Brasil.',
    'Regras:',
    '1. Preserve a voz, as imagens e o vocabulário de quem escreveu.',
    '2. Remova hostilidade, acusação gratuita e ironia. Não suavize a dor real.',
    '3. Não acrescente fatos, números ou conclusões novas.',
    '4. Devolva só o relato reescrito, sem comentários e sem título.',
    '5. Máximo de 220 palavras.',
    '',
    'Relato original:',
    text,
  ].join('\n');
}

/** Sala vazia e nova, sem segredos. Cada servidor completa id, código e chaves. */
export function emptySessionFields() {
  return {
    stage: 'lobby' as const,
    theme: '',
    players: [],
    materialActors: [],
    people: [],
    activeDivergences: [],
    cards: [],
    stories: [],
    seals: [],
    rums: [],
    bets: [],
    route: { action: '', context: '', trigger: '', subsistence: false, fuel: false, equipment: false },
    isSealed: false,
    /** Sala de exemplo: fora da tela, não vem de tema digitado. */
    example: false,
    bellEndsAt: null,
    stageAdvanceEndsAt: null,
    stageAdvanceById: null,
    stageAdvanceByName: null,
    extensionUsed: false,
    declaration: null,
    hostId: null,
  };
}
