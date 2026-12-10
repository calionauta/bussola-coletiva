interface Props {
  current: string;
  next: string;
  pending?: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

/** Confirmação antes de trocar o tema: o tema antigo e o novo lado a lado. */
export default function ConfirmThemeModal({ current, next, pending = false, onCancel, onConfirm }: Props) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Confirmar troca de tema">
      <div className="modal confirm-modal">
        <header className="modal-head">
          <h2>Trocar o tema?</h2>
          <button type="button" className="btn-link" disabled={pending} onClick={onCancel}>
            fechar
          </button>
        </header>
        <p className="muted">Tema atual</p>
        <p>{current.trim() || 'Ainda sem tema.'}</p>
        <p className="muted">Novo tema</p>
        <p>{next.trim() || '(vazio)'}</p>
        <p className="muted tiny">
          O tema novo vale para toda a mesa, na hora. Depois de selar as portas, ele não muda mais.
        </p>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" disabled={pending} onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" disabled={pending} onClick={() => void onConfirm()}>
            {pending ? '⏳ Enviando…' : 'Trocar tema'}
          </button>
        </div>
      </div>
    </div>
  );
}
