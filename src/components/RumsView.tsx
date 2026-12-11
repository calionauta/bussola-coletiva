import { useState } from 'react';
import { useDraft } from '../hooks';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import StageFooter from './StageFooter';
import type { CouncilSession, Player, SessionAction } from '../types';

interface Props {
  session: CouncilSession;
  me: Player;
  onAct: (action: SessionAction) => Promise<boolean>;
  pending: boolean;
  pendingType: string | null;
}

/** Mapeamento de Rumos: brechas de menor atrito e o que já funcionou antes. */
export default function RumsView({ session, me, onAct, pending, pendingType }: Props) {
  const rumDraft = useDraft(session.code, 'rum');
  const text = rumDraft.value;
  const setText = rumDraft.setValue;
  const [workedBefore, setWorkedBefore] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<string | null>(null);

  async function add() {
    if (!text.trim() || pending) return;
    const matchedBefore = workedBefore;
    // O rumo só sai do campo depois que o servidor confirma.
    const ok = await onAct({
      type: 'addRum',
      rum: {
        id: crypto.randomUUID(),
        text: text.trim(),
        workedBefore: matchedBefore,
        authorId: me.id,
        authorName: me.name,
      },
    });
    if (ok) {
      rumDraft.clear();
      setWorkedBefore(false);
    }
  }

  return (
    <div className="rums">
      <section className="panel">
        <p className="eyebrow">Pós-convergência · sem escolha precipitada</p>
        <h1>Mapeamento de Rumos</h1>
        <p className="muted">
          Antes de pactuar, mapeie os caminhos que oferecem menor resistência no presente — e o que já funcionou no
          passado.
        </p>
      </section>

      <section className="panel">
          <label className="field">
            <span>Qual caminho oferece menor atrito agora? O que já funcionou antes?</span>
            <textarea
              rows={3}
              maxLength={600}
              value={text}
              placeholder="Ex.: Começar pela horta comunitária, que o grupo já tocou uma vez, antes da obra maior."
              onChange={(event) => setText(event.target.value)}
            />
          </label>
          <label className="supply">
            <input
              type="checkbox"
              checked={workedBefore}
              onChange={(event) => setWorkedBefore(event.target.checked)}
            />
            Isso já funcionou antes com este grupo
          </label>
          <div className="row-actions" style={{ marginTop: 10 }}>
            <button type="button" className="btn btn-primary" disabled={pending || !text.trim()} onClick={() => void add()}>
              {pending && pendingType === 'addRum' ? '⏳ Enviando…' : '+ Mapear rumo'}
            </button>
          </div>
      </section>

      <section className="panel">
        <header className="panel-head">
          <h2>Rumos mapeados</h2>
          <span className="count-badge">{session.rums.length}</span>
        </header>
        {session.rums.length === 0 ? (
          <p className="muted tiny">Nenhum rumo mapeado ainda.</p>
        ) : (
          <ul className="rum-list">
            {session.rums.map((rum) => (
              <li key={rum.id} className="rum-card">
                <span className="rum-icon">{rum.workedBefore ? '✅' : '🛤️'}</span>
                <div>
                  <p>{rum.text}</p>
                  <span className="muted tiny">
                    {rum.authorName}
                    {rum.workedBefore ? ' · já funcionou antes' : ' · caminho de menor atrito'}
                  </span>
                </div>
                {rum.authorId === me.id && (
                  <button
                    type="button"
                    className="chip-remove"
                    disabled={pending}
                    aria-label="Apagar este rumo"
                    onClick={() => setRemoveTarget(rum.id)}
                  >
                    ✕
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {removeTarget && (
        <ConfirmDeleteModal
          pending={pending}
          title="Apagar este rumo?"
          message="Este rumo sai do mapa para todo mundo. Não tem volta."
          onCancel={() => setRemoveTarget(null)}
          onConfirm={async () => {
            if (await onAct({ type: 'removeRum', rumId: removeTarget, playerId: me.id })) setRemoveTarget(null);
          }}
        />
      )}

      <StageFooter
        note={`${session.activeDivergences.length} divergência(s) mantida(s) e ${session.rums.length} rumo(s) seguem para o pacto.`}
        nextStage="pact"
        nextLabel="Seguir para o Pacto"
        meId={me.id}
        isHost={me.id === session.hostId}
        advancePending={pending && pendingType === 'setStage'}
        proposePending={pending && pendingType === 'proposeStageAdvance'}
        advanceInProgress={Boolean(session.stageAdvanceEndsAt)}
        onAct={onAct}
      />
    </div>
  );
}
