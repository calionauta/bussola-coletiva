export type Stage = 'lobby' | 'council' | 'stories' | 'rums' | 'pact' | 'declaration';
export type PlayerRole = 'councilor' | 'listener';
export type FrameKey = 'concerns' | 'data' | 'issues' | 'solutions';
export type SealType = 'word' | 'image' | 'touchpoint' | 'transport';

export interface Player {
  id: string;
  name: string;
  avatar: string;
  role: PlayerRole;
  ready: boolean;
  /** Na etapa Histórias: quem marcou “prefiro passar” respondeu sem escrever relato. */
  storyPassed?: boolean;
}

/** Força material: o que está fora das pessoas e pesa no grupo (custo, regra, distância). */
export interface MaterialActor {
  id: string;
  label: string;
  createdBy: string;
}

/** Pessoa ou papel que também age sobre o grupo. Separado das forças materiais. */
export interface Person {
  id: string;
  label: string;
  createdBy: string;
}

/** Divergência mantida + canário na mina + guardião do alerta. */
export interface ActiveDivergence {
  id: string;
  objection: string;
  tensionActorId: string | null;
  tensionLabel: string;
  /** Pessoa/papel ou força material: decide o ícone e o texto do ator da tensão. */
  tensionKind?: 'person' | 'force';
  canary: string;
  contingency: string;
  guardianId: string | null;
  guardianName: string;
  createdBy: string;
  createdByName: string;
}

export interface BoardCard {
  id: string;
  frame: FrameKey;
  text: string;
  authorId: string;
  authorName: string;
}

export interface Bet {
  id: string;
  text: string;
  authorName: string;
}

/** Deep Canvassing na cabine hermética: rascunho oculto até o autor revelar. */
export interface Story {
  id: string;
  authorId: string;
  authorName: string;
  blindDraft: string;
  mirrored: string | null;
  revealed: boolean;
}

/** Ecoautoria: selo de ressonância depositado por uma testemunha externa. */
export interface WitnessSeal {
  id: string;
  storyId: string;
  witnessId: string;
  witnessName: string;
  type: SealType;
  content: string;
}

/** Mapeamento de Rumos: brecha de menor atrito. */
export interface Rum {
  id: string;
  text: string;
  workedBefore: boolean;
  authorId: string;
  authorName: string;
}

export interface ExperimentalRoute {
  action: string;
  context: string;
  trigger: string;
  subsistence: boolean;
  fuel: boolean;
  equipment: boolean;
}

/** Pedido de entrada de quem só tem o código da sala. */
export interface JoinRequest {
  id: string;
  name: string;
  avatar: string;
  at: number;
  status: 'pending' | 'approved' | 'denied';
  /** Preenchido quando quem conduz aceita. */
  playerId?: string;
  approvedAt?: number;
  /** Preenchido quando quem conduz recusa. */
  deniedAt?: number;
}

export interface Declaration {
  markdown: string;
  generatedAt: string;
  /** "local" ou "provedor/modelo" (ex.: "openai/gpt-4o-mini"). */
  source: string;
  /** Preenchido quando o provedor da sala falhou e a ata caiu para o local. */
  fallbackFrom?: string;
  /** Aviso legível sobre a queda, para a mesa ver na tela. */
  warning?: string;
  /** Assinatura do conteúdo da mesa no momento em que a ata foi gerada. */
  signature?: string;
}

export interface CouncilSession {
  id: string;
  code: string;
  stage: Stage;
  theme: string;
  players: Player[];
  materialActors: MaterialActor[];
  /** Pessoas e papéis (sala antiga pode não ter: o servidor completa com lista vazia). */
  people?: Person[];
  activeDivergences: ActiveDivergence[];
  cards: BoardCard[];
  stories: Story[];
  seals: WitnessSeal[];
  rums: Rum[];
  bets: Bet[];
  route: ExperimentalRoute;
  isSealed: boolean;
  /** Sala de exemplo criada pelo botão: o servidor apaga sozinha no prazo. */
  example?: boolean;
  /** Nascimento da sala (ms). Prazo da sala de exemplo corre daqui. */
  createdAt?: number;
  bellEndsAt: number | null;
  /** Avanço de etapa proposto: quando chegar a hora, a mesa avança sozinha. */
  stageAdvanceEndsAt?: number | null;
  stageAdvanceById?: string | null;
  stageAdvanceByName?: string | null;
  extensionUsed: boolean;
  declaration: Declaration | null;
  /** Facilitador: a primeira pessoa que entra na sala. Só ele volta uma etapa. */
  hostId: string | null;
  /** Calculado pelo servidor: a ata salva não corresponde mais ao conteúdo da mesa. */
  declarationStale?: boolean;
  /** Calculado pelo servidor: quem conduz ainda está na sala. */
  hostOnline?: boolean;
  /** Pedidos de entrada esperando aprovação. Só quem conduz recebe a lista. */
  requests?: JoinRequest[];
  /** Provedor/modelo escolhido pela sala ("local" quando não há escolha). */
  ai?: string;
  /** Calculado pelo servidor: provedor que a sala usa agora, já com o padrão aplicado. */
  aiInUse?: string;
  /** Segredo de acesso da sala. Fica só no disco e nunca chega ao navegador. */
  key?: string;
  /** Crachá de quem conduz. Gira a cada troca de comando. Nunca chega ao navegador. */
  hostKey?: string;
  /** Versão da sala no servidor. Muda a cada gravação. Usada só para saber o que é novo. */
  version?: number;
}

export type SessionAction =
  | {
      type: 'updateSelf';
      playerId: string;
      patch: Partial<Pick<Player, 'name' | 'avatar' | 'role' | 'ready'>>;
    }
  | { type: 'requestExtension'; playerId: string }
  | { type: 'proposeStageAdvance'; playerId: string }
  | { type: 'cancelStageAdvance'; playerId: string }
  | { type: 'setTheme'; theme: string }
  | { type: 'addActor'; actor: MaterialActor }
  | { type: 'removeActor'; actorId: string; playerId: string }
  | { type: 'addPerson'; person: Person }
  | { type: 'removePerson'; personId: string; playerId: string }
  | { type: 'addCard'; card: BoardCard }
  | { type: 'removeCard'; cardId: string; playerId: string }
  | { type: 'addDivergence'; divergence: ActiveDivergence }
  | { type: 'removeDivergence'; divergenceId: string; playerId: string }
  | {
      type: 'setDivergenceGuardian';
      divergenceId: string;
      guardianId: string | null;
      guardianName: string;
    }
  | { type: 'setDivergenceContingency'; divergenceId: string; contingency: string }
  | { type: 'addStory'; story: Story }
  | { type: 'updateStory'; storyId: string; playerId: string; text: string }
  | { type: 'setStoryPass'; playerId: string; passed: boolean }
  | { type: 'updateMirror'; storyId: string; mirrored: string }
  | { type: 'revealStory'; storyId: string; playerId: string }
  | { type: 'addSeal'; seal: WitnessSeal }
  | { type: 'addRum'; rum: Rum }
  | { type: 'removeRum'; rumId: string; playerId: string }
  | { type: 'addBet'; bet: Bet }
  | { type: 'setRoute'; route: Partial<ExperimentalRoute> }
  | { type: 'setStage'; stage: Stage; playerId: string }
  | { type: 'setHost'; playerId: string; hostId: string }
  | { type: 'setAI'; playerId: string; ai: string }
  | { type: 'approveRequest'; playerId: string; requestId: string }
  | { type: 'denyRequest'; playerId: string; requestId: string }
  | { type: 'claimHost'; playerId: string }
  | { type: 'seal' };
