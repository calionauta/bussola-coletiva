import { useState } from 'react';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import type { CouncilSession, Player, SessionAction } from '../types';

interface Props {
  session: CouncilSession;
  me: Player;
  onAct: (action: SessionAction) => void;
}

/** Mapeamento de Rumos: brechas de menor atrito e o que já funcionou antes. */
export default function RumsView({ session, me, onAct }: Props) {
  const [text, setText] = useState('');
  const [workedBefore, setWorkedBefore] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<string | null>(null);

  function add() {
    if (!text.trim()) return;
    onAct({
      type: 'addRum',
      rum: {
        id: crypto.randomUUID(),
        text: text.trim(),
        workedBefore,
        authorId: me.id,
        authorName: me.name,
      },
    });
    setText('');
    setWorkedBefore(false);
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
            <button type="button" className="btn btn-primary" disabled={!text.trim()} onClick={add}>
              + Mapear rumo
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
          title="Apagar este rumo?"
          message="Este rumo sai do mapa para todo mundo. Não tem volta."
          onCancel={() => setRemoveTarget(null)}
          onConfirm={() => {
            onAct({ type: 'removeRum', rumId: removeTarget, playerId: me.id });
            setRemoveTarget(null);
          }}
        />
      )}

      <div className="stage-footer">
        <p className="muted">
          {session.activeDivergences.length} divergência(s) mantida(s) e {session.rums.length} rumo(s) seguem para o
          pacto.
        </p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onAct({ type: 'setStage', stage: 'pact', playerId: me.id })}
        >
          Seguir para o Pacto →
        </button>
      </div>
    </div>
  );
}
