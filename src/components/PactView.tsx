import { useEffect, useState } from 'react';
import { useDraft } from '../hooks';
import type { CouncilSession, Player, SessionAction } from '../types';
import DivergenceCard from './DivergenceCard';
import DivergenceModal from './DivergenceModal';
import StageFooter from './StageFooter';

interface Props {
  session: CouncilSession;
  me: Player;
  onAct: (action: SessionAction) => Promise<boolean>;
  pending: boolean;
  pendingType: string | null;
}

export default function PactView({ session, me, onAct, pending, pendingType }: Props) {
  const betDraft = useDraft(session.code, 'bet');
  const bet = betDraft.value;
  const setBet = betDraft.setValue;
  const [modalOpen, setModalOpen] = useState(false);
  const routeAction = useDraft(session.code, 'route:action');
  const routeContext = useDraft(session.code, 'route:context');
  const routeTrigger = useDraft(session.code, 'route:trigger');
  const [supplies, setSupplies] = useState({
    subsistence: session.route.subsistence,
    fuel: session.route.fuel,
    equipment: session.route.equipment,
  });
  useEffect(() => {
    setSupplies({
      subsistence: session.route.subsistence,
      fuel: session.route.fuel,
      equipment: session.route.equipment,
    });
  }, [session.route.subsistence, session.route.fuel, session.route.equipment]);
  const route = {
    action: routeAction.value,
    context: routeContext.value,
    trigger: routeTrigger.value,
    ...supplies,
  };
  function setRouteField(key: 'action' | 'context' | 'trigger', value: string) {
    if (key === 'action') routeAction.setValue(value);
    else if (key === 'context') routeContext.setValue(value);
    else routeTrigger.setValue(value);
  }
  async function addBet() {
    if (!bet.trim() || pending) return;
    // O texto só sai do campo depois que o servidor confirma.
    const ok = await onAct({
      type: 'addBet',
      bet: {
        id: crypto.randomUUID(),
        text: bet.trim(),
        authorName: me.name,
      },
    });
    if (ok) betDraft.clear();
  }

  return (
    <div className="pact">
      <section className="panel pact-head">
        <div>
          <p className="eyebrow">Pactuação sem consenso cosmético</p>
          <h1>{session.theme || 'Pacto do Conselho'}</h1>
        </div>
        <button type="button" className="btn btn-warn btn-solene" disabled={pending} onClick={() => setModalOpen(true)}>
          ⚡ Registrar divergência — só o que surgiu no fim; as de cedo já estão na lista
        </button>
      </section>

      <div className="pact-columns">
        <section className="panel pact-part part-a">
          <header className="panel-head">
            <h2>Parte A · Apostas Coletivas (Acordos Ativos)</h2>
            <span className="count-badge">{session.bets.length}</span>
          </header>
          <p className="muted">O que o grupo decide experimentar e sustentar em conjunto.</p>

          <ul className="bet-list">
            {session.bets.map((item, index) => (
              <li key={item.id} className="bet-item">
                <span className="bet-index">{index + 1}</span>
                <div>
                  <p>{item.text}</p>
                  <span className="muted tiny">proposto por {item.authorName}</span>
                </div>
              </li>
            ))}
            {session.bets.length === 0 && <li className="muted tiny">Nenhuma aposta ainda.</li>}
          </ul>

          <div className="inline-form">
              <input
                value={bet}
                maxLength={600}
                placeholder="O que vamos experimentar juntos?"
                onChange={(event) => setBet(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void addBet();
                  }
                }}
              />
              <button type="button" className="btn btn-small" disabled={pending || !bet.trim()} onClick={() => void addBet()}>
                {pending && pendingType === 'addBet' ? '…' : '+'}
              </button>
            </div>

          <div className="subpanel">
            <h3>Rota Experimental</h3>
            <label className="field">
              <span>Ação específica</span>
              <input
                value={route.action}
                placeholder="Ex.: Testar por 2 semanas e revisar juntos"
                onChange={(event) => setRouteField('action', event.target.value)}
              />
            </label>
            <label className="field">
              <span>Contexto</span>
              <input
                value={route.context}
                placeholder="Ex.: No nosso encontro de sábado, cuidando do tempo de cada pessoa"
                onChange={(event) => setRouteField('context', event.target.value)}
              />
            </label>
            <label className="field">
              <span>Gatilho habitual</span>
              <input
                value={route.trigger}
                placeholder="Ex.: Toda segunda, na revisão semanal"
                onChange={(event) => setRouteField('trigger', event.target.value)}
              />
            </label>
            <h3>Linha de Suprimentos</h3>
            <div className="supply-row">
              {(
                [
                  ['subsistence', 'Subsistência (tempo/descanso)'],
                  ['fuel', 'Combustível (motivação/propósito)'],
                  ['equipment', 'Equipamento (habilidades/ferramentas)'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className={`supply ${supplies[key] ? 'on' : ''}`}>
                  <input
                    type="checkbox"
                    checked={supplies[key]}
                    onChange={(event) => setSupplies({ ...supplies, [key]: event.target.checked })}
                  />
                  {label}
                </label>
              ))}
            </div>
            <button type="button" className="btn btn-small" disabled={pending} onClick={() => void onAct({ type: 'setRoute', route })}>
              {pending && pendingType === 'setRoute' ? '⏳ Enviando…' : 'Salvar rota'}
            </button>
          </div>
        </section>

        <section className="panel pact-part part-b">
          <header className="panel-head">
            <h2>Parte B · Divergências Mantidas</h2>
            <span className="count-badge count-warn">{session.activeDivergences.length}</span>
          </header>
          <p className="muted">
            Discordâncias legítimas não resolvidas viram postos de observação, com guardião e mandato de pausa.
          </p>

          {session.activeDivergences.length === 0 ? (
            <p className="muted tiny">Nenhuma divergência mantida. Registre objeções reais antes de fechar o pacto.</p>
          ) : (
            <ul className="divergence-list">
              {session.activeDivergences.map((d) => (
                <DivergenceCard key={d.id} divergence={d} icon="🚨" showGuardian={false}>
                  <div className="two-col">
                    <div className="field">
                      <span>Guardião do Alerta</span>
                      <p className="guardian-now">
                        {(() => {
                          const current =
                            d.guardianName || session.players.find((p) => p.id === d.guardianId)?.name || '';
                          return current ? `👤 ${current}` : 'ainda sem guardião';
                        })()}
                      </p>
                      <select
                        aria-label="Trocar quem acompanha este alerta"
                        value={d.guardianId ?? ''}
                        disabled={pending}
                        onChange={(event) => {
                          const player = session.players.find((p) => p.id === event.target.value);
                          void onAct({
                            type: 'setDivergenceGuardian',
                            divergenceId: d.id,
                            guardianId: player ? player.id : null,
                            guardianName: player ? player.name : '',
                          });
                        }}
                      >
                        <option value="">definir guardião</option>
                        {session.players.map((player) => (
                          <option key={player.id} value={player.id}>
                            {player.avatar} {player.name}
                          </option>
                        ))}
                        {d.guardianId && !session.players.some((p) => p.id === d.guardianId) && (
                          <option value={d.guardianId}>{d.guardianName || d.guardianId}</option>
                        )}
                      </select>
                    </div>
                    <label className="field">
                      <span>Ação de Contingência / Mandato de Pausa</span>
                      <input
                        defaultValue={d.contingency}
                        disabled={pending}
                        placeholder="Ex.: a decisão pausa até o conselho reavaliar"
                        onBlur={(event) => {
                          if (event.target.value !== d.contingency) {
                            void onAct({
                              type: 'setDivergenceContingency',
                              divergenceId: d.id,
                              contingency: event.target.value,
                            });
                          }
                        }}
                      />
                    </label>
                  </div>
                </DivergenceCard>
              ))}
            </ul>
          )}
        </section>
      </div>

      <StageFooter
        note="A declaração final terá as duas metades: acordos ativos e divergências mantidas."
        nextStage="declaration"
        nextLabel="Fechar o Conselho e gerar declaração"
        meId={me.id}
        isHost={me.id === session.hostId}
        advancePending={pending && pendingType === 'setStage'}
        proposePending={pending && pendingType === 'proposeStageAdvance'}
        advanceInProgress={Boolean(session.stageAdvanceEndsAt)}
        onAct={onAct}
      />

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
