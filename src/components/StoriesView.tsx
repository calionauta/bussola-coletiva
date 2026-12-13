import { useState } from 'react';
import { api, SEAL_TYPES } from '../api';
import { useDraft } from '../hooks';
import { clearDraft, readDraft, writeDraft } from '../drafts';
import { LIMITS } from '../shared';
import type { CouncilSession, Player, SessionAction } from '../types';
import StageFooter from './StageFooter';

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
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState('');
  const [mirrorPreview, setMirrorPreview] = useState<string | null>(null);
  const [mirrorSource, setMirrorSource] = useState<string | null>(null);
  const [mirrorNote, setMirrorNote] = useState<string | null>(null);
  const [mirrorError, setMirrorError] = useState<string | null>(null);
  const [sealType, setSealType] = useState<Record<string, string>>({});
  const [sealText, setSealText] = useState<Record<string, string>>(() =>
    Object.fromEntries(session.stories.map((s) => [s.id, readDraft(session.code, `seal:${s.id}`)])),
  );

  const myStory = session.stories.find((story) => story.authorId === me.id);
  // Selos que OUTRAS pessoas depositaram no meu relato (não os que eu dei).
  const mySeals = myStory ? session.seals.filter((seal) => seal.storyId === myStory.id) : [];
  const others = session.stories.filter((story) => story.authorId !== me.id);
  const revealedCount = session.stories.filter((story) => story.revealed).length;
  const councilors = session.players.filter((p) => p.role === 'councilor');
  const storyByAuthor = new Map(session.stories.map((s) => [s.authorId, s]));
  const passedCount = councilors.filter((p) => p.storyPassed && !storyByAuthor.has(p.id)).length;
  const answeredCount = councilors.filter((p) => storyByAuthor.has(p.id) || p.storyPassed).length;
  const allAnswered = councilors.length > 0 && answeredCount >= councilors.length;

  function startEdit() {
    if (!myStory) return;
    setEditText(myStory.blindDraft);
    setEditing(true);
  }

  async function saveEdit() {
    if (!myStory || !editText.trim() || pending) return;
    const ok = await onAct({ type: 'updateStory', storyId: myStory.id, playerId: me.id, text: editText });
    if (ok) {
      setEditing(false);
      setMirrorPreview(null);
    }
  }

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
      setMirrorSource(result.source);
      // Só a queda do provedor precisa de explicação; o resto já aparece na tela.
      setMirrorNote(result.fallbackFrom ? result.note : null);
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
            Cada conselheiro escreve em sigilo, sobre o tema da sala. Só depois de revelar o autor é que as outras pessoas podem depositar selos — ninguém revela por outra pessoa, e ninguém é obrigado a escrever: “prefiro passar” também é resposta.
          </p>
        </div>
        <span className="pill">
          {revealedCount}/{session.stories.length} revelados · {answeredCount}/{councilors.length} responderam
        </span>
      </section>

      {aiProvidersCount === 0 && (
        <p className="banner banner-warn">
          Modo local: sem modelo de IA, seu texto não muda e o Espelho só mostra uma lista para você revisar.
        </p>
      )}

      {!myStory && (
        <section className="panel">
          <h2>Sua cabine hermética</h2>
          <p className="muted">
            Conte uma história concreta, em primeira pessoa, ligada ao tema{session.theme ? <> “{session.theme}”</> : null}. Ninguém vê este rascunho até você revelar. Cada pessoa tem uma cabine só — o relato é único na sessão e você pode editar à mão antes de revelar.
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
          <div className="row-actions">
            <button type="button" className="btn btn-primary" disabled={pending || !draft.trim()} onClick={() => void submitStory()}>
              {pending && pendingType === 'addStory' ? '⏳ Enviando…' : 'Depositar na cabine hermética'}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={pending}
              onClick={() => void onAct({ type: 'setStoryPass', playerId: me.id, passed: !me.storyPassed })}
            >
              {me.storyPassed ? 'Voltar atrás: quero escrever' : 'Prefiro passar'}
            </button>
          </div>
          {me.storyPassed && (
            <p className="muted tiny">Você marcou “prefiro passar”. Ninguém é obrigado a escrever — e você pode mudar de ideia e escrever um relato.</p>
          )}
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
          {editing && !myStory.revealed ? (
            <>
              <label className="field">
                <span>Editar meu relato à mão</span>
                <textarea rows={8} maxLength={LIMITS.storyText} value={editText} onChange={(event) => setEditText(event.target.value)} />
              </label>
              <div className="row-actions">
                <button type="button" className="btn btn-primary" disabled={pending || !editText.trim()} onClick={() => void saveEdit()}>
                  {pending && pendingType === 'updateStory' ? '⏳ Enviando…' : 'Salvar edição'}
                </button>
                <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => setEditing(false)}>
                  Cancelar
                </button>
              </div>
            </>
          ) : (
            <p className="story-text">{myStory.mirrored && myStory.revealed ? myStory.mirrored : myStory.blindDraft}</p>
          )}

          {myStory.revealed && (
            <div className="received-seals">
              <h3>Selos que você recebeu ({mySeals.length})</h3>
              {mySeals.length === 0 ? (
                <p className="muted tiny">Nenhum selo ainda. Depois de revelar, a mesa pode depositar.</p>
              ) : (
                <ul className="seal-list">
                  {mySeals.map((seal) => {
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
            </div>
          )}

          {!myStory.revealed && (
            <>
              <div className="row-actions">
                <button type="button" className="btn" disabled={pending || mirrorBusy || editing} onClick={polish}>
                  {mirrorBusy
                    ? 'Revisando…'
                    : session.aiInUse && session.aiInUse !== 'local'
                      ? '🪞 Lapidar com Espelho Empático'
                      : '🪞 Revisar com o Espelho'}
                </button>
                {!editing && (
                  <button type="button" className="btn" disabled={pending} onClick={startEdit}>
                    ✏️ Editar à mão
                  </button>
                )}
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
                  <p className="eyebrow">{mirrorSource === 'local' ? 'Texto sem mudanças' : 'Versão lapidada'}</p>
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
                    <p className="muted">Rascunho em cabine hermética. Só o autor revela — e só depois da revelação é que você pode depositar um selo.</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="panel">
        <header className="panel-head">
          <h2>Quem já respondeu</h2>
          <span className="count-badge">{answeredCount}/{councilors.length}</span>
        </header>
        <p className="muted tiny">
          Escreveu: {councilors.filter((p) => storyByAuthor.has(p.id)).map((p) => `${p.avatar} ${p.name}`).join(', ') || 'ninguém ainda'}
          {passedCount > 0 ? <> · Passou: {councilors.filter((p) => p.storyPassed && !storyByAuthor.has(p.id)).map((p) => `${p.avatar} ${p.name}`).join(', ')}</> : null}
          {revealedCount > 0 ? <> · Já revelou: {session.stories.filter((s) => s.revealed).map((s) => s.authorName).join(', ')}</> : null}
        </p>
        {!allAnswered && (
          <p className="muted tiny">A etapa fecha quando todas as pessoas escreveram ou marcaram “prefiro passar”. Quem escreveu pode guardar o relato em sigilo até o fim — ninguém é obrigado a revelar.</p>
        )}
        {allAnswered && revealedCount === 0 && (
          <p className="muted tiny">Tudo respondido, mas nada revelado: a mesa segue sem histórias reveladas. É uma escolha válida.</p>
        )}
      </section>

      <StageFooter
        note={`${revealedCount} relato(s) revelado(s) seguirão para os rumos. ${allAnswered ? 'Todas as pessoas já responderam.' : 'Quem ainda não respondeu pode escrever ou passar.'}`}
        nextStage="rums"
        nextLabel="Seguir para os Rumos"
        meId={me.id}
        isHost={me.id === session.hostId}
        advancePending={pending && pendingType === 'setStage'}
        proposePending={pending && pendingType === 'proposeStageAdvance'}
        advanceInProgress={Boolean(session.stageAdvanceEndsAt)}
        onAct={onAct}
      />
    </div>
  );
}
