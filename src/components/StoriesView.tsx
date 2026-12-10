import { useState } from 'react';
import { api, SEAL_TYPES } from '../api';
import { useDraft } from '../hooks';
import { clearDraft, readDraft, writeDraft } from '../drafts';
import { LIMITS } from '../shared';
import type { CouncilSession, Player, SessionAction } from '../types';

interface Props {
  session: CouncilSession;
  me: Player;
  onAct: (action: SessionAction) => Promise<boolean>;
  pending: boolean;
  pendingType: string | null;
  onRefresh: () => void;
  aiProvidersCount?: number;
}

/** Deep Canvassing na cabine hermética + Ecoautoria com testemunhas externas. */
export default function StoriesView({ session, me, onAct, pending, pendingType, onRefresh, aiProvidersCount }: Props) {
  const storyDraft = useDraft(session.code, 'story');
  const draft = storyDraft.value;
  const setDraft = storyDraft.setValue;
  const [mirrorBusy, setMirrorBusy] = useState(false);
  const [mirrorPreview, setMirrorPreview] = useState<string | null>(null);
  const [mirrorNote, setMirrorNote] = useState<string | null>(null);
  const [mirrorError, setMirrorError] = useState<string | null>(null);
  const [sealType, setSealType] = useState<Record<string, string>>({});
  const [sealText, setSealText] = useState<Record<string, string>>(() =>
    Object.fromEntries(session.stories.map((s) => [s.id, readDraft(session.code, `seal:${s.id}`)])),
  );

  const myStory = session.stories.find((story) => story.authorId === me.id);
  const others = session.stories.filter((story) => story.authorId !== me.id);
  const revealedCount = session.stories.filter((story) => story.revealed).length;

  async function submitStory() {
    if (!draft.trim() || pending) return;
    // O relato só sai da cabine depois que o servidor confirma.
    const ok = await onAct({
      type: 'addStory',
      story: {
        id: crypto.randomUUID(),
        authorId: me.id,
        authorName: me.name,
        blindDraft: draft.trim(),
        mirrored: null,
        revealed: false,
      },
    });
    if (ok) storyDraft.clear();
  }

  async function polish() {
    if (!myStory) return;
    setMirrorBusy(true);
    setMirrorError(null);
    try {
      const result = await api.mirror(session.code, myStory.id);
      setMirrorPreview(result.mirrored);
      setMirrorNote(result.note);
      onRefresh();
    } catch (error) {
      setMirrorError(error instanceof Error ? error.message : 'O espelho falhou.');
    } finally {
      setMirrorBusy(false);
    }
  }

  async function submitSeal(storyId: string) {
    const content = (sealText[storyId] || '').trim();
    if (!content || pending) return;
    // O selo só sai do campo depois que o servidor confirma.
    const ok = await onAct({
      type: 'addSeal',
      seal: {
        id: crypto.randomUUID(),
        storyId,
        witnessId: me.id,
        witnessName: me.name,
        type: (sealType[storyId] || 'word') as 'word' | 'image' | 'touchpoint' | 'transport',
        content,
      },
    });
    if (ok) {
      clearDraft(session.code, `seal:${storyId}`);
      setSealText((current) => ({ ...current, [storyId]: '' }));
    }
  }

  return (
    <div className="stories">
      <section className="panel stories-head">
        <div>
          <p className="eyebrow">Deep Canvassing · Cabine Hermética · Ecoautoria</p>
          <h1>Histórias de Vida &amp; Testemunhas Externas</h1>
          <p className="muted">
            Cada conselheiro escreve em sigilo. O Espelho Empático lapida o relato antes da revelação. Depois, os
            ouvintes não julgam nem aconselham: eles depositam selos de ressonância.
          </p>
        </div>
        <span className="pill">
          {revealedCount}/{session.stories.length} relatos revelados
        </span>
      </section>

      {aiProvidersCount === 0 && (
        <p className="banner banner-warn">
          Você está no modo local: o Espelho organiza o texto sem modelo de IA. Para usar um modelo, ele precisa ser configurado no servidor do site.
        </p>
      )}

      {!myStory && (
        <section className="panel">
          <h2>Sua cabine hermética</h2>
          <p className="muted">
            Conte uma história concreta, em primeira pessoa. Ninguém vê este rascunho até você revelar. Cada pessoa
            tem uma cabine só — o relato é único na sessão.
          </p>
          <label className="field">
            <span>Relato em primeira pessoa</span>
            <textarea
              rows={6}
              maxLength={LIMITS.storyText}
              value={draft}
              placeholder="Ex.: Na última semana eu fiquei até tarde cuidando da horta, porque tinha medo de falhar com o grupo…"
              onChange={(event) => setDraft(event.target.value)}
            />
          </label>
          <button type="button" className="btn btn-primary" disabled={pending || !draft.trim()} onClick={() => void submitStory()}>
            {pending && pendingType === 'addStory' ? '⏳ Enviando…' : 'Depositar na cabine hermética'}
          </button>
        </section>
      )}

      {myStory && (
        <section className="panel my-story">
          <header className="panel-head">
            <h2>Seu relato</h2>
            <span className={`pill ${myStory.revealed ? 'pill-sealed' : ''}`}>
              {myStory.revealed ? 'revelado à mesa' : 'em sigilo'}
            </span>
          </header>
          <p className="story-text">{myStory.mirrored && myStory.revealed ? myStory.mirrored : myStory.blindDraft}</p>

          {!myStory.revealed && (
            <>
              <div className="row-actions">
                <button type="button" className="btn" disabled={pending || mirrorBusy} onClick={polish}>
                  {mirrorBusy
                    ? 'Lapidando…'
                    : session.aiInUse && session.aiInUse !== 'local'
                      ? '🪞 Lapidar com Espelho Empático'
                      : '🪞 Revisar meu relato'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={pending}
                  onClick={() => void onAct({ type: 'revealStory', storyId: myStory.id, playerId: me.id })}
                >
                  {pending && pendingType === 'revealStory' ? '⏳ Enviando…' : 'Revelar à mesa'}
                </button>
              </div>
              {mirrorNote && <p className="muted tiny">{mirrorNote}</p>}
              {mirrorPreview && mirrorPreview === myStory.blindDraft && (
                <ul className="mirror-checks">
                  <li>Está em primeira pessoa?</li>
                  <li>Tirou acusação gratuita e ironia, sem apagar a dor?</li>
                  <li>Não inventou fato, número ou conclusão nova?</li>
                </ul>
              )}
              {mirrorError && <p className="banner banner-error">{mirrorError}</p>}
              {mirrorPreview && (
                <div className="mirror-preview">
                  <p className="eyebrow">Versão lapidada</p>
                  <p>{mirrorPreview}</p>
                  {mirrorPreview !== myStory.blindDraft && (
                    <p className="muted tiny">
                      Ao revelar, a mesa recebe a versão lapidada. O rascunho original fica no servidor até a revelação.
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      )}

      <section className="panel">
        <header className="panel-head">
          <h2>Testemunhas da mesa</h2>
          <span className="count-badge">{others.length}</span>
        </header>
        {others.length === 0 ? (
          <p className="muted tiny">Nenhum relato de outras pessoas ainda.</p>
        ) : (
          <ul className="story-list">
            {others.map((story) => {
              const seals = session.seals.filter((seal) => seal.storyId === story.id);
              return (
                <li key={story.id} className={`story-card ${story.revealed ? '' : 'locked'}`}>
                  <header className="story-card-head">
                    <strong>{story.authorName}</strong>
                    <span className="muted tiny">{story.revealed ? 'relato revelado' : 'cabine hermética'}</span>
                  </header>
                  {story.revealed ? (
                    <>
                      <p className="story-text">{story.blindDraft}</p>
                      {seals.length > 0 && (
                        <ul className="seal-list">
                          {seals.map((seal) => {
                            const meta = SEAL_TYPES.find((item) => item.key === seal.type);
                            return (
                              <li key={seal.id} className="seal">
                                <span className="seal-icon">{meta?.icon}</span>
                                <div>
                                  <span className="seal-type">{meta?.label}</span>
                                  <p>{seal.content}</p>
                                  <span className="muted tiny">testemunha: {seal.witnessName}</span>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                      {me.role === 'councilor' && story.authorId !== me.id && (
                        <div className="seal-form">
                          <div className="seal-type-row">
                            {SEAL_TYPES.map((meta) => (
                              <button
                                key={meta.key}
                                type="button"
                                title={meta.hint}
                                className={`seal-pill ${(sealType[story.id] || 'word') === meta.key ? 'active' : ''}`}
                                onClick={() => setSealType({ ...sealType, [story.id]: meta.key })}
                              >
                                {meta.icon} {meta.label}
                              </button>
                            ))}
                          </div>
                          <div className="inline-form">
                            <input
                              value={sealText[story.id] || ''}
                              maxLength={400}
                              placeholder={
                                SEAL_TYPES.find((item) => item.key === (sealType[story.id] || 'word'))?.hint ||
                                'Seu selo'
                              }
                              onChange={(event) => {
                                writeDraft(session.code, `seal:${story.id}`, event.target.value);
                                setSealText({ ...sealText, [story.id]: event.target.value });
                              }}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                  event.preventDefault();
                                  void submitSeal(story.id);
                                }
                              }}
                            />
                            <button
                              type="button"
                              className="btn btn-small"
                              disabled={pending || !(sealText[story.id] || '').trim()}
                              onClick={() => void submitSeal(story.id)}
                            >
                              {pending && pendingType === 'addSeal' ? '⏳ Enviando…' : 'Depositar selo'}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="muted">Rascunho em cabine hermética. O relato aparece quando o autor revelar.</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="stage-footer">
        <p className="muted">{revealedCount} relato(s) revelado(s) seguirão para os rumos.</p>
        <button
          type="button"
          className="btn btn-primary"
          disabled={pending}
          onClick={() => void onAct({ type: 'setStage', stage: 'rums', playerId: me.id })}
        >
          {pending && pendingType === 'setStage' ? '⏳ Enviando…' : 'Seguir para os Rumos →'}
        </button>
      </div>
    </div>
  );
}
