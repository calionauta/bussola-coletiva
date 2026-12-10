interface Props {
  readyCount: number;
  councilorCount: number;
  pending?: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

/** Confirmação antes de selar as portas: quem selar cedo fecha a sala para quem ainda não está pronto. */
export default function ConfirmSealModal({ readyCount, councilorCount, pending = false, onCancel, onConfirm }: Props) {
  const allReady = councilorCount > 0 && readyCount >= councilorCount;
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Confirmar selar as portas">
      <div className="modal confirm-modal">
        <header className="modal-head">
          <h2>Selar as portas agora?</h2>
          <button type="button" className="btn-link" disabled={pending} onClick={onCancel}>
            fechar
          </button>
        </header>
        <p className="muted">
          {allReady
            ? 'Todas as pessoas conselheiras marcaram “estou pronto”. Selar fecha as portas e abre o trabalho da mesa.'
            : `${readyCount} de ${councilorCount} conselheiros prontos. Selar agora fecha as portas para quem ainda não marcou. Quem chega depois entra como ouvinte.`}
        </p>
        <p className="muted tiny">Depois de selar, o tema não muda mais. Só quem conduz volta uma etapa, para corrigir um erro.</p>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" disabled={pending} onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" disabled={pending} onClick={() => void onConfirm()}>
            {pending ? '⏳ Enviando…' : 'Selar as portas'}
          </button>
        </div>
      </div>
    </div>
  );
}
