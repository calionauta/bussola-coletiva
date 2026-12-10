import { useEffect, useRef, useState } from 'react';
import { api, AVATARS } from '../api';
import type { CouncilSession } from '../types';

interface Props {
  code: string;
  onApproved: (playerId: string, key: string, session: CouncilSession) => void;
  onExit: () => void;
}

type Outcome = { kind: 'denied' | 'expired'; note: string } | null;

/**
 * Quem só tem o código pede entrada. A sala não abre sozinha:
 * quem conduz vê o pedido e aceita. Recusa e expiração são estados distintos,
 * e nos dois a pessoa pode pedir de novo.
 */
export default function RequestAccess({ code, onApproved, onExit }: Props) {
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [error, setError] = useState<string | null>(null);
  const closed = useRef(false);

  useEffect(() => {
    if (!requestId) return;
    closed.current = false;
    const timer = window.setInterval(async () => {
      try {
        const data = await api.requestStatus(code, requestId);
        if (closed.current) return;
        if (data.status === 'approved') {
          window.clearInterval(timer);
          onApproved(data.playerId, data.key, data.session);
          return;
        }
        if (data.status === 'denied') {
          // Recusa é resposta definitiva: volta para o formulário, sem travar a tela.
          window.clearInterval(timer);
          setRequestId(null);
          setOutcome({ kind: 'denied', note: data.note });
        }
      } catch (err) {
        if (closed.current) return;
        const message = err instanceof Error ? err.message : '';
        // Só o aviso de expiração do servidor encerra o pedido.
        // Falha de rede ou outro erro mantém a espera e tenta de novo.
        if (message.startsWith('Seu pedido expirou')) {
          window.clearInterval(timer);
          setRequestId(null);
          setOutcome({ kind: 'expired', note: message });
        }
      }
    }, 2000);
    return () => {
      closed.current = true;
      window.clearInterval(timer);
    };
  }, [code, requestId, onApproved]);

  async function ask() {
    setBusy(true);
    setError(null);
    setOutcome(null);
    try {
      const data = await api.requestJoin(code, { name: name.trim(), avatar });
      setRequestId(data.requestId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível pedir entrada.');
    } finally {
      setBusy(false);
    }
  }

  if (requestId) {
    return (
      <div className="home">
        <section className="panel checkin">
          <p className="eyebrow">Sala {code} · entrada protegida</p>
          <h1>Pedido enviado</h1>
          <p className="muted">
            {avatar} <strong>{name}</strong> está na fila. Quem conduz a sala vê o pedido e aceita.
          </p>
          <p className="muted tiny">Esta tela se atualiza sozinha. O pedido expira em 10 minutos.</p>
          <div className="row-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setRequestId(null);
                setOutcome(null);
              }}
            >
              Cancelar pedido
            </button>
            <button type="button" className="btn" onClick={onExit}>
              Sair
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="home">
      <section className="panel checkin">
        <p className="eyebrow">Sala {code} · entrada protegida</p>
        <h1>{outcome ? 'Pedir de novo' : 'Pedir para entrar'}</h1>
        {outcome?.kind === 'denied' && (
          <p className="banner banner-warn">
            🚫 {outcome.note} Você pode pedir de novo, com o mesmo nome ou outro.
          </p>
        )}
        {outcome?.kind === 'expired' && (
          <p className="banner banner-warn">
            ⏳ {outcome.note} Se ainda quiser entrar, peça de novo.
          </p>
        )}
        <p className="muted">
          Você só tem o código. Peça entrada e quem conduz aprova. Se tiver o link do convite, cole-o na tela inicial e entre direto.
        </p>
        <label className="field">
          <span>Seu nome ou apelido</span>
          <input
            value={name}
            maxLength={40}
            placeholder="Como a mesa deve te chamar?"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="field">
          <span>Seu avatar</span>
          <div className="avatar-row">
            {AVATARS.map((option) => (
              <button
                key={option}
                type="button"
                className={`avatar ${avatar === option ? 'active' : ''}`}
                onClick={() => setAvatar(option)}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
        {error && <p className="banner banner-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onExit}>
            Sair
          </button>
          <button type="button" className="btn btn-primary" disabled={busy || !name.trim()} onClick={ask}>
            {outcome ? 'Pedir de novo' : 'Pedir entrada'}
          </button>
        </div>
      </section>
    </div>
  );
}
