import { describe, expect, it } from 'vitest';
import { aiDefault, makeRoomCode, parseProviders } from '../src/shared';
import { applyAction, evaluateBell, requiresHostBadge, type RuleContext } from '../src/rules';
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
