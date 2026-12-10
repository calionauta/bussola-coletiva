import { describe, expect, it } from 'vitest';
import { aiDefault, APP_VERSION, makeRoomCode, parseProviders } from '../src/shared';
import { applyAction, buildFullRecord, evaluateBell, requiresHostBadge, type RuleContext } from '../src/rules';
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
  it('voltar etapa pede o crachá; avançar, não', () => {
    const s = baseSession({ stage: 'council', isSealed: true });
    expect(requiresHostBadge(s, { type: 'setStage', stage: 'lobby', playerId: 'host' })).toBe(true);
    expect(requiresHostBadge(s, { type: 'setStage', stage: 'stories', playerId: 'guest' })).toBe(false);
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
