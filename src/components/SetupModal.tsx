import { useState } from 'react';
import ConfirmThemeModal from './ConfirmThemeModal';

interface Props {
  theme: string;
  disabled: boolean;
  pending?: boolean;
  onClose: () => void;
  /** Devolve true só quando o servidor confirma; os modais só fecham no sucesso. */
  onSave: (theme: string) => Promise<boolean>;
}

/** Configuração do tema do conselho, na sala de espera. */
export default function SetupModal({ theme, disabled, pending = false, onClose, onSave }: Props) {
  const [draft, setDraft] = useState(theme);
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal">
        <header className="modal-head">
          <h2>Configurar o Conselho</h2>
          <button type="button" className="btn-link" disabled={pending} onClick={onClose}>
            fechar
          </button>
        </header>
        <label className="field">
          <span>Tema / dilema compartilhado</span>
          <textarea
            rows={4}
            maxLength={400}
            value={draft}
            disabled={disabled}
            onChange={(event) => setDraft(event.target.value)}
          />
        </label>
        <p className="muted tiny">
          O tema precisa ser uma pergunta viva. Evite frases genéricas de boa vontade. Antes de salvar,
          o sistema mostra o tema antigo e o novo para você confirmar.
        </p>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" disabled={pending} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={pending || disabled || draft.trim() === theme.trim()}
            onClick={() => setConfirming(true)}
          >
            Salvar tema
          </button>
        </div>
      </div>
      {confirming && (
        <ConfirmThemeModal
          current={theme}
          next={draft}
          pending={pending}
          onCancel={() => setConfirming(false)}
          onConfirm={async () => {
            if (await onSave(draft)) onClose();
          }}
        />
      )}
    </div>
  );
}
