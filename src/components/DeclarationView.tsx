import { useState } from 'react';
import { api, FRAMES } from '../api';
import { buildFullRecord, type RecordIdentity } from '../rules';
import type { CouncilSession, Declaration, Player } from '../types';
import DivergenceCard from './DivergenceCard';
import MarkdownBlock from './MarkdownBlock';

interface Props {
  session: CouncilSession;
  me?: Player | null;
  aiProvidersCount?: number;
}

export default function DeclarationView({ session, me = null, aiProvidersCount }: Props) {
  const [declaration, setDeclaration] = useState<Declaration | null>(session.declaration);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [recordIdentity, setRecordIdentity] = useState<RecordIdentity>('pseudonym');

  const current = declaration ?? session.declaration;
  const people = session.people ?? [];
  const revealedStories = session.stories.filter((story) => story.revealed);
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

  async function synthesize() {
    setBusy(true);
    setError(null);
    try {
      const result = await api.synthesize(session.code);
      setDeclaration(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao sintetizar a ata.');
    } finally {
      setBusy(false);
    }
  }

  async function copyMarkdown() {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(current.markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('O navegador bloqueou a cópia. Selecione o texto manualmente.');
    }
  }

  function downloadFull() {
    const isHost = Boolean(me && session.hostId === me.id);
    const identity: RecordIdentity = isHost && recordIdentity === 'names' ? 'names' : 'pseudonym';
    const blob = new Blob([buildFullRecord(session, { identity })], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ata-completa-bussola-${session.code}.md`;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  function download() {
    if (!current) return;
    const blob = new Blob([current.markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `declaracao-bussola-${session.code}.md`;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    // revogar cedo demais cancela o download em alguns navegadores
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return (
    <div className="declaration">
      <section className="panel decl-head no-print">
        <div>
          <p className="eyebrow">Declaração Oficial de Sabedoria</p>
          <h1>{session.theme || 'Conselho sem tema'}</h1>
          <p className="muted">
            Sala {session.code} · {session.players.length} participantes · {session.activeDivergences.length}{' '}
            divergência(s) mantida(s)
            {current
              ? ` · ata ${
                  current.source !== 'local' ? `sintetizada por ${current.source}` : 'gerada localmente'
                }`
              : ''}
          </p>
        </div>
        <div className="row-actions">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={synthesize}>
            {busy ? 'Sintetizando…' : current ? 'Regenerar ata' : 'Sintetizar ata com IA'}
          </button>
          <button type="button" className="btn" disabled={!current} onClick={copyMarkdown}>
            {copied ? 'Copiado!' : 'Copiar Markdown'}
          </button>
          <button type="button" className="btn" disabled={!current} onClick={download}>
            Baixar .md
          </button>
          <button type="button" className="btn" onClick={downloadFull}>
            Baixar ata completa (.md)
          </button>
          {me && session.hostId === me.id && (
            <label className="supply">
              <input type="checkbox" checked={recordIdentity === 'names'} onChange={(e) => setRecordIdentity(e.target.checked ? 'names' : 'pseudonym')} />
              incluir nomes reais na ata completa
            </label>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => window.print()}>
            Imprimir
          </button>
        </div>
      </section>

      {error && <p className="banner banner-error">{error}</p>}

      {aiProvidersCount === 0 && (
        <p className="banner banner-warn no-print">
          Modo local: sem modelo de IA, a ata segue a estrutura da mesa, sem prosa.
        </p>
      )}

      {current?.warning && <p className="banner banner-warn no-print">⚠️ {current.warning}</p>}

      {current && session.declarationStale && (
        <p className="banner banner-warn no-print">
          ⚠️ A mesa mudou depois desta ata. Gere de novo para a declaração refletir o conselho de agora.
        </p>
      )}

      <section className="panel decl-summary no-print">
        <header className="panel-head">
          <h2>O que a mesa produziu</h2>
        </header>
        <ul className="summary-counts">
          <li><strong>{session.materialActors.length}</strong> {plural(session.materialActors.length, 'força', 'forças')}</li>
          <li><strong>{people.length}</strong> {plural(people.length, 'pessoa', 'pessoas')}</li>
          <li><strong>{session.cards.length}</strong> {plural(session.cards.length, 'carta', 'cartas')}</li>
          <li><strong>{revealedStories.length}/{session.stories.length}</strong> {plural(session.stories.length, 'história', 'histórias')}</li>
          <li><strong>{session.seals.length}</strong> {plural(session.seals.length, 'selo', 'selos')}</li>
          <li><strong>{session.rums.length}</strong> {plural(session.rums.length, 'rumo', 'rumos')}</li>
          <li><strong>{session.bets.length}</strong> {plural(session.bets.length, 'aposta', 'apostas')}</li>
          <li><strong>{session.activeDivergences.length}</strong> {plural(session.activeDivergences.length, 'divergência', 'divergências')}</li>
        </ul>
        <details className="summary-details">
          <summary>Ver o detalhe completo</summary>
          <div className="summary-sections">
            <div>
              <h4>⚙️ Forças materiais</h4>
              {session.materialActors.length === 0 ? (
                <p className="muted tiny">Nenhuma registrada.</p>
              ) : (
                <ul>{session.materialActors.map((a) => <li key={a.id}>{a.label}</li>)}</ul>
              )}
              <h4>👤 Pessoas e papéis</h4>
              {people.length === 0 ? (
                <p className="muted tiny">Nenhum registrado.</p>
              ) : (
                <ul>{people.map((p) => <li key={p.id}>{p.label}</li>)}</ul>
              )}
            </div>
            <div>
              <h4>🧩 Quadros do Conselho</h4>
              {FRAMES.map((frame) => {
                const cards = session.cards.filter((card) => card.frame === frame.key);
                return (
                  <div key={frame.key}>
                    <p className="muted tiny">{frame.icon} {frame.title}</p>
                    <ul>
                      {cards.map((card) => (
                        <li key={card.id}>{card.text} <span className="muted tiny">({card.authorName})</span></li>
                      ))}
                      {cards.length === 0 && <li className="muted tiny">Nada registrado.</li>}
                    </ul>
                  </div>
                );
              })}
            </div>
            <div>
              <h4>🗣️ Histórias reveladas e selos</h4>
              {revealedStories.length === 0 ? (
                <p className="muted tiny">Nenhuma história revelada.</p>
              ) : (
                revealedStories.map((story) => (
                  <div key={story.id}>
                    <p className="muted tiny">{story.authorName}</p>
                    <p>{story.mirrored || story.blindDraft}</p>
                    <ul>
                      {session.seals.filter((seal) => seal.storyId === story.id).map((seal) => (
                        <li key={seal.id}>{seal.content} <span className="muted tiny">({seal.witnessName})</span></li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </div>
            <div>
              <h4>🧭 Rumos</h4>
              {session.rums.length === 0 ? (
                <p className="muted tiny">Nenhum rumo.</p>
              ) : (
                <ul>{session.rums.map((rum) => <li key={rum.id}>{rum.text}{rum.workedBefore ? ' · já funcionou antes' : ''}</li>)}</ul>
              )}
              <h4>🤝 Apostas e rota</h4>
              <ul>
                {session.bets.map((bet) => <li key={bet.id}>{bet.text} <span className="muted tiny">({bet.authorName})</span></li>)}
              </ul>
              <p className="muted tiny">Rota: {session.route.action || 'ação não definida'} · {session.route.context || 'contexto não definido'} · {session.route.trigger || 'gatilho não definido'}</p>
            </div>
            <div>
              <h4>🚨 Divergências mantidas</h4>
              {session.activeDivergences.length === 0 ? (
                <p className="muted tiny">Nenhuma.</p>
              ) : (
                session.activeDivergences.map((d) => (
                  <div key={d.id}>
                    <p><strong>{d.objection}</strong></p>
                    <p className="muted tiny">
                      {d.tensionKind === 'person' ? '👤' : '⚙️'} {d.tensionLabel} · 👤 {d.guardianName || 'sem guardião'}
                    </p>
                    <p className="muted tiny">Sinal: {d.canary}</p>
                    <p className="muted tiny">Contingência: {d.contingency}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </details>
      </section>

      {!current && (
        <div className="pact-columns">
          <section className="panel part-a">
            <h2>Parte A · Apostas Coletivas</h2>
            <ul className="bet-list">
              {session.bets.map((bet) => (
                <li key={bet.id} className="bet-item">
                  <div>
                    <p>{bet.text}</p>
                    <span className="muted tiny">{bet.authorName}</span>
                  </div>
                </li>
              ))}
              {session.bets.length === 0 && <li className="muted tiny">Nenhuma aposta registrada.</li>}
            </ul>
            <h3>Rota Experimental</h3>
            <p className="muted tiny">
              {session.route.action || 'ação não definida'} · {session.route.context || 'contexto não definido'} ·{' '}
              {session.route.trigger || 'gatilho não definido'}
            </p>
          </section>
          <section className="panel part-b">
            <h2>Parte B · Divergências Mantidas</h2>
            {session.activeDivergences.length === 0 ? (
              <p className="muted tiny">Nenhuma divergência mantida registrada.</p>
            ) : (
              <ul className="divergence-list">
                {session.activeDivergences.map((d) => (
                  <DivergenceCard key={d.id} divergence={d}>
                    <dl>
                      <div>
                        <dt>Contingência</dt>
                        <dd>{d.contingency || 'pausa imediata para reavaliação'}</dd>
                      </div>
                    </dl>
                  </DivergenceCard>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {current && current.source !== 'local' && (
        <p className="muted tiny ai-explain no-print">
          Esta ata foi escrita por {current.source}. O custo é por uso do provedor.
        </p>
      )}

      {current && (
        <section className="panel decl-doc">
          <MarkdownBlock markdown={current.markdown} />
        </section>
      )}
    </div>
  );
}
