import { useState } from 'react';
import { useDraft } from '../hooks';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import type { CouncilSession, Player, SessionAction } from '../types';

interface Props {
  session: CouncilSession;
  me: Player;
  onAct: (action: SessionAction) => Promise<boolean>;
  pending: boolean;
}

/** Alteração 1: inventário de atores não-humanos / restrições materiais. */
export default function MaterialActorsSection({ session, me, onAct, pending }: Props) {
  const actorDraft = useDraft(session.code, 'actor');
  const draft = actorDraft.value;
  const setDraft = actorDraft.setValue;
  const [removeTarget, setRemoveTarget] = useState<{ id: string; label: string } | null>(null);

  async function add() {
    const label = draft.trim();
    if (!label || pending) return;
    // O texto só sai do campo depois que o servidor confirma.
    const ok = await onAct({
      type: 'addActor',
      actor: {
        id: crypto.randomUUID(),
        label,
        createdBy: me.id,
      },
    });
    if (ok) actorDraft.clear();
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
              void add();
            }
          }}
        />
        <button type="button" className="btn" onClick={() => void add()} disabled={pending || !draft.trim()}>
          {pending ? '⏳ Enviando…' : '+ Adicionar Força Material'}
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
                  disabled={pending}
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
          pending={pending}
          title="Apagar esta força?"
          message={`“${removeTarget.label}” sai da lista da mesa para todo mundo. Não tem volta.`}
          onCancel={() => setRemoveTarget(null)}
          onConfirm={async () => {
            if (await onAct({ type: 'removeActor', actorId: removeTarget.id, playerId: me.id })) setRemoveTarget(null);
          }}
        />
      )}
    </section>
  );
}
