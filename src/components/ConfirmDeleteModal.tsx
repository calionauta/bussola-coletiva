interface Props {
  title: string;
  message: string;
  confirmLabel?: string;
  /** Quando true, trava os dois botões enquanto o envio está pendente. */
  pending?: boolean;
  onCancel: () => void;
  /** Pode devolver uma promessa: o modal fecha só com sucesso. */
  onConfirm: () => void | Promise<void>;
}

/** Confirmação padrão antes de apagar qualquer item. Apagar só acontece no confirmar. */
export default function ConfirmDeleteModal({ title, message, confirmLabel = 'Apagar', pending = false, onCancel, onConfirm }: Props) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal confirm-modal">
        <header className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="btn-link" disabled={pending} onClick={onCancel}>
            fechar
          </button>
        </header>
        <p className="muted">{message}</p>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" disabled={pending} onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="btn btn-warn" disabled={pending} onClick={() => void onConfirm()}>
            {pending ? '⏳ Enviando…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
