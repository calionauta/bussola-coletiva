import { useState } from 'react';
import { roomLink, STAGE_LABELS } from '../api';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import { useCountdown } from '../hooks';
import type { CouncilSession, Player, SessionAction } from '../types';

interface Props {
  session: CouncilSession | null;
  code: string;
  me: Player | null;
  onAct: (action: SessionAction) => Promise<boolean>;
  /** Envio em andamento: trava as ações do topo para não duplicar o clique. */
  pending: boolean;
  /** Provedores disponíveis: nome e modelo, sem chave. */
  aiProviders: Array<{ name: string; model: string; id: string }>;
  /** Apaga a sala no servidor. Só quem conduz vê o botão. */
  onDeleteRoom?: () => void;
}

/** HUD persistente com a faixa retrátil de atores não-humanos (Alteração 1). */
export default function ExpeditionHeader({ session, code, me, onAct, pending, aiProviders, onDeleteRoom }: Props) {
  const [open, setOpen] = useState(false);
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const remaining = useCountdown(session?.bellEndsAt);
  const advanceRemaining = useCountdown(session?.stageAdvanceEndsAt);

  const actors = session?.materialActors ?? [];
  const people = session?.people ?? [];
  const councilors = session?.players.filter((p) => p.role === 'councilor') ?? [];
  const readyCount = councilors.filter((p) => p.ready).length;
  const host = session?.players.find((p) => p.id === session.hostId) ?? null;
  const stageIndex = STAGE_LABELS.findIndex((item) => item.key === session?.stage);
  const previous = stageIndex > 0 ? STAGE_LABELS[stageIndex - 1] : null;
  const canGoBack = Boolean(me && session && me.id === session.hostId && previous);
  const others = session?.players.filter((p) => p.id !== me?.id) ?? [];
  const isHost = Boolean(me && session && me.id === session.hostId);
  // Saída segura: se quem conduz saiu, outra pessoa da mesa pode assumir.
  const canClaim = Boolean(me && session && !isHost && (!session.hostId || session.hostOnline === false));
  const aiInUse = session?.aiInUse ?? 'local';
  // Com um provedor só (ou nenhum), a escolha não aparece: não atrapalha a tela.
  const canPickAI = Boolean(isHost && aiProviders.length > 1);
  const requests = session?.requests ?? [];

  // O link completo é o convite: sem ele, ninguém abre a sala.
  async function copyRoomLink() {
    try {
      await navigator.clipboard.writeText(roomLink(code));
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1800);
    } catch {
      window.prompt('Copie o link da sala:', roomLink(code));
    }
  }

  return (
    <header className="expedition-header">
      <div className="hud-row">
        <div className="brand">
          <span className="brand-mark">🧭</span>
          <div>
            <strong>Bússola Coletiva</strong>
            <span className="room-code">sala {code}</span>
          </div>
          {session?.theme && <p className="hud-theme" title="Tema do conselho">{session.theme}</p>}
        </div>

        <nav className="stage-nav" aria-label="Etapas da expedição">
          {STAGE_LABELS.map((stage) => (
            <span
              key={stage.key}
              className={`stage-chip ${session?.stage === stage.key ? 'active' : ''}`}
            >
              {stage.label}
            </span>
          ))}
        </nav>

        <div className="hud-status">
          <button
            type="button"
            className="btn btn-ghost btn-small"
            title="Copiar o link do convite"
            onClick={copyRoomLink}
          >
            {linkCopied ? 'link copiado' : 'copiar link'}
          </button>
          {host && (
            <span className={`pill ${isHost ? 'pill-host' : ''}`}>
              🧭 {host.name} conduz{isHost ? ' (você)' : ''}
            </span>
          )}
          {me && session && !isHost && session.hostOnline === false && (
            <span className="pill pill-free" title="Quem conduzia saiu da sala">
              🧭 condução livre
            </span>
          )}
          {canClaim && (
            <button
              type="button"
              className="btn btn-ghost btn-small"
              title="Assumir a condução desta sala"
              disabled={pending}
              onClick={() => void onAct({ type: 'claimHost', playerId: me ? me.id : '' })}
            >
              assumir a condução
            </button>
          )}
          {isHost && others.length > 0 && (
            <div className="handoff">
              <button
                type="button"
                className="btn btn-ghost btn-small"
                title="Passar a condução para outra pessoa da mesa"
                disabled={pending}
                onClick={() => setHandoffOpen((v) => !v)}
              >
                passar comando
              </button>
              {handoffOpen && (
                <ul className="handoff-menu">
                  <li className="handoff-head">Quem conduz a partir de agora?</li>
                  {others.map((player) => (
                    <li key={player.id}>
                      <button
                        type="button"
                        className="handoff-option"
                        disabled={pending}
                        onClick={async () => {
                          if (await onAct({ type: 'setHost', playerId: me ? me.id : '', hostId: player.id })) setHandoffOpen(false);
                        }}
                      >
                        <span>{player.avatar}</span> {player.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {canGoBack && previous && (
            <button
              type="button"
              className="btn btn-ghost btn-small"
              title={`Voltar para ${previous.label}`}
              disabled={pending}
              onClick={() =>
                void onAct({ type: 'setStage', stage: previous.key, playerId: me ? me.id : '' })
              }
            >
              ◀ voltar
            </button>
          )}
          {isHost && requests.length > 0 && (
            <div className="handoff">
              <button
                type="button"
                className={`btn btn-ghost btn-small btn-pulse ${requestsOpen ? 'is-open' : ''}`}
                title="Pedidos de entrada esperando você"
                onClick={() => setRequestsOpen((value) => !value)}
              >
                🚪 pedidos ({requests.length})
              </button>
              {requestsOpen && (
                <ul className="handoff-menu">
                  <li className="handoff-head">Quem quer entrar</li>
                  {requests.map((request) => (
                    <li key={request.id} className="request-row">
                      <span>
                        {request.avatar} {request.name}
                      </span>
                      <span className="row-actions">
                        <button
                          type="button"
                          className="btn btn-small"
                          disabled={pending}
                          onClick={async () => {
                            if (await onAct({ type: 'approveRequest', playerId: me ? me.id : '', requestId: request.id })) setRequestsOpen(false);
                          }}
                        >
                          aceitar
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-small"
                          disabled={pending}
                          onClick={() =>
                            void onAct({ type: 'denyRequest', playerId: me ? me.id : '', requestId: request.id })
                          }
                        >
                          recusar
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="ai-box">
            <button
              type="button"
              className={`pill ai-pill ${aiInUse === 'local' ? '' : 'pill-ai'}`}
              title="O que muda com a IA?"
              aria-expanded={aiOpen}
              onClick={() => setAiOpen((value) => !value)}
            >
              {aiInUse === 'local' ? '📝 ata local' : `🧠 ${aiInUse}`}
            </button>
            {canPickAI && (
              <label className="ai-picker" title="Modelo que escreve a ata desta sala">
                <select
                  value={aiInUse}
                  disabled={pending}
                  onChange={(event) =>
                    void onAct({ type: 'setAI', playerId: me ? me.id : '', ai: event.target.value })
                  }
                >
                  <option value="local">local (sem custo)</option>
                  {aiProviders.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.id} (custo por uso)
                    </option>
                  ))}
                </select>
              </label>
            )}
            {aiOpen && (
              <div className="ai-note">
                {aiInUse === 'local' ? (
                  <>
                    <strong>📝 Ata local</strong>
                    <p>Sem custo. Funciona offline. O sistema organiza a ata na estrutura A/B.</p>
                    <p className="muted tiny">
                      Você perde: prosa sintetizada e a reescrita empática dos relatos.
                    </p>
                  </>
                ) : (
                  <>
                    <strong>🧠 {aiInUse}</strong>
                    <p>Ata em prosa e reescrita empática. Precisa de internet e da chave no servidor.</p>
                    <p className="muted tiny">
                      Custo por uso do provedor. Se ele falhar, a ata cai no local e a mesa é avisada.
                    </p>
                  </>
                )}
                {aiProviders.length === 0 && (
                  <p className="muted tiny">
                    Nenhum modelo cadastrado. Peça ao administrador para configurar AI_PROVIDERS.
                  </p>
                )}
                {aiInUse !== 'local' && !canPickAI && (
                  <p className="muted tiny">Só quem conduz troca o modelo.</p>
                )}
              </div>
            )}
          </div>
          {isHost && onDeleteRoom && (
            <div className="handoff">
              <button
                type="button"
                className="btn btn-ghost btn-small"
                title="Apagar esta sala para todo mundo"
                disabled={pending}
                onClick={() => setDeleteOpen((v) => !v)}
              >
                apagar sala
              </button>
            </div>
          )}
          {isHost && onDeleteRoom && deleteOpen && (
            <ConfirmDeleteModal
              title={`Apagar a sala ${code}?`}
              message="Isso apaga a sala para todo mundo. Não tem volta."
              confirmLabel="Apagar mesmo"
              onCancel={() => setDeleteOpen(false)}
              onConfirm={() => {
                setDeleteOpen(false);
                onDeleteRoom();
              }}
            />
          )}
          {session?.isSealed && <span className="pill pill-sealed">🔒 portas seladas</span>}
          {!session?.isSealed && councilors.length > 0 && (
            <span className="pill">
              {readyCount}/{councilors.length} prontos
            </span>
          )}
          {remaining > 0 && !session?.isSealed && (
            <span className="pill pill-bell">🔔 sino em {remaining}s</span>
          )}
          {session?.stageAdvanceEndsAt && me && (
            <span className="pill pill-bell advance-pill" role="status">⏳ Avançando em {advanceRemaining}s… <button type="button" className="btn-link" disabled={pending} onClick={() => void onAct({ type: 'cancelStageAdvance', playerId: me.id })}>Esperar mais</button></span>
          )}
        </div>
      </div>

      {session && (
        <div className={`actors-strip ${open ? 'open' : ''}`}>
          <button type="button" className="actors-toggle" onClick={() => setOpen((v) => !v)}>
            <span className="gear">⚙️</span>
            <span>
              Forças materiais ({actors.length})
              {people.length > 0 ? ` · Pessoas e papéis (${people.length})` : ''}
            </span>
            <span className="chevron">{open ? '▴' : '▾'}</span>
          </button>
          {open && (
            <div className="actors-body">
              {actors.length === 0 && people.length === 0 ? (
                <p className="muted">
                  Nada registrado ainda. A mesa ainda não nomeou o que dita seu comportamento.
                </p>
              ) : (
                <>
                  {actors.length > 0 && (
                    <ul className="actor-badges">
                      {actors.map((actor) => (
                        <li key={actor.id} className="actor-badge" title="Força material">
                          <span className="gear">⚙️</span>
                          {actor.label}
                        </li>
                      ))}
                    </ul>
                  )}
                  {people.length > 0 && (
                    <ul className="actor-badges">
                      {people.map((person) => (
                        <li key={person.id} className="actor-badge person-badge" title="Pessoa ou papel">
                          <span className="gear">👤</span>
                          {person.label}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
              <p className="muted tiny">
                O conselho deve considerar estas forças e estas pessoas antes de propor qualquer caminho.
              </p>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
