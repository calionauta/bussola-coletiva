import { useState } from 'react';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import type { CouncilSession, Player, SessionAction } from '../types';

interface Props {
  session: CouncilSession;
  me: Player;
  onAct: (action: SessionAction) => void;
}

/** Alteração 1: inventário de atores não-humanos / restrições materiais. */
export default function MaterialActorsSection({ session, me, onAct }: Props) {
  const [draft, setDraft] = useState('');
  const [removeTarget, setRemoveTarget] = useState<{ id: string; label: string } | null>(null);

  function add() {
    const label = draft.trim();
    if (!label) return;
    onAct({
      type: 'addActor',
      actor: {
        id: crypto.randomUUID(),
        label,
        createdBy: me.id,
      },
    });
    setDraft('');
  }

  return (
    <section className="panel actors-section">
      <header className="panel-head">
        <h2>
          <span className="gear">⚙️</span> Forças Invisíveis &amp; Atores Não-Humanos
        </h2>
        <span className="count-badge">{session.materialActors.length}</span>
      </header>
      <p className="question">
        “Quais condições, regras, recursos ou limites estão ditando o comportamento do grupo hoje?”
      </p>
      <div className="inline-form">
        <input
          value={draft}
          maxLength={120}
          placeholder="Ex.: o orçamento · a regra da assembleia · a falta de mãos · o clima e a estação"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="btn" onClick={add} disabled={!draft.trim()}>
          + Adicionar Força Material
        </button>
      </div>
      {session.materialActors.length === 0 ? (
        <p className="muted">
          Nada registrado. Sem nomes concretos, o grupo culpa pessoas por forças que vêm da infraestrutura.
        </p>
      ) : (
        <ul className="actor-list">
          {session.materialActors.map((actor) => (
            <li key={actor.id} className="actor-chip">
              <span className="gear">⚙️</span>
              <span>{actor.label}</span>
              {actor.createdBy === me.id && (
                <button
                  type="button"
                  className="chip-remove"
                  title="Remover"
                  aria-label={`Remover ${actor.label}`}
                  onClick={() => setRemoveTarget({ id: actor.id, label: actor.label })}
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="muted tiny">Você pode remover apenas as forças que você registrou.</p>
      {removeTarget && (
        <ConfirmDeleteModal
          title="Apagar esta força?"
          message={`“${removeTarget.label}” sai da lista da mesa para todo mundo. Não tem volta.`}
          onCancel={() => setRemoveTarget(null)}
          onConfirm={() => {
            onAct({ type: 'removeActor', actorId: removeTarget.id, playerId: me.id });
            setRemoveTarget(null);
          }}
        />
      )}
    </section>
  );
}
