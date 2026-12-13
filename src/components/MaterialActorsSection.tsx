import { useState } from 'react';
import { useDraft } from '../hooks';
import { LIMITS } from '../shared';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import type { CouncilSession, Player, SessionAction } from '../types';

interface Props {
  session: CouncilSession;
  me: Player;
  onAct: (action: SessionAction) => Promise<boolean>;
  pending: boolean;
}

/**
 * Duas listas separadas: forças materiais (custos, regras, distância) e
 * pessoas/papéis. Uma pessoa nunca entra como força material.
 */
export default function MaterialActorsSection({ session, me, onAct, pending }: Props) {
  const actorDraft = useDraft(session.code, 'actor');
  const personDraft = useDraft(session.code, 'person');
  const [removeActor, setRemoveActor] = useState<{ id: string; label: string } | null>(null);
  const [removePerson, setRemovePerson] = useState<{ id: string; label: string } | null>(null);
  const people = session.people ?? [];

  async function addActor() {
    const label = actorDraft.value.trim();
    if (!label || pending) return;
    const ok = await onAct({
      type: 'addActor',
      actor: { id: crypto.randomUUID(), label, createdBy: me.id },
    });
    if (ok) actorDraft.clear();
  }

  async function addPerson() {
    const label = personDraft.value.trim();
    if (!label || pending) return;
    const ok = await onAct({
      type: 'addPerson',
      person: { id: crypto.randomUUID(), label, createdBy: me.id },
    });
    if (ok) personDraft.clear();
  }

  return (
    <>
      <section className="panel actors-section">
        <header className="panel-head">
          <h2>
            <span className="gear">⚙️</span> Forças materiais
          </h2>
          <span className="count-badge">{session.materialActors.length}</span>
        </header>
        <p className="question">
          O que está fora das pessoas e pesa no grupo hoje? Custo, regra, distância, tempo, ferramenta, clima.
        </p>
        <label className="field">
          <span>Uma força por vez</span>
          <input
            value={actorDraft.value}
            maxLength={LIMITS.actorLabel}
            placeholder="Ex.: o aluguel de R$ 2.400"
            onChange={(event) => actorDraft.setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void addActor();
              }
            }}
          />
        </label>
        <div className="row-actions">
          <span className={`char-count ${actorDraft.value.length >= LIMITS.actorLabel ? 'full' : ''}`}>
            {actorDraft.value.length}/{LIMITS.actorLabel}
          </span>
          <button
            type="button"
            className="btn"
            onClick={() => void addActor()}
            disabled={pending || !actorDraft.value.trim()}
          >
            {pending ? '⏳ Enviando…' : '+ Adicionar força'}
          </button>
        </div>
        <p className="muted tiny">Exemplos: “o aluguel de R$ 2.400” · “a regra de aviso de 12 meses” · “400 km entre nós e eles”.</p>
        {session.materialActors.length === 0 ? (
          <p className="muted">Ainda nada. Comece pelo custo ou pela regra que mais pesa hoje.</p>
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
                    onClick={() => setRemoveActor({ id: actor.id, label: actor.label })}
                  >
                    ✕
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel actors-section">
        <header className="panel-head">
          <h2>
            <span className="gear">👤</span> Quem mais age aqui?
          </h2>
          <span className="count-badge">{people.length}</span>
        </header>
        <p className="question">
          Pessoas e papéis, fora do grupo, que também decidem ou pesam. Ex.: meu irmão, a vizinha, o gerente do banco.
        </p>
        <label className="field">
          <span>Uma pessoa ou papel por vez</span>
          <input
            value={personDraft.value}
            maxLength={LIMITS.personLabel}
            placeholder="Ex.: meu irmão, que mora perto deles"
            onChange={(event) => personDraft.setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void addPerson();
              }
            }}
          />
        </label>
        <div className="row-actions">
          <span className={`char-count ${personDraft.value.length >= LIMITS.personLabel ? 'full' : ''}`}>
            {personDraft.value.length}/{LIMITS.personLabel}
          </span>
          <button
            type="button"
            className="btn"
            onClick={() => void addPerson()}
            disabled={pending || !personDraft.value.trim()}
          >
            {pending ? '⏳ Enviando…' : '+ Adicionar pessoa'}
          </button>
        </div>
        {people.length === 0 ? (
          <p className="muted">Ainda nada. Nomeie quem, fora do grupo, decide ou pesa.</p>
        ) : (
          <ul className="actor-list">
            {people.map((person) => (
              <li key={person.id} className="actor-chip person-chip">
                <span className="gear">👤</span>
                <span>{person.label}</span>
                {person.createdBy === me.id && (
                  <button
                    type="button"
                    className="chip-remove"
                    title="Remover"
                    aria-label={`Remover ${person.label}`}
                    disabled={pending}
                    onClick={() => setRemovePerson({ id: person.id, label: person.label })}
                  >
                    ✕
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {removeActor && (
        <ConfirmDeleteModal
          pending={pending}
          title="Apagar esta força?"
          message={`“${removeActor.label}” sai da lista da mesa para todo mundo. Não tem volta.`}
          onCancel={() => setRemoveActor(null)}
          onConfirm={async () => {
            if (await onAct({ type: 'removeActor', actorId: removeActor.id, playerId: me.id })) setRemoveActor(null);
          }}
        />
      )}
      {removePerson && (
        <ConfirmDeleteModal
          pending={pending}
          title="Apagar esta pessoa ou papel?"
          message={`“${removePerson.label}” sai da lista da mesa para todo mundo. Não tem volta.`}
          onCancel={() => setRemovePerson(null)}
          onConfirm={async () => {
            if (await onAct({ type: 'removePerson', personId: removePerson.id, playerId: me.id })) setRemovePerson(null);
          }}
        />
      )}
    </>
  );
}
