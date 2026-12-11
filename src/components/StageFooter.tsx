import type { ReactNode } from 'react';
import type { SessionAction, Stage } from '../types';

interface Props {
  note: ReactNode;
  nextStage: Stage;
  nextLabel: string;
  meId: string;
  isHost: boolean;
  advancePending?: boolean;
  proposePending?: boolean;
  onAct: (action: SessionAction) => Promise<boolean>;
  advanceInProgress?: boolean;
  /** Texto da contagem em curso (o rodapé mostra uma contagem só). */
  advanceText?: ReactNode;
  /** O que trava o passo agora, ou null. Com motivo, o botão fica desligado. */
  blockReason?: string | null;
}

/** Rodapé de etapa: quem conduz avança já. As outras pessoas propõem e a mesa vê 10s. */
export default function StageFooter({
  note,
  nextStage,
  nextLabel,
  meId,
  isHost,
  advancePending = false,
  proposePending = false,
  onAct,
  advanceInProgress = false,
  advanceText = 'A mesa está a avançar… qualquer pessoa pode clicar em “Esperar mais” no topo.',
  blockReason = null,
}: Props) {
  const blocked = Boolean(blockReason);
  return (
    <div className="stage-footer">
      <div className="stage-footer-text">
        <p className="muted">{note}</p>
        {blocked && blockReason && (
          <p className="stage-footer-block" role="status">
            ⏸ {blockReason}
          </p>
        )}
      </div>
      {blocked ? (
        <button type="button" className="btn btn-ghost" disabled>
          {`Aguardando… ${nextLabel} →`}
        </button>
      ) : advanceInProgress ? (
        <span className="pill pill-bell" role="status">
          ⏳ {advanceText}
        </span>
      ) : isHost ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={advancePending}
          onClick={() => void onAct({ type: 'setStage', stage: nextStage, playerId: meId })}
        >
          {advancePending ? '⏳ Enviando…' : `${nextLabel} →`}
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-primary"
          disabled={proposePending}
          onClick={() => void onAct({ type: 'proposeStageAdvance', playerId: meId })}
        >
          {proposePending ? '⏳ Enviando…' : `Propor: ${nextLabel} →`}
        </button>
      )}
    </div>
  );
}
