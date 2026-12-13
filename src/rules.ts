import type { CouncilSession, SessionAction, Stage } from './types';
import { LIMITS, ERR } from './shared';

/*
 * Regras da mesa — fonte única dos dois servidores.
 * server.ts (local) e worker.ts (publicado) importam daqui.
 * Não duplicar regra neles: muda aqui, muda nos dois.
 */
export const STAGES: Stage[] = ['lobby', 'council', 'stories', 'rums', 'pact', 'declaration'];

export type AIProvider = { name: string; model: string; baseUrl: string; key: string; id: string };

export interface RuleContext {
  providers: AIProvider[];
  newId: () => string;
  touch: (playerId: string) => void;
  hostOnline: () => boolean;
  now: () => number;
}

export type ActionResult =
  | { applied: CouncilSession; rejected?: undefined }
  | { applied: CouncilSession; rejected: string };

export function findProvider(providers: AIProvider[], id: string | null | undefined) {
  if (!id) return null;
  return providers.find((p) => p.id === id) ?? null;
}

export function roomAIChoice(session: CouncilSession, providers: AIProvider[], def: string) {
  if (session.ai === 'local') return 'local';
  if (findProvider(providers, session.ai)) return session.ai as string;
  return def;
}

/** Sala de exemplo vencida? O prazo corre da criação. Sala normal nunca vence. */
export function exampleExpired(
  session: CouncilSession,
  nowMs: number,
  bornAtMs: number | null | undefined,
  ttlMs: number = LIMITS.exampleTtlMs,
) {
  if (!session.example) return false;
  if (!bornAtMs) return false;
  return nowMs - bornAtMs >= ttlMs;
}

/** Quem ainda falta para o sinal de “estou pronto” fechar. Serve ao sino e ao rodapé. */
export function councilorsReady(session: CouncilSession) {
  const councilors = session.players.filter((p) => p.role === 'councilor');
  const waiting = councilors.filter((p) => !p.ready).map((p) => p.name);
  return {
    total: councilors.length,
    ready: councilors.length - waiting.length,
    allReady: councilors.length > 0 && waiting.length === 0,
    waiting,
  };
}

/**
 * O motivo que trava entrar no Conselho pelo rodapé do lobby, ou null quando
 * pode. Mesmo sinal do sino: todos os conselheiros ativos prontos.
 */
export function councilGate(session: CouncilSession): string | null {
  if (session.isSealed) return null;
  const ready = councilorsReady(session);
  if (ready.total === 0) return ERR.noCouncilors;
  return ready.allReady ? null : ERR.councilNotReady;
}

/** Precisa de sino? Todos os conselheiros ativos prontos abre a contagem de 10s. */
export function evaluateBell(session: CouncilSession, nowMs: number): boolean {
  const allReady = councilorsReady(session).allReady;
  let changed = false;
  // Alguém desmarcou “estou pronto”: a contagem de entrar cai. É uma só, então
  // some da tela de todo mundo.
  if (session.stage === 'lobby' && !session.isSealed && !allReady && session.bellEndsAt) {
    session.bellEndsAt = null;
    changed = true;
  }
  if (!session.isSealed && !session.bellEndsAt && allReady) {
    session.bellEndsAt = nowMs + LIMITS.bellCountdownMs;
    changed = true;
  }
  if (!session.isSealed && session.bellEndsAt && nowMs >= session.bellEndsAt) {
    // A contagem terminou: some da tela e a mesa entra no Conselho, selada.
    session.bellEndsAt = null;
    goToStage(session, 'council');
    changed = true;
  }
  return changed;
}

/** Limpa a contagem de avanço pendente: selar ou mover já cancela a proposta. */
export function clearStageAdvance(session: CouncilSession) {
  session.stageAdvanceEndsAt = null;
  session.stageAdvanceById = null;
  session.stageAdvanceByName = null;
}

/** Fim da contagem de avanço: a mesa anda um passo só, nunca salta etapa. */
export function evaluateStageAdvance(session: CouncilSession, nowMs: number): boolean {
  const endsAt = session.stageAdvanceEndsAt;
  if (!endsAt || nowMs < endsAt) return false;
  const next = STAGES[STAGES.indexOf(session.stage) + 1];
  clearStageAdvance(session);
  if (next) goToStage(session, next);
  return true;
}

/** Muda a etapa: entrar no Conselho sela a sala. */
function goToStage(session: CouncilSession, next: Stage) {
  session.stage = next;
  if (next === 'council') session.isSealed = true;
}

export function pendingRequests(session: CouncilSession) {
  return (session.requests ?? []).filter((request) => request.status === 'pending');
}

export const REQUEST_TTL_MS = LIMITS.requestTtlMs;

export function pruneRequests(session: CouncilSession, nowMs: number) {
  const cutoff = nowMs - REQUEST_TTL_MS;
  session.requests = (session.requests ?? []).filter((request) => {
    if (request.status === 'approved' && request.approvedAt) return request.approvedAt > cutoff;
    if (request.status === 'denied') return true;
    return request.at > cutoff;
  });
}

export function requiresHostBadge(session: CouncilSession, action: SessionAction) {
  if (action.type === 'setHost') return true;
  // O modelo que escreve a ata é decisão de quem conduz.
  if (action.type === 'setAI') return true;
  // O tema é o pacto da mesa: só quem conduz muda, e só antes de selar.
  if (action.type === 'setTheme') return true;
  // Selar antes de todos prontos é decisão de quem conduz.
  if (action.type === 'seal') return true;
  // Entrada de gente nova na sala também.
  if (action.type === 'approveRequest' || action.type === 'denyRequest') return true;
  if (action.type === 'setStage') {
    // Mover etapa já — voltar ou avançar — é de quem conduz: o crachá é a
    // prova no HTTP. As outras pessoas usam proposeStageAdvance (contagem).
    return STAGES.indexOf(action.stage) !== STAGES.indexOf(session.stage);
  }
  return false;
}

export function applyAction(session: CouncilSession, action: SessionAction, ctx: RuleContext): ActionResult {
  switch (action.type) {
    case 'updateSelf': {
      const player = session.players.find((p) => p.id === action.playerId);
      if (!player) return { applied: session };
      const { name, avatar, role, ready } = action.patch;
      const wanted = typeof name === 'string' ? name.trim() : '';
      const taken = session.players.some((p) => p.id !== player.id && p.name.toLowerCase() === wanted.toLowerCase());
      if (wanted && !taken) player.name = wanted;
      if (typeof avatar === 'string' && avatar) player.avatar = avatar;
      if (role && !session.isSealed) player.role = role;
      if (typeof ready === 'boolean') player.ready = ready;
      return { applied: session };
    }
    case 'requestExtension': {
      if (session.isSealed || session.extensionUsed || !session.bellEndsAt) return { applied: session };
      session.bellEndsAt += LIMITS.bellExtensionMs;
      session.extensionUsed = true;
      return { applied: session };
    }
    case 'proposeStageAdvance': {
      const player = session.players.find((p) => p.id === action.playerId);
      if (!player || session.stageAdvanceEndsAt) return { applied: session };
      if (STAGES.indexOf(session.stage) >= STAGES.length - 1) return { applied: session };
      // No lobby aberto, entrar no Conselho é uma contagem só: a do sino. Propor
      // aqui liga essa contagem se ela ainda não está a correr.
      if (session.stage === 'lobby' && !session.isSealed) {
        const gate = councilGate(session);
        if (gate) return { applied: session, rejected: gate };
        if (!session.bellEndsAt) session.bellEndsAt = ctx.now() + LIMITS.bellCountdownMs;
        return { applied: session };
      }
      if (!session.isSealed) return { applied: session };
      // Nas etapas seguintes a contagem é a do avanço: um passo por vez.
      session.stageAdvanceEndsAt = ctx.now() + LIMITS.stageAdvanceMs;
      session.stageAdvanceById = player.id;
      session.stageAdvanceByName = player.name;
      return { applied: session };
    }
    case 'cancelStageAdvance': {
      if (!session.players.some((p) => p.id === action.playerId)) return { applied: session };
      clearStageAdvance(session);
      return { applied: session };
    }
    case 'setTheme': {
      // Depois de selar, o tema está fechado: nem quem conduz muda.
      // O servidor responde erro claro em vez de ignorar em silêncio.
      if (session.isSealed || session.stage !== 'lobby')
        return { rejected: ERR.themeClosed, applied: session };
      session.theme = action.theme.trim().slice(0, LIMITS.theme);
      return { applied: session };
    }
    case 'addActor': {
      const label = action.actor.label.trim().slice(0, LIMITS.actorLabel);
      if (!label) return { applied: session };
      const duplicate = session.materialActors.some((a) => a.label.toLowerCase() === label.toLowerCase());
      if (duplicate) return { applied: session };
      session.materialActors.push({ ...action.actor, label });
      return { applied: session };
    }
    case 'removeActor': {
      session.materialActors = session.materialActors.filter(
        (a) => !(a.id === action.actorId && a.createdBy === action.playerId),
      );
      return { applied: session };
    }
    case 'addPerson': {
      const label = action.person.label.trim().slice(0, LIMITS.personLabel);
      if (!label) return { applied: session };
      const people = (session.people ??= []);
      if (people.some((p) => p.label.toLowerCase() === label.toLowerCase())) return { applied: session };
      people.push({ ...action.person, label });
      return { applied: session };
    }
    case 'removePerson': {
      session.people = (session.people ?? []).filter(
        (p) => !(p.id === action.personId && p.createdBy === action.playerId),
      );
      return { applied: session };
    }
    case 'addCard': {
      const text = action.card.text.trim().slice(0, LIMITS.cardText);
      if (!text) return { applied: session };
      session.cards.push({ ...action.card, text });
      return { applied: session };
    }
    case 'removeCard': {
      session.cards = session.cards.filter((c) => !(c.id === action.cardId && c.authorId === action.playerId));
      return { applied: session };
    }
    case 'addDivergence': {
      const d = action.divergence;
      if (!d.objection.trim() || !d.tensionLabel.trim() || !d.canary.trim()) return { applied: session };
      session.activeDivergences.push({
        ...d,
        objection: d.objection.trim(),
        tensionLabel: d.tensionLabel.trim(),
        tensionKind: d.tensionKind === 'person' ? 'person' : 'force',
        canary: d.canary.trim(),
        contingency: d.contingency.trim() || 'A decisão pausa imediatamente para reavaliação do conselho.',
        guardianName: d.guardianName.trim() || d.createdByName,
      });
      return { applied: session };
    }
    case 'removeDivergence': {
      session.activeDivergences = session.activeDivergences.filter(
        (d) => !(d.id === action.divergenceId && d.createdBy === action.playerId),
      );
      return { applied: session };
    }
    case 'setDivergenceGuardian': {
      const d = session.activeDivergences.find((item) => item.id === action.divergenceId);
      if (!d) return { applied: session };
      d.guardianId = action.guardianId;
      d.guardianName = action.guardianName;
      return { applied: session };
    }
    case 'setDivergenceContingency': {
      const d = session.activeDivergences.find((item) => item.id === action.divergenceId);
      if (!d) return { applied: session };
      d.contingency = action.contingency.slice(0, LIMITS.shortText);
      return { applied: session };
    }
    case 'addStory': {
      const story = action.story;
      const text = story.blindDraft.trim().slice(0, LIMITS.storyText);
      if (!text) return { applied: session };
      const author = session.players.find((p) => p.id === story.authorId);
      if (!author) return { applied: session };
      // Uma cabine por pessoa: o relato é único na sessão.
      if (session.stories.some((s) => s.authorId === author.id)) return { applied: session };
      author.storyPassed = false;
      session.stories.push({
        ...story,
        blindDraft: text,
        authorName: author.name,
        mirrored: null,
        revealed: false,
      });
      return { applied: session };
    }
    case 'updateStory': {
      const story = session.stories.find((s) => s.id === action.storyId);
      if (!story || story.authorId !== action.playerId || story.revealed) return { applied: session };
      const text = action.text.trim().slice(0, LIMITS.storyText);
      if (!text) return { applied: session };
      story.blindDraft = text;
      story.mirrored = null;
      return { applied: session };
    }
    case 'setStoryPass': {
      const player = session.players.find((p) => p.id === action.playerId);
      if (!player) return { applied: session };
      player.storyPassed = action.passed;
      return { applied: session };
    }
    case 'updateMirror': {
      const story = session.stories.find((s) => s.id === action.storyId);
      if (!story || story.revealed) return { applied: session };
      story.mirrored = action.mirrored;
      return { applied: session };
    }
    case 'revealStory': {
      const story = session.stories.find((s) => s.id === action.storyId);
      if (!story || story.authorId !== action.playerId) return { applied: session };
      if (story.mirrored) story.blindDraft = story.mirrored;
      story.revealed = true;
      return { applied: session };
    }
    case 'addSeal': {
      const seal = action.seal;
      const story = session.stories.find((s) => s.id === seal.storyId);
      if (!story || !story.revealed) return { applied: session };
      if (story.authorId === seal.witnessId) return { applied: session };
      const content = seal.content.trim().slice(0, LIMITS.sealText);
      if (!content) return { applied: session };
      const witness = session.players.find((p) => p.id === seal.witnessId);
      if (!witness) return { applied: session };
      session.seals = session.seals.filter(
        (item) =>
          !(item.storyId === seal.storyId && item.witnessId === seal.witnessId && item.type === seal.type),
      );
      session.seals.push({ ...seal, content, witnessName: witness.name });
      return { applied: session };
    }
    case 'addRum': {
      const text = action.rum.text.trim().slice(0, LIMITS.shortText);
      if (!text) return { applied: session };
      const author = session.players.find((p) => p.id === action.rum.authorId);
      if (!author) return { applied: session };
      session.rums.push({ ...action.rum, text, authorName: author.name });
      return { applied: session };
    }
    case 'removeRum': {
      session.rums = session.rums.filter((r) => !(r.id === action.rumId && r.authorId === action.playerId));
      return { applied: session };
    }
    case 'addBet': {
      const text = action.bet.text.trim().slice(0, LIMITS.shortText);
      if (!text) return { applied: session };
      session.bets.push({ ...action.bet, text });
      return { applied: session };
    }
    case 'setRoute': {
      session.route = { ...session.route, ...action.route };
      return { applied: session };
    }
    case 'setHost': {
      const target = session.players.find((p) => p.id === action.hostId);
      if (!target) return { applied: session };
      // Só quem conduz passa o comando: ninguém toma a mesa por conta própria.
      if (session.hostId && session.hostId !== action.playerId) return { applied: session };
      session.hostId = target.id;
      return { applied: session };
    }
    case 'setAI': {
      // Duas travas: o crachá (no HTTP) e o papel de quem conduz (aqui).
      if (action.playerId !== session.hostId) return { applied: session };
      if (action.ai === 'local') {
        session.ai = 'local';
        return { applied: session };
      }
      // Só aceita um provedor que existe na env de agora.
      const provider = findProvider(ctx.providers, action.ai);
      if (provider) session.ai = provider.id;
      return { applied: session };
    }
    case 'approveRequest': {
      if (action.playerId !== session.hostId) return { applied: session };
      const pending = (session.requests ?? []).find((r) => r.id === action.requestId && r.status === 'pending');
      if (!pending) return { applied: session };
      const taken = session.players.some((p) => p.name.toLowerCase() === pending.name.toLowerCase());
      if (taken) {
        session.requests = (session.requests ?? []).filter((r) => r.id !== pending.id);
        return { applied: session };
      }
      const player = {
        id: ctx.newId(),
        name: pending.name,
        avatar: pending.avatar,
        role: session.isSealed ? ('listener' as const) : ('councilor' as const),
        ready: false,
      };
      session.players.push(player);
      pending.status = 'approved';
      pending.playerId = player.id;
      pending.approvedAt = ctx.now();
      ctx.touch(player.id);
      return { applied: session };
    }
    case 'denyRequest': {
      if (action.playerId !== session.hostId) return { applied: session };
      const request = (session.requests ?? []).find((r) => r.id === action.requestId && r.status === 'pending');
      if (!request) return { applied: session };
      // Recusa é resposta, não silêncio: a pessoa precisa saber que foi recusada.
      request.status = 'denied';
      request.deniedAt = ctx.now();
      return { applied: session };
    }
    case 'claimHost': {
      const player = session.players.find((p) => p.id === action.playerId);
      if (!player) return { applied: session };
      if (session.hostId === player.id) return { applied: session };
      // Saída segura: a mesa só troca de condução quando quem conduz saiu de fato.
      if (session.hostId && ctx.hostOnline()) return { applied: session };
      session.hostId = player.id;
      return { applied: session };
    }
    case 'setStage': {
      const target = STAGES.indexOf(action.stage);
      const current = STAGES.indexOf(session.stage);
      if (target < 0 || current < 0) return { applied: session };
      // Um passo por vez: ninguém salta etapas nem deixa a mesa para trás.
      if (Math.abs(target - current) !== 1) return { applied: session };
      const goingBack = target < current;
      // Só o facilitador volta uma etapa, para corrigir um erro.
      if (goingBack && action.playerId !== session.hostId) return { applied: session };
      if (!goingBack) {
        // Do lobby aberto só se entra no Conselho, e entrar sela a sala.
        const enteringCouncil = session.stage === 'lobby' && action.stage === 'council';
        if (!session.isSealed && !enteringCouncil) return { applied: session };
        // Avançar já é só de quem conduz. As outras pessoas propõem a contagem.
        if (action.playerId !== session.hostId) return { applied: session };
        // Pelo rodapé do lobby, entrar exige o mesmo sinal do sino. Selar pelo
        // botão de selar continua sendo a saída de quem conduz.
        if (!session.isSealed && enteringCouncil) {
          const gate = councilGate(session);
          if (gate) return { applied: session, rejected: gate };
        }
      }
      clearStageAdvance(session);
      goToStage(session, action.stage);
      return { applied: session };
    }
    case 'seal': {
      // Selar agora fecha na hora, mesmo com a contagem aberta.
      session.bellEndsAt = null;
      clearStageAdvance(session);
      if (session.stage === 'lobby') goToStage(session, 'council');
      else session.isSealed = true;
      return { applied: session };
    }
    default:
      return { applied: session };
  }
}

export function sessionDigest(session: CouncilSession) {
  return {
    tema: session.theme,
    conselheiros: session.players.map(
      (p) => `${p.avatar} ${p.name} (${p.role === 'councilor' ? 'conselheiro ativo' : 'ouvinte'})`,
    ),
    forcasMateriais: session.materialActors.map((a) => a.label),
    pessoasEPapeis: (session.people ?? []).map((p) => p.label),
    quadros: {
      preocupacoes: session.cards.filter((c) => c.frame === 'concerns').map((c) => `${c.authorName}: ${c.text}`),
      dados: session.cards.filter((c) => c.frame === 'data').map((c) => `${c.authorName}: ${c.text}`),
      desafios: session.cards.filter((c) => c.frame === 'issues').map((c) => `${c.authorName}: ${c.text}`),
      solucoes: session.cards.filter((c) => c.frame === 'solutions').map((c) => `${c.authorName}: ${c.text}`),
    },
    historiasReveladas: session.stories
      .filter((s) => s.revealed)
      .map((s) => ({
        autor: s.authorName,
        relato: s.blindDraft,
      })),
    apostas: session.bets.map((b) => `${b.authorName}: ${b.text}`),
    rumos: session.rums.map((r) => `${r.authorName}: ${r.text}${r.workedBefore ? ' (já funcionou antes)' : ''}`),
    rotaExperimental: session.route,
    divergencias: session.activeDivergences.map((d) => ({
      objecao: d.objection,
      atorDaTensao: d.tensionLabel,
      canarioNaMina: d.canary,
      guardiao: d.guardianName,
      contingencia: d.contingency,
      autor: d.createdByName,
    })),
  };
}

export const ATA_RULES = [
  'Você é o escriba do Conselho de Sabedoria (Wisdom Council + Facilitação Dinâmica).',
  'Escreva a Ata Oficial em português do Brasil, em Markdown.',
  'Regras absolutas:',
  '1. O documento tem duas metades indissociáveis: "## Parte A — Apostas Coletivas (Acordos Ativos)" e "## Parte B — Matriz de Divergências Mantidas & Protocolos de Interrupção".',
  '2. Nunca crie consenso cosmético. As objeções da Parte B são mantidas, com Força/Ator da Tensão, Indicador de Alarme (Canário na Mina), Guardião do Alerta e Ação de Contingência.',
  '3. Use a tabela Markdown da Parte B exatamente com as cinco colunas: Divergência / Objeção | Força / Ator da Tensão | Indicador de Alarme (Canário na Mina) | Guardião do Alerta | Ação de Contingência / Mandato de Pausa.',
  '4. Não invente dados. Use só os fatos fornecidos.',
  '5. Máximo de 700 palavras.',
];

export function escapeCell(cell: string): string {
  return cell.replace(/\|/g, '/');
}

export function buildLocalDeclaration(session: CouncilSession): string {
  const date = new Date().toLocaleString('pt-BR');
  const councilors = session.players.filter((p) => p.role === 'councilor');
  const listeners = session.players.filter((p) => p.role === 'listener');
  const lines: string[] = [];

  lines.push(`# Declaração de Sabedoria — ${session.theme || 'Conselho sem tema definido'}`);
  lines.push('');
  lines.push(`> Sala ${session.code} · ${date} · ${councilors.length} conselheiros ativos · ${listeners.length} ouvintes`);
  lines.push('');
  lines.push('## Parte A — Apostas Coletivas (Acordos Ativos)');
  lines.push('');
  if (session.bets.length === 0) {
    lines.push('_Nenhuma aposta coletiva registrada._');
  } else {
    session.bets.forEach((bet, index) => lines.push(`${index + 1}. ${bet.text} _(proposto por ${bet.authorName})_`));
  }
  lines.push('');
  if (session.rums.length > 0) {
    lines.push('### Rumos Mapeados (brechas de menor atrito)');
    lines.push('');
    session.rums.forEach((rum) => {
      lines.push(`- ${rum.text} _(por ${rum.authorName}${rum.workedBefore ? ' · já funcionou antes' : ''})_`);
    });
    lines.push('');
  }
  lines.push('### Rota Experimental');
  lines.push('');
  lines.push(`- **Ação específica:** ${session.route.action || 'não definida'}`);
  lines.push(`- **Contexto:** ${session.route.context || 'não definido'}`);
  lines.push(`- **Gatilho habitual:** ${session.route.trigger || 'não definido'}`);
  lines.push('');
  lines.push('### Linha de Suprimentos (base segura?)');
  lines.push('');
  lines.push(`- Subsistência (tempo/descanso): ${session.route.subsistence ? 'firme' : 'a revisar'}`);
  lines.push(`- Combustível (motivação/propósito): ${session.route.fuel ? 'firme' : 'a revisar'}`);
  lines.push(`- Equipamento (habilidades/ferramentas): ${session.route.equipment ? 'firme' : 'a revisar'}`);
  lines.push('');
  lines.push('### Atores Não-Humanos e Restrições Materiais');
  lines.push('');
  if (session.materialActors.length === 0) {
    lines.push('_Nenhuma força material registrada._');
  } else {
    lines.push(session.materialActors.map((a) => `\`${a.label}\``).join(' · '));
  }
  lines.push('');
  if ((session.people ?? []).length > 0) {
    lines.push('### Pessoas e Papéis em Jogo');
    lines.push('');
    lines.push((session.people ?? []).map((p) => `\`${p.label}\``).join(' · '));
    lines.push('');
  }
  lines.push('## Parte B — Matriz de Divergências Mantidas & Protocolos de Interrupção');
  lines.push('');
  lines.push('_As discordâncias legítimas abaixo não foram dissolvidas. Elas ficam em observação ativa._');
  lines.push('');
  if (session.activeDivergences.length === 0) {
    lines.push('_Nenhuma divergência mantida registrada._');
  } else {
    lines.push(
      '| Divergência / Objeção | Força / Ator da Tensão | Indicador de Alarme (Canário na Mina) | Guardião do Alerta | Ação de Contingência / Mandato de Pausa |',
    );
    lines.push('|---|---|---|---|---|');
    session.activeDivergences.forEach((d) => {
      const cells = [
        d.objection,
        d.tensionLabel,
        d.canary,
        d.guardianName || 'não designado',
        d.contingency || 'a decisão pausa imediatamente para reavaliação do conselho',
      ].map(escapeCell);
      lines.push(`| ${cells.join(' | ')} |`);
    });
  }
  lines.push('');
  lines.push('## Síntese do Conselho');
  lines.push('');
  const revealed = session.stories.filter((s) => s.revealed).length;
  lines.push(
    session.cards.length === 0
      ? '_A mesa não registrou quadros dinâmicos._'
      : `${session.cards.length} contribuição(ões) registrada(s) nos quatro quadros da Facilitação Dinâmica.` +
          (revealed > 0 ? ` ${revealed} relato(s) foram testemunhados na mesa.` : '') +
          ' As apostas da Parte A só se sustentam enquanto os guardiões da Parte B não dispararem seus canários.',
  );
  lines.push('');
  return lines.join('\n');
}

export type RecordIdentity = 'pseudonym' | 'names' | 'anonymous';

const RECORD_FRAMES = [
  { key: 'concerns', title: 'Preocupações / Frustrações', icon: '🌩️' },
  { key: 'data', title: 'Dados / Informações', icon: '📊' },
  { key: 'issues', title: 'Desafios Centrais', icon: '❓' },
  { key: 'solutions', title: 'Soluções / Possibilidades', icon: '💡' },
] as const;

/** Uma linha só: texto com quebra de linha não vira item novo no Markdown. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Ata completa, item a item, por etapa. Padrão: pseudônimo estável da sala
 * (Participante 1, 2… na ordem de entrada). `names` só para quem conduz.
 * Relato não revelado nunca entra. Função pura: sem servidor, sem segredo.
 */
export function buildFullRecord(
  session: CouncilSession,
  opts: { identity?: RecordIdentity; now?: Date } = {},
): string {
  const identity = opts.identity ?? 'pseudonym';
  const date = (opts.now ?? new Date()).toLocaleString('pt-BR');
  const labelById = new Map<string, string>();
  const labelByName = new Map<string, string>();
  session.players.forEach((p, i) => {
    const label =
      identity === 'names' ? `${p.avatar} ${p.name}` : identity === 'anonymous' ? '' : `Participante ${i + 1}`;
    labelById.set(p.id, label);
    labelByName.set(p.name.toLowerCase(), label);
  });
  const who = (authorId: string | null | undefined, authorName?: string) => {
    if (identity === 'anonymous') return '';
    if (authorId && labelById.has(authorId)) return labelById.get(authorId) || '';
    if (authorName && labelByName.has(authorName.toLowerCase()))
      return labelByName.get(authorName.toLowerCase()) || '';
    if (identity === 'names') return authorName || '';
    return 'Participante';
  };
  const by = (authorId: string | null | undefined, authorName?: string) => {
    const w = who(authorId, authorName);
    return w ? ` _(${w})_` : '';
  };
  const lines: string[] = [];
  lines.push(`# Ata completa — ${session.theme || 'Conselho sem tema definido'}`);
  lines.push('');
  lines.push(
    `> Sala ${session.code} · ${date} · ${session.players.length} participante(s)` +
      (identity === 'pseudonym'
        ? ' · autores indicados por pseudônimo da sala'
        : identity === 'anonymous'
          ? ' · sem indicação de autoria'
          : ' · autores indicados por nome'),
  );
  lines.push('');
  lines.push('## 1 · Sala de Espera');
  lines.push('');
  lines.push(`- **Tema:** ${oneLine(session.theme || 'não definido')}`);
  if (session.players.length === 0) {
    lines.push('- _Nenhum participante registrado._');
  } else if (identity === 'anonymous') {
    lines.push(`- ${session.players.length} participante(s)`);
  } else {
    session.players.forEach((p, i) => {
      const name = identity === 'names' ? `${p.avatar} ${p.name}` : `Participante ${i + 1}`;
      lines.push(`- ${name} — ${p.role === 'councilor' ? 'conselheiro ativo' : 'ouvinte'}`);
    });
  }
  if (session.materialActors.length === 0) {
    lines.push('- **Forças materiais:** _nenhuma registrada._');
  } else {
    lines.push(
      `- **Forças materiais:** ${session.materialActors.map((a) => oneLine(a.label)).join(' · ')}`,
    );
  }
  if ((session.people ?? []).length === 0) {
    lines.push('- **Pessoas e papéis:** _nenhum registrado._');
  } else {
    lines.push(
      `- **Pessoas e papéis:** ${(session.people ?? []).map((p) => oneLine(p.label)).join(' · ')}`,
    );
  }
  lines.push('');
  lines.push('## 2 · Conselho');
  lines.push('');
  for (const frame of RECORD_FRAMES) {
    lines.push(`### ${frame.icon} ${frame.title}`);
    lines.push('');
    const cards = session.cards.filter((c) => c.frame === frame.key);
    if (cards.length === 0) lines.push('_Nada registrado neste quadro._');
    else cards.forEach((c) => lines.push(`- ${oneLine(c.text)}${by(c.authorId, c.authorName)}`));
    lines.push('');
  }
  lines.push('## 3 · Histórias');
  lines.push('');
  const revealed = session.stories.filter((s) => s.revealed);
  if (revealed.length === 0) {
    lines.push('_Nenhum relato revelado._');
  } else {
    for (const story of revealed) {
      lines.push(`### Relato${by(story.authorId, story.authorName)}`);
      lines.push('');
      lines.push(oneLine(story.mirrored || story.blindDraft));
      lines.push('');
      const seals = session.seals.filter((seal) => seal.storyId === story.id);
      if (seals.length > 0) {
        lines.push('**Selos de ressonância:**');
        lines.push('');
        seals.forEach((seal) =>
          lines.push(`- ${oneLine(seal.content)}${by(seal.witnessId, seal.witnessName)}`),
        );
        lines.push('');
      }
    }
  }
  lines.push('_Relatos não revelados não fazem parte deste registro._');
  lines.push('');
  lines.push('## 4 · Rumos');
  lines.push('');
  if (session.rums.length === 0) lines.push('_Nenhum rumo mapeado._');
  else
    session.rums.forEach((r) =>
      lines.push(`- ${oneLine(r.text)}${by(r.authorId, r.authorName)}${r.workedBefore ? ' · já funcionou antes' : ''}`),
    );
  lines.push('');
  lines.push('## 5 · Pacto');
  lines.push('');
  lines.push('### Apostas coletivas');
  lines.push('');
  if (session.bets.length === 0) lines.push('_Nenhuma aposta registrada._');
  else
    session.bets.forEach((b, i) => lines.push(`${i + 1}. ${oneLine(b.text)}${by(null, b.authorName)}`));
  lines.push('');
  lines.push('### Rota experimental');
  lines.push('');
  lines.push(`- **Ação específica:** ${oneLine(session.route.action || 'não definida')}`);
  lines.push(`- **Contexto:** ${oneLine(session.route.context || 'não definido')}`);
  lines.push(`- **Gatilho habitual:** ${oneLine(session.route.trigger || 'não definido')}`);
  lines.push(
    `- **Suprimentos:** subsistência ${session.route.subsistence ? 'firme' : 'a revisar'} · combustível ${session.route.fuel ? 'firme' : 'a revisar'} · equipamento ${session.route.equipment ? 'firme' : 'a revisar'}`,
  );
  lines.push('');
  lines.push('## 6 · Declaração');
  lines.push('');
  lines.push('### Divergências mantidas');
  lines.push('');
  if (session.activeDivergences.length === 0) {
    lines.push('_Nenhuma divergência mantida registrada._');
  } else {
    lines.push(
      '| Divergência / Objeção | Força / Ator da Tensão | Indicador de Alarme (Canário na Mina) | Guardião do Alerta | Ação de Contingência / Mandato de Pausa |',
    );
    lines.push('|---|---|---|---|---|');
    session.activeDivergences.forEach((d) => {
      const guardian =
        identity === 'names'
          ? d.guardianName || 'não designado'
          : d.guardianId
            ? who(d.guardianId, d.guardianName) || 'não designado'
            : 'não designado';
      const cells = [
        oneLine(d.objection),
        oneLine(d.tensionLabel),
        oneLine(d.canary),
        guardian,
        oneLine(d.contingency || 'a decisão pausa imediatamente para reavaliação do conselho'),
      ].map(escapeCell);
      lines.push(`| ${cells.join(' | ')} |`);
    });
  }
  lines.push('');
  return lines.join('\n');
}
