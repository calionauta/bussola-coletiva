import { useState } from 'react';
import { AVATARS } from '../api';
import { useCountdown } from '../hooks';
import { councilGate, councilorsReady } from '../rules';
import type { CouncilSession, Player, PlayerRole, SessionAction } from '../types';
import ConfirmSealModal from './ConfirmSealModal';
import MaterialActorsSection from './MaterialActorsSection';
import SetupModal from './SetupModal';
import StageFooter from './StageFooter';

interface Props {
  session: CouncilSession;
  me: Player | null;
  busy: boolean;
  pending: boolean;
  pendingType?: string | null;
  onJoin: (name: string, avatar: string, role: PlayerRole) => void;
  onAct: (action: SessionAction) => Promise<boolean>;
  onExit: () => void;
}

export default function LobbyView({ session, me, busy, pending, pendingType, onJoin, onAct, onExit }: Props) {
  const [name, setName] = useState(me?.name ?? '');
  const [avatar, setAvatar] = useState(me?.avatar ?? AVATARS[0]);
  const [role, setRole] = useState<PlayerRole>(me?.role ?? 'councilor');
  const [setupOpen, setSetupOpen] = useState(false);
  const [sealOpen, setSealOpen] = useState(false);
  const remaining = useCountdown(session.bellEndsAt);

  const ready = councilorsReady(session);
  const gate = councilGate(session);
  // O rodapé explica o que falta: os nomes de quem ainda não marcou “estou pronto”.
  const footerBlock = gate && ready.waiting.length > 0 ? `${gate} Falta pouco: ${ready.waiting.join(', ')}.` : gate;

  if (!me) {
    return (
      <div className="lobby">
        <section className="panel checkin">
          <p className="eyebrow">Check-in pessoal</p>
          <h1>{session.theme || 'Conselho sem tema definido'}</h1>
          <p className="muted">
            {session.isSealed
              ? 'As portas estão seladas. Você entra como observador.'
              : 'Entre com seu nome real ou apelido. Cada nome é único nesta mesa: um crachá por pessoa.'}
          </p>
          <label className="field">
            <span>Seu nome ou apelido</span>
            <input
              value={name}
              maxLength={40}
              disabled={session.isSealed}
              placeholder="Como a mesa deve te chamar?"
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <div className="field">
            <span>Seu avatar</span>
            <div className="avatar-row">
              {AVATARS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`avatar ${avatar === option ? 'active' : ''}`}
                  disabled={session.isSealed}
                  onClick={() => setAvatar(option)}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Seu papel</span>
            <div className="role-row">
              <button
                type="button"
                className={`role ${role === 'councilor' ? 'active' : ''}`}
                disabled={session.isSealed}
                onClick={() => setRole('councilor')}
              >
                ✍️ Conselheiro Ativo
              </button>
              <button
                type="button"
                className={`role ${role === 'listener' ? 'active' : ''}`}
                disabled={session.isSealed}
                onClick={() => setRole('listener')}
              >
                👁️ Ouvinte
              </button>
            </div>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onExit}>
              Sair
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !name.trim()}
              onClick={() => onJoin(name, avatar, session.isSealed ? 'listener' : role)}
            >
              Entrar na roda
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="lobby">
      <section className="panel theme-card">
        <div className="panel-head">
          <h2>Tema do Conselho</h2>
          {!session.isSealed && me.id === session.hostId && (
            <button type="button" className="btn btn-ghost btn-small" disabled={pending} onClick={() => setSetupOpen(true)}>
              configurar
            </button>
          )}
        </div>
        <p className="theme-text">{session.theme || 'Ainda sem tema. Qual dilema compartilhado nos trouxe aqui?'}</p>
        {!session.isSealed && me.id !== session.hostId && (
          <p className="muted tiny">
            Quem conduz pode ajustar o tema antes de selar. Quer mudar? Peça para essa pessoa.
          </p>
        )}
      </section>

      <MaterialActorsSection session={session} me={me} onAct={onAct} pending={pending} />

      <section className="panel">
        <header className="panel-head">
          <h2>Quem está na mesa ({session.players.length})</h2>
          <span className={`pill ${session.isSealed ? 'pill-sealed' : ''}`}>
            {session.isSealed ? '🔒 selada' : `${ready.ready}/${ready.total} prontos`}
          </span>
        </header>
        {session.players.length === 0 ? (
          <p className="muted">
            Só você até agora. Use “copiar link” no topo e envie o convite para o grupo. Quem receber o
            link entra direto. Quem só tiver o código precisa pedir entrada.
          </p>
        ) : (
          <ul className="player-grid">
            {session.players.map((player) => (
              <li key={player.id} className={`player-card ${player.id === me.id ? 'is-me' : ''}`}>
                <span className="player-avatar">{player.avatar}</span>
                <div className="player-info">
                  <strong>{player.name}</strong>
                  <span className="muted tiny">
                    {player.role === 'councilor' ? '✍️ conselheiro ativo' : '👁️ ouvinte'}
                    {player.id === session.hostId ? ' · 🧭 facilitador' : ''}
                    {player.id === me.id ? ' · você' : ''}
                  </span>
                </div>
                {player.role === 'councilor' && (
                  <span className={`ready-dot ${player.ready ? 'on' : ''}`}>
                    {player.ready ? 'pronto' : 'aguardando'}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {!session.isSealed && (
        <section className="panel ignition">
          <header className="panel-head">
            <h2>Ignição consensual</h2>
            <span className="muted tiny">sem facilitador humano</span>
          </header>
          {remaining > 0 ? (
            <div className="bell-live">
              <strong>🔔 As portas se fecham em {remaining}s</strong>
              <p className="muted">
                Quem precisar de mais tempo pode objetar uma única vez.
                {session.extensionUsed ? ' A objeção protetora já foi usada.' : ''}
              </p>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn btn-warn"
                  disabled={pending || session.extensionUsed}
                  onClick={() => onAct({ type: 'requestExtension', playerId: me.id })}
                >
                  Ainda não! (+45s)
                </button>
                {me.id === session.hostId ? (
                  <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => setSealOpen(true)}>
                    Selar agora
                  </button>
                ) : (
                  <span className="muted tiny">Só quem conduz sela antes da hora. O sino fecha sozinho.</span>
                )}
              </div>
            </div>
          ) : (
            <>
              <p className="muted">
                Marque “estou pronto” quando estiver pronto. Quando todos os conselheiros ativos estiverem prontos, o
                sino abre uma contagem de 10s e sela as portas.
              </p>
              <div className="row-actions">
                <button
                  type="button"
                  className={`btn ${me.ready ? 'btn-ghost' : 'btn-primary'}`}
                  disabled={pending}
                  onClick={() =>
                    void onAct({ type: 'updateSelf', playerId: me.id, patch: { ready: !me.ready } })
                  }
                >
                  {pending ? '⏳ Enviando…' : me.ready ? 'Não estou pronto' : 'Estou pronto'}
                </button>
                {me.id === session.hostId ? (
                  <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => setSealOpen(true)}>
                    Selar as portas agora
                  </button>
                ) : (
                  <span className="muted tiny">Só quem conduz sela antes de todos prontos.</span>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* Passo do lobby: a mesa entra no Conselho pela contagem do sino. O
          rodapé mostra essa mesma contagem e quem conduz pode entrar já.
          Entrar sela as portas. */}
      <section className="panel">
        <StageFooter
          note={
            session.isSealed
              ? 'As portas estão seladas. Novos participantes entram apenas como observadores. O conselho está em curso.'
              : 'As portas ainda estão abertas. Entrar no Conselho sela as portas: quem chegar depois entra como ouvinte.'
          }
          nextStage="council"
          nextLabel="Entrar no Conselho"
          meId={me.id}
          isHost={me.id === session.hostId}
          advancePending={pending && pendingType === 'setStage'}
          proposePending={pending && pendingType === 'proposeStageAdvance'}
          advanceInProgress={Boolean(session.bellEndsAt)}
          advanceText={
            remaining > 0
              ? `A mesa entra no Conselho em ${remaining}s. Para mais tempo, use “Ainda não! (+45s)” acima.`
              : undefined
          }
          blockReason={footerBlock}
          onAct={onAct}
        />
      </section>

      {sealOpen && (
        <ConfirmSealModal
          pending={pending}
          readyCount={ready.ready}
          councilorCount={ready.total}
          onCancel={() => setSealOpen(false)}
          onConfirm={async () => {
            if (await onAct({ type: 'seal' })) setSealOpen(false);
          }}
        />
      )}

      {setupOpen && (
        <SetupModal
          theme={session.theme}
          disabled={session.isSealed}
          pending={pending}
          onClose={() => setSetupOpen(false)}
          onSave={async (theme) => onAct({ type: 'setTheme', theme })}
        />
      )}
    </div>
  );
}
