import { useState } from 'react';
import { LIMITS } from '../shared';
import type { ActiveDivergence, CouncilSession, Player } from '../types';

interface Props {
  session: CouncilSession;
  me: Player;
  onClose: () => void;
  /** Devolve true só quando o servidor confirma; o modal só fecha no sucesso. */
  onSubmit: (divergence: ActiveDivergence) => Promise<boolean>;
  pending?: boolean;
}

const DEFAULT_CONTINGENCY = 'A decisão pausa imediatamente para reavaliação do conselho.';

/** Alteração 2: registro estruturado de objeção real + canário na mina + guardião. */
export default function DivergenceModal({ session, me, onClose, onSubmit, pending = false }: Props) {
  const councilors = session.players.filter((p) => p.role === 'councilor');
  const people = session.people ?? [];
  const [objection, setObjection] = useState('');
  // "persono:<id>" / "forca:<id>" vêm das listas; "nova:pessoa" / "nova:forca" pedem texto.
  const [choice, setChoice] = useState<string>('');
  const [manualActor, setManualActor] = useState('');
  const [canary, setCanary] = useState('');
  const [guardianId, setGuardianId] = useState<string>(me.id);
  const [contingency, setContingency] = useState('');

  const person = choice.startsWith('persono:')
    ? people.find((p) => p.id === choice.slice('persono:'.length))
    : undefined;
  const actor = choice.startsWith('forca:')
    ? session.materialActors.find((a) => a.id === choice.slice('forca:'.length))
    : undefined;
  const isNewPerson = choice === 'nova:pessoa';
  const isNewForce = choice === 'nova:forca';
  const tensionKind: 'person' | 'force' = person || isNewPerson ? 'person' : 'force';
  const tensionLabel = person?.label ?? actor?.label ?? manualActor.trim();
  const guardian = session.players.find((p) => p.id === guardianId) ?? me;
  const valid = objection.trim().length > 3 && tensionLabel.length > 1 && canary.trim().length > 3;

  async function submit() {
    if (!valid || pending) return;
    // O modal só fecha (e perde o texto) depois que o servidor confirma.
    const ok = await onSubmit({
      id: crypto.randomUUID(),
      objection: objection.trim(),
      tensionActorId: actor ? actor.id : null,
      tensionLabel,
      tensionKind,
      canary: canary.trim(),
      contingency: contingency.trim() || DEFAULT_CONTINGENCY,
      guardianId: guardian.id,
      guardianName: guardian.name,
      createdBy: me.id,
      createdByName: me.name,
    });
    if (ok) onClose();
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal modal-wide divergence-modal">
        <header className="modal-head">
          <h2>⚡ Registrar divergência</h2>
          <button type="button" className="btn-link" disabled={pending} onClick={onClose}>
            fechar
          </button>
        </header>
        <p className="muted">
          Aqui não se busca concordância. A objeção fica registrada e monitorada em vez de desaparecer.
        </p>

        <label className="field">
          <span>1 · A Divergência / Objeção</span>
          <textarea
            rows={3}
            maxLength={600}
            value={objection}
            placeholder="O que você considera um risco real ou insustentável no rumo atual?"
            onChange={(event) => setObjection(event.target.value)}
          />
        </label>

        <div className="field">
          <span>2 · Ator Responsável pela Tensão</span>
          <select
            value={choice}
            onChange={(event) => {
              setChoice(event.target.value);
              setManualActor('');
            }}
          >
            <option value="">Escolha da lista ou descreva…</option>
            {people.length > 0 && (
              <optgroup label="Pessoas e papéis">
                {people.map((item) => (
                  <option key={item.id} value={`persono:${item.id}`}>
                    👤 {item.label}
                  </option>
                ))}
              </optgroup>
            )}
            {session.materialActors.length > 0 && (
              <optgroup label="Forças materiais">
                {session.materialActors.map((item) => (
                  <option key={item.id} value={`forca:${item.id}`}>
                    ⚙️ {item.label}
                  </option>
                ))}
              </optgroup>
            )}
            <option value="nova:pessoa">👤 Outra pessoa ou papel (descrever)</option>
            <option value="nova:forca">⚙️ Outra força material (descrever)</option>
          </select>
          {(isNewPerson || isNewForce) && (
            <input
              value={manualActor}
              maxLength={isNewPerson ? LIMITS.personLabel : LIMITS.actorLabel}
              placeholder={
                isNewPerson
                  ? 'Ex.: meu irmão, que mora perto deles'
                  : 'Ex.: o aluguel de R$ 2.400'
              }
              onChange={(event) => setManualActor(event.target.value)}
            />
          )}
        </div>

        <label className="field">
          <span>3 · Indicador de alarme</span>
          <textarea
            rows={3}
            maxLength={600}
            value={canary}
            placeholder="Qual sinal concreto — um fato, um número, um acontecimento — indicará na prática que essa divergência se confirmou?"
            onChange={(event) => setCanary(event.target.value)}
          />
        </label>

        <div className="two-col">
          <div className="field">
            <span>4 · Quem vai acompanhar este alerta?</span>
            <p className="muted tiny">Você assume como padrão. Escolha outra pessoa só se ela concordar — a guarda pode mudar no Pacto.</p>
            <select value={guardianId} onChange={(event) => setGuardianId(event.target.value)}>
              {councilors.map((player) => (
                <option key={player.id} value={player.id}>
                  {player.avatar} {player.name}
                  {player.id === me.id ? ' (você)' : ''}
                </option>
              ))}
              {!councilors.some((p) => p.id === me.id) && <option value={me.id}>{me.name} (você)</option>}
            </select>
          </div>
          <div className="field">
            <span>Ação de Contingência (opcional)</span>
            <input
              value={contingency}
              maxLength={600}
              placeholder={DEFAULT_CONTINGENCY}
              onChange={(event) => setContingency(event.target.value)}
            />
          </div>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" disabled={pending} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-warn" disabled={pending || !valid} onClick={() => void submit()}>
            {pending ? '⏳ Enviando…' : 'Registrar divergência'}
          </button>
        </div>
        {!valid && (
          <p className="muted tiny">Os campos 1, 2 e 3 são obrigatórios para que a objeção seja monitorável.</p>
        )}
      </div>
    </div>
  );
}
