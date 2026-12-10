interface Props {
  title: string;
  message: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Confirmação padrão antes de apagar qualquer item. Apagar só acontece no confirmar. */
export default function ConfirmDeleteModal({ title, message, confirmLabel = 'Apagar', onCancel, onConfirm }: Props) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal confirm-modal">
        <header className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="btn-link" onClick={onCancel}>
            fechar
          </button>
        </header>
        <p className="muted">{message}</p>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="btn btn-warn" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
