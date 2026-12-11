import { useState } from 'react';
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
  const [objection, setObjection] = useState('');
  const [actorId, setActorId] = useState<string>('');
  const [manualActor, setManualActor] = useState('');
  const [canary, setCanary] = useState('');
  const [guardianId, setGuardianId] = useState<string>(me.id);
  const [contingency, setContingency] = useState('');

  const actor = session.materialActors.find((a) => a.id === actorId);
  const tensionLabel = actor ? actor.label : manualActor.trim();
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
          <select value={actorId} onChange={(event) => setActorId(event.target.value)}>
            <option value="">Outra força / papel humano (descrever abaixo)</option>
            {session.materialActors.map((item) => (
              <option key={item.id} value={item.id}>
                ⚙️ {item.label}
              </option>
            ))}
          </select>
          {!actor && (
            <input
              value={manualActor}
              maxLength={120}
              placeholder="Ex.: o orçamento · a regra da assembleia · a falta de mãos"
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
