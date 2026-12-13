import { describe, expect, it } from 'vitest';
import { aiDefault, APP_VERSION, makeRoomCode, parseProviders } from '../src/shared';
import {
  applyAction,
  buildFullRecord,
  councilGate,
  evaluateBell,
  evaluateStageAdvance,
  exampleExpired,
  requiresHostBadge,
  type RuleContext,
} from '../src/rules';
import type { CouncilSession } from '../src/types';

function ctx(over: Partial<RuleContext> = {}): RuleContext {
  return {
    providers: [],
    newId: () => 'new-id',
    touch: () => undefined,
    hostOnline: () => false,
    now: () => 1_000,
    ...over,
  };
}

function baseSession(over: Partial<CouncilSession> = {}): CouncilSession {
  return {
    id: 's1',
    code: 'TEST1',
    stage: 'lobby',
    theme: 'Tema original',
    players: [
      { id: 'host', name: 'Host', avatar: '🦊', role: 'councilor', ready: true },
      { id: 'guest', name: 'Guest', avatar: '🐢', role: 'councilor', ready: true },
    ],
    materialActors: [],
    activeDivergences: [],
    cards: [],
    stories: [],
    seals: [],
    rums: [],
    bets: [],
    route: { action: '', context: '', trigger: '', subsistence: false, fuel: false, equipment: false },
    isSealed: false,
    bellEndsAt: null,
    extensionUsed: false,
    declaration: null,
    hostId: 'host',
    ...over,
  };
}

describe('tema', () => {
  it('precisa do crachá de quem conduz', () => {
    expect(requiresHostBadge(baseSession(), { type: 'setTheme', theme: 'x' })).toBe(true);
  });

  it('muda no lobby antes de selar', () => {
    const s = baseSession();
    const r = applyAction(s, { type: 'setTheme', theme: 'Novo tema' }, ctx());
    expect(r.rejected).toBeUndefined();
    expect(s.theme).toBe('Novo tema');
  });

  it('depois de selar, devolve erro claro e não muda', () => {
    const s = baseSession({ isSealed: true });
    const r = applyAction(s, { type: 'setTheme', theme: 'Tarde demais' }, ctx());
    expect(r.rejected).toMatch(/fechou quando as portas selaram/);
    expect(s.theme).toBe('Tema original');
  });
});

describe('sino e selar', () => {
  it('todos prontos abre a contagem de 10s', () => {
    const s = baseSession();
    expect(evaluateBell(s, 5_000)).toBe(true);
    expect(s.bellEndsAt).toBe(15_000);
    expect(s.isSealed).toBe(false);
  });

  it('fim da contagem sela e abre o conselho', () => {
    const s = baseSession({ bellEndsAt: 15_000 });
    expect(evaluateBell(s, 15_001)).toBe(true);
    expect(s.isSealed).toBe(true);
    expect(s.stage).toBe('council');
  });

  it('selar pede o crachá de quem conduz', () => {
    expect(requiresHostBadge(baseSession(), { type: 'seal' })).toBe(true);
  });

  it('selar com a contagem aberta fecha na mesma hora', () => {
    const s = baseSession({ bellEndsAt: 99_000 });
    applyAction(s, { type: 'seal' }, ctx());
    expect(s.isSealed).toBe(true);
    expect(s.stage).toBe('council');
  });

  it('selar sem contagem fecha na hora', () => {
    const s = baseSession();
    applyAction(s, { type: 'seal' }, ctx());
    expect(s.isSealed).toBe(true);
  });
});

describe('provedores e código da sala', () => {
  it('AI_PROVIDERS inválido falha na hora, sem cair em silêncio', () => {
    expect(() => parseProviders({ AI_PROVIDERS: 'não-json' })).toThrow(/AI_PROVIDERS inválido/);
    expect(() => parseProviders({ AI_PROVIDERS: '[]' })).toThrow(/lista vazia/);
    expect(() => parseProviders({ AI_PROVIDERS: '[{"name":"x"}]' })).toThrow(/name e model/);
  });

  it('sem env, modo local tem lista vazia e padrão local', () => {
    expect(parseProviders({})).toEqual([]);
    expect(aiDefault({}, [])).toBe('local');
  });

  it('código da sala tem 5 letras sem confusas', () => {
    const code = makeRoomCode(() => 0);
    expect(code).toBe('AAAAA');
    expect(makeRoomCode()).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
  });
});

describe('etapas', () => {
  it('mover etapa já pede o crachá; propor a contagem, não', () => {
    const s = baseSession({ stage: 'council', isSealed: true });
    expect(requiresHostBadge(s, { type: 'setStage', stage: 'lobby', playerId: 'host' })).toBe(true);
    expect(requiresHostBadge(s, { type: 'setStage', stage: 'stories', playerId: 'guest' })).toBe(true);
    expect(requiresHostBadge(s, { type: 'proposeStageAdvance', playerId: 'guest' })).toBe(false);
  });
});

describe('ata completa', () => {
  function richSession(over: Partial<CouncilSession> = {}): CouncilSession {
    return baseSession({
      stage: 'declaration',
      isSealed: true,
      cards: [
        { id: 'c1', frame: 'concerns', text: 'Medo | real', authorId: 'host', authorName: 'Host' },
        { id: 'c2', frame: 'data', text: 'Temos 2h', authorId: 'guest', authorName: 'Guest' },
      ],
      stories: [
        { id: 's-open', authorId: 'host', authorName: 'Host', blindDraft: 'Relato aberto', mirrored: null, revealed: true },
        { id: 's-secret', authorId: 'guest', authorName: 'Guest', blindDraft: 'SEGREDO NAO REVELAR', mirrored: null, revealed: false },
      ],
      seals: [
        { id: 'seal1', storyId: 's-open', witnessId: 'guest', witnessName: 'Guest', type: 'word', content: 'Selo forte' },
      ],
      rums: [{ id: 'r1', text: 'Testar horta', workedBefore: true, authorId: 'host', authorName: 'Host' }],
      bets: [{ id: 'b1', text: 'Revisar em 2 semanas', authorName: 'Host' }],
      route: { action: 'Testar', context: 'Sábado', trigger: 'Segunda', subsistence: true, fuel: false, equipment: true },
      ...over,
    });
  }

  it('estrutura por etapas e pseudônimo estável', () => {
    const md = buildFullRecord(richSession(), { identity: 'pseudonym', now: new Date('2026-12-10T12:00:00') });
    expect(md).toContain('## 1 · Sala de Espera');
    expect(md).toContain('## 2 · Conselho');
    expect(md).toContain('## 3 · Histórias');
    expect(md).toContain('## 4 · Rumos');
    expect(md).toContain('## 5 · Pacto');
    expect(md).toContain('## 6 · Declaração');
    expect(md).toContain('Participante 1');
    expect(md).toContain('Participante 2');
    expect(md).not.toContain('Host');
    expect(md).not.toContain('Guest');
    expect(md).not.toContain('SEGREDO NAO REVELAR');
    expect(md).toContain('Relato aberto');
    expect(md).toContain('Selo forte');
  });

  it('anomino remove autores e nomes mostram quem escreveu', () => {
    const anon = buildFullRecord(richSession(), { identity: 'anonymous' });
    expect(anon).not.toContain('Host');
    expect(anon).not.toContain('Guest');
    expect(anon).not.toContain('Participante 1');
    const named = buildFullRecord(richSession(), { identity: 'names' });
    expect(named).toContain('Host');
    expect(named).toContain('Guest');
  });

  it('texto com pipe não quebra a tabela', () => {
    const s = richSession({
      activeDivergences: [{
        id: 'd1', objection: 'a | b', tensionActorId: null, tensionLabel: 't | u', canary: 'c', contingency: 'pausar', guardianId: 'guest', guardianName: 'Guest', createdBy: 'host', createdByName: 'Host',
      }],
    });
    const md = buildFullRecord(s, { identity: 'pseudonym' });
    expect(md).toContain('a / b');
    expect(md).not.toContain('a | b');
  });
});

describe('versão ativa', () => { it('tem valor no health', () => { expect(APP_VERSION.length).toBeGreaterThan(0); }); });

describe('prazo da sala de exemplo', () => {
  it('sala de exemplo vence após 2 horas da criação', () => {
    const s = baseSession({ example: true, createdAt: 1_000 });
    expect(exampleExpired(s, 1_000, 1_000)).toBe(false);
    expect(exampleExpired(s, 1_000 + 2 * 60 * 60_000 - 1, 1_000)).toBe(false);
    expect(exampleExpired(s, 1_000 + 2 * 60 * 60_000, 1_000)).toBe(true);
  });

  it('sala normal nunca vence', () => {
    const s = baseSession({ createdAt: 1_000 });
    expect(exampleExpired(s, 999_999_999_999, 1_000)).toBe(false);
  });

  it('sem hora de nascimento, sala de exemplo não vence por engano', () => {
    const s = baseSession({ example: true });
    expect(exampleExpired(s, 999_999_999_999, null)).toBe(false);
    expect(exampleExpired(s, 999_999_999_999, undefined)).toBe(false);
  });
});

describe('avanço proposto', () => {
  const sealed = () => baseSession({ stage: 'council', isSealed: true });

  it('qualquer pessoa propõe a contagem de 10s', () => {
    const s = sealed();
    const r = applyAction(s, { type: 'proposeStageAdvance', playerId: 'guest' }, ctx({ now: () => 1_000 }));
    expect(r.rejected).toBeUndefined();
    expect(s.stageAdvanceEndsAt).toBe(11_000);
    expect(s.stageAdvanceByName).toBe('Guest');
  });

  it('no fim da contagem, avança um passo só', () => {
    const s = sealed();
    applyAction(s, { type: 'proposeStageAdvance', playerId: 'guest' }, ctx({ now: () => 1_000 }));
    expect(evaluateStageAdvance(s, 10_999)).toBe(false);
    expect(s.stage).toBe('council');
    expect(evaluateStageAdvance(s, 11_000)).toBe(true);
    expect(s.stage).toBe('stories');
    expect(s.stageAdvanceEndsAt).toBeNull();
  });

  it('qualquer pessoa pode cancelar com “Esperar mais”', () => {
    const s = sealed();
    applyAction(s, { type: 'proposeStageAdvance', playerId: 'host' }, ctx({ now: () => 1_000 }));
    applyAction(s, { type: 'cancelStageAdvance', playerId: 'guest' }, ctx());
    expect(s.stageAdvanceEndsAt).toBeNull();
    expect(evaluateStageAdvance(s, 99_000)).toBe(false);
    expect(s.stage).toBe('council');
  });

  it('avançar já (setStage) é só de quem conduz', () => {
    const s = sealed();
    // O crachá é exigido de quem tenta mover já; a regra da mesa só aceita quem conduz.
    expect(requiresHostBadge(s, { type: 'setStage', stage: 'stories', playerId: 'guest' })).toBe(true);
    expect(requiresHostBadge(s, { type: 'setStage', stage: 'stories', playerId: 'host' })).toBe(true);
    const r = applyAction(s, { type: 'setStage', stage: 'stories', playerId: 'guest' }, ctx());
    expect(s.stage).toBe('council');
    expect(r.applied.stage).toBe('council');
    void r;
  });

  it('quem conduz avança já', () => {
    const s = sealed();
    applyAction(s, { type: 'setStage', stage: 'stories', playerId: 'host' }, ctx());
    expect(s.stage).toBe('stories');
  });

  it('sem selar, ninguém propõe nem avança', () => {
    const s = baseSession({ stage: 'council', isSealed: false });
    applyAction(s, { type: 'proposeStageAdvance', playerId: 'guest' }, ctx());
    expect(s.stageAdvanceEndsAt ?? null).toBeNull();
    applyAction(s, { type: 'setStage', stage: 'stories', playerId: 'host' }, ctx());
    expect(s.stage).toBe('council');
  });

  it('no lobby aberto, propor entrar usa a mesma contagem do sino', () => {
    const s = baseSession();
    const r = applyAction(s, { type: 'proposeStageAdvance', playerId: 'guest' }, ctx({ now: () => 1_000 }));
    expect(r.rejected).toBeUndefined();
    // Uma contagem só: o relógio do sino, sem segunda contagem do rodapé.
    expect(s.bellEndsAt).toBe(11_000);
    expect(s.stageAdvanceEndsAt ?? null).toBeNull();
    expect(evaluateBell(s, 10_999)).toBe(false);
    expect(evaluateBell(s, 11_000)).toBe(true);
    expect(s.stage).toBe('council');
    expect(s.isSealed).toBe(true);
  });

  it('propor de novo no lobby não empurra a contagem', () => {
    const s = baseSession();
    applyAction(s, { type: 'proposeStageAdvance', playerId: 'guest' }, ctx({ now: () => 1_000 }));
    applyAction(s, { type: 'proposeStageAdvance', playerId: 'host' }, ctx({ now: () => 4_000 }));
    expect(s.bellEndsAt).toBe(11_000);
    expect(s.stageAdvanceEndsAt ?? null).toBeNull();
  });

  it('quem desmarca “estou pronto” derruba a contagem do sino', () => {
    const s = baseSession();
    applyAction(s, { type: 'proposeStageAdvance', playerId: 'guest' }, ctx({ now: () => 1_000 }));
    s.players[1].ready = false;
    expect(evaluateBell(s, 2_000)).toBe(true);
    expect(s.bellEndsAt).toBeNull();
    expect(evaluateBell(s, 99_000)).toBe(false);
    expect(s.stage).toBe('lobby');
    expect(s.isSealed).toBe(false);
  });

  it('quem conduz entra no Conselho na hora, pelo lobby aberto', () => {
    const s = baseSession();
    expect(requiresHostBadge(s, { type: 'setStage', stage: 'council', playerId: 'host' })).toBe(true);
    applyAction(s, { type: 'setStage', stage: 'council', playerId: 'host' }, ctx());
    expect(s.stage).toBe('council');
    expect(s.isSealed).toBe(true);
    // quem não conduz não entra já;
    const outra = baseSession();
    applyAction(outra, { type: 'setStage', stage: 'council', playerId: 'guest' }, ctx());
    expect(outra.stage).toBe('lobby');
  });

  it('entrar no Conselho espera o mesmo sinal do sino: todos prontos', () => {
    const s = baseSession({
      players: [
        { id: 'host', name: 'Host', avatar: '🦊', role: 'councilor', ready: true },
        { id: 'guest', name: 'Guest', avatar: '🐢', role: 'councilor', ready: false },
      ],
    });
    expect(councilGate(s)).toMatch(/estou pronto/);
    const r = applyAction(s, { type: 'proposeStageAdvance', playerId: 'guest' }, ctx({ now: () => 1_000 }));
    expect(r.rejected).toMatch(/estou pronto/);
    expect(s.stageAdvanceEndsAt ?? null).toBeNull();
    // Nem quem conduz entra já pelo rodapé enquanto falta alguém.
    const já = applyAction(s, { type: 'setStage', stage: 'council', playerId: 'host' }, ctx());
    expect(já.rejected).toMatch(/estou pronto/);
    expect(s.stage).toBe('lobby');
    expect(s.isSealed).toBe(false);
  });

  it('sem conselheiro ativo, o rodapé explica e quem conduz ainda sela', () => {
    const s = baseSession({
      players: [{ id: 'listener', name: 'Ouvinte', avatar: '👁️', role: 'listener', ready: true }],
    });
    expect(councilGate(s)).toMatch(/não há conselheiro ativo/);
    applyAction(s, { type: 'seal' }, ctx({ now: () => 2_000 }));
    expect(s.stage).toBe('council');
    expect(s.isSealed).toBe(true);
  });

  it('se alguém desmarca “estou pronto”, a contagem de entrar cai', () => {
    const s = baseSession();
    applyAction(s, { type: 'proposeStageAdvance', playerId: 'guest' }, ctx({ now: () => 1_000 }));
    expect(s.bellEndsAt).toBe(11_000);
    expect(s.stageAdvanceEndsAt ?? null).toBeNull();
    s.players[1].ready = false;
    expect(evaluateBell(s, 2_000)).toBe(true);
    expect(s.bellEndsAt).toBeNull();
    expect(s.stageAdvanceEndsAt ?? null).toBeNull();
    expect(evaluateStageAdvance(s, 99_000)).toBe(false);
    expect(s.stage).toBe('lobby');
  });

  it('selar pelo sino cancela a proposta de entrar, sem avanço duplo', () => {
    const s = baseSession();
    applyAction(s, { type: 'proposeStageAdvance', playerId: 'guest' }, ctx({ now: () => 1_000 }));
    applyAction(s, { type: 'seal' }, ctx({ now: () => 2_000 }));
    expect(s.stage).toBe('council');
    expect(s.isSealed).toBe(true);
    expect(s.stageAdvanceEndsAt).toBeNull();
    expect(evaluateStageAdvance(s, 99_000)).toBe(false);
    expect(s.stage).toBe('council');
  });
});

describe('histórias: editar e passar', () => {
  it('só o autor edita o próprio relato, e só antes de revelar', () => {
    const s = baseSession({
      stories: [{ id: 'st1', authorId: 'guest', authorName: 'Guest', blindDraft: 'antes', mirrored: 'x', revealed: false }],
    });
    applyAction(s, { type: 'updateStory', storyId: 'st1', playerId: 'host', text: 'depois' }, ctx());
    expect(s.stories[0].blindDraft).toBe('antes');
    applyAction(s, { type: 'updateStory', storyId: 'st1', playerId: 'guest', text: 'depois' }, ctx());
    expect(s.stories[0].blindDraft).toBe('depois');
    expect(s.stories[0].mirrored).toBeNull();
  });

  it('“prefiro passar” marca e desmarca a resposta', () => {
    const s = baseSession();
    applyAction(s, { type: 'setStoryPass', playerId: 'guest', passed: true }, ctx());
    expect(s.players.find((p) => p.id === 'guest')?.storyPassed).toBe(true);
    applyAction(s, { type: 'setStoryPass', playerId: 'guest', passed: false }, ctx());
    expect(s.players.find((p) => p.id === 'guest')?.storyPassed).toBe(false);
  });
});

describe('forças materiais e pessoas', () => {
  it('pessoa entra em lista própria, nunca em forças materiais', () => {
    const s = baseSession();
    applyAction(s, { type: 'addPerson', person: { id: 'p1', label: 'meu irmão', createdBy: 'host' } }, ctx());
    expect(s.materialActors).toHaveLength(0);
    expect(s.people?.map((p) => p.label)).toEqual(['meu irmão']);
  });

  it('força entra em forças materiais e não cria pessoa', () => {
    const s = baseSession();
    applyAction(s, { type: 'addActor', actor: { id: 'a1', label: 'o aluguel', createdBy: 'host' } }, ctx());
    expect(s.materialActors.map((a) => a.label)).toEqual(['o aluguel']);
    expect(s.people ?? []).toEqual([]);
  });

  it('sala antiga sem lista de pessoas recebe lista vazia no primeiro uso', () => {
    const s = baseSession();
    delete (s as { people?: unknown }).people;
    applyAction(s, { type: 'removePerson', personId: 'x', playerId: 'host' }, ctx());
    expect(s.people).toEqual([]);
  });

  it('divergência guarda o tipo do ator (pessoa ou força)', () => {
    const s = baseSession();
    const divergence = {
      id: 'd1', objection: 'objeção real', tensionActorId: null, tensionLabel: 'meu irmão',
      tensionKind: 'person' as const, canary: 'ele para de responder', contingency: 'pausar',
      guardianId: 'host', guardianName: 'Host', createdBy: 'host', createdByName: 'Host',
    };
    applyAction(s, { type: 'addDivergence', divergence }, ctx());
    expect(s.activeDivergences[0].tensionKind).toBe('person');
  });
});
