import { useState } from 'react';
import { FRAMES } from '../api';
import { clearDraft, readDraft, writeDraft } from '../drafts';
import type { CouncilSession, Player, SessionAction } from '../types';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import DivergenceCard from './DivergenceCard';
import DivergenceModal from './DivergenceModal';
import StageFooter from './StageFooter';

interface Props {
  session: CouncilSession;
  me: Player;
  onAct: (action: SessionAction) => Promise<boolean>;
  /** Envio em andamento: trava botões e mostra "enviando" no botão clicado. */
  pending: boolean;
  pendingType: string | null;
}

export default function DynamicBoardsView({ session, me, onAct, pending, pendingType }: Props) {
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(FRAMES.map((f) => [f.key, readDraft(session.code, `card:${f.key}`)])),
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [removeCard, setRemoveCard] = useState<{ id: string; text: string } | null>(null);
  const [removeDivergence, setRemoveDivergence] = useState<{ id: string; text: string } | null>(null);

  async function addCard(frame: string) {
    const text = (drafts[frame] || '').trim();
    if (!text || pending) return;
    // O texto só sai do campo depois que o servidor confirma.
    const ok = await onAct({
      type: 'addCard',
      card: {
        id: crypto.randomUUID(),
        frame: frame as (typeof FRAMES)[number]['key'],
        text,
        authorId: me.id,
        authorName: me.name,
      },
    });
    if (ok) {
      clearDraft(session.code, `card:${frame}`);
      setDrafts((current) => ({ ...current, [frame]: '' }));
    }
  }

  return (
    <div className="council">
      <section className="panel council-intro">
        <div>
          <p className="eyebrow">Facilitação Dinâmica · 4 quadros simultâneos</p>
          <h1>{session.theme || 'Conselho em curso'}</h1>
          <p className="muted">
            Emoções e queixas não são suprimidas: viram dados. Dados viram perguntas-chave. Perguntas viram avanços
            criativos.
          </p>
        </div>
        <button type="button" className="btn btn-warn btn-solene" disabled={pending} onClick={() => setModalOpen(true)}>
          ⚡ Registrar divergência — registre cedo, aqui nas preocupações
        </button>
      </section>

      <div className="boards">
        {FRAMES.map((frame) => {
          const cards = session.cards.filter((card) => card.frame === frame.key);
          return (
            <section key={frame.key} className={`panel board board-${frame.key}`}>
              <header className="board-head">
                <span className="board-icon">{frame.icon}</span>
                <div>
                  <h2>Quadro {FRAMES.indexOf(frame) + 1} · {frame.title}</h2>
                  <p className="muted tiny">{frame.hint}</p>
                </div>
              </header>

              <ul className="card-list">
                {cards.map((card) => (
                  <li key={card.id} className="idea-card">
                    <p>{card.text}</p>
                    <footer>
                      <span className="muted tiny">{card.authorName}</span>
                      {card.authorId === me.id && (
                        <button
                          type="button"
                          className="chip-remove"
                          title="Remover"
                          aria-label="Apagar esta carta"
                          disabled={pending}
                          onClick={() => setRemoveCard({ id: card.id, text: card.text })}
                        >
                          ✕
                        </button>
                      )}
                    </footer>
                  </li>
                ))}
                {cards.length === 0 && <li className="muted tiny empty">Ainda vazio.</li>}
              </ul>

              <div className="inline-form">
                  <input
                    value={drafts[frame.key] || ''}
                    maxLength={600}
                    placeholder="Escreva aqui…"
                    onChange={(event) => {
                      writeDraft(session.code, `card:${frame.key}`, event.target.value);
                      setDrafts({ ...drafts, [frame.key]: event.target.value });
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void addCard(frame.key);
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-small"
                    disabled={pending || !(drafts[frame.key] || '').trim()}
                    onClick={() => void addCard(frame.key)}
                  >
                    {pending && pendingType === 'addCard' ? '…' : '+'}
                  </button>
              </div>
            </section>
          );
        })}
      </div>

      <section className="panel divergence-panel">
        <header className="panel-head">
          <h2>🚨 Divergências Ativas na Mesa</h2>
          <span className="count-badge count-warn">{session.activeDivergences.length}</span>
        </header>
        <p className="muted">
          Objeções reais registradas. Elas sobrevivem ao consenso e passam para o Pacto com guardião e indicador de alarme.
        </p>
        {session.activeDivergences.length === 0 ? (
          <p className="muted tiny">Nenhuma objeção registrada. Silêncio unânime costuma ser consenso cosmético.</p>
        ) : (
          <ul className="divergence-list">
            {session.activeDivergences.map((d) => (
              <DivergenceCard key={d.id} divergence={d}>
                {d.createdBy === me.id && (
                  <button
                    type="button"
                    className="chip-remove"
                                              title="Remover"
                          aria-label="Apagar esta divergência"
                          disabled={pending}
                    onClick={() => setRemoveDivergence({ id: d.id, text: d.objection })}
                  >
                    ✕
                  </button>
                )}
              </DivergenceCard>
            ))}
          </ul>
        )}
      </section>

      <StageFooter
        note={`${session.activeDivergences.length} divergência(s) mantida(s) seguirão para a Parte B do pacto. Avançar abre uma contagem de 10s para a mesa — qualquer pessoa pode clicar em “Esperar mais”.`}
        nextStage="stories"
        nextLabel="Seguir para as Histórias"
        meId={me.id}
        isHost={me.id === session.hostId}
        advancePending={pending && pendingType === 'setStage'}
        proposePending={pending && pendingType === 'proposeStageAdvance'}
        advanceInProgress={Boolean(session.stageAdvanceEndsAt)}
        onAct={onAct}
      />

      {removeCard && (
        <ConfirmDeleteModal
          pending={pending}
          title="Apagar esta carta?"
          message={`“${removeCard.text}” sai do quadro para todo mundo. Não tem volta.`}
          onCancel={() => setRemoveCard(null)}
          onConfirm={async () => {
            if (await onAct({ type: 'removeCard', cardId: removeCard.id, playerId: me.id })) setRemoveCard(null);
          }}
        />
      )}
      {removeDivergence && (
        <ConfirmDeleteModal
          pending={pending}
          title="Apagar esta divergência?"
          message={`“${removeDivergence.text}” sai da mesa para todo mundo. Não tem volta.`}
          onCancel={() => setRemoveDivergence(null)}
          onConfirm={async () => {
            if (await onAct({ type: 'removeDivergence', divergenceId: removeDivergence.id, playerId: me.id })) setRemoveDivergence(null);
          }}
        />
      )}

      {modalOpen && (
        <DivergenceModal
          session={session}
          me={me}
          onClose={() => setModalOpen(false)}
          pending={pending}
          onSubmit={async (divergence) => {
            const ok = await onAct({ type: 'addDivergence', divergence });
            if (ok) setModalOpen(false);
            return ok;
          }}
        />
      )}
    </div>
  );
}
