# Plano detalhado — 7 itens + exportação Markdown

Pedido do usuário (10/12/2026): “planeje em detalhes todos esses itens, e crie uma
tasklist pra implementar todos”, começando pelo item 1 novo:

> O backup/exportação poderia ser em markdown estruturado por etapas e
> participantes? Valeria ser anônimo ou indicar participantes?

Ordem prática já dada pelo usuário: item 1 (publicar+provar) primeiro, depois
itens 2 e 3 (health + CI) por serem proteções baratas. Os demais seguem abaixo.

## Estado atual (verificado no código em 10/12/2026)

- Hoje **já existe** uma declaração em Markdown: `buildLocalDeclaration`
  (src/rules.ts:363) + síntese por IA (`/api/rooms/:code/synthesize`, ATA_RULES),
  com copiar e baixar `.md` na tela Declaração (DeclarationView.tsx:53).
- Mas hoje ela **só cobre** apostas, rumos, rota, forças materiais,
  divergências e **contagem** de cartas/relatos. Não lista carta por carta,
  relato por relato, selo por selo, nem quem é quem.
- **Não há anonimato**: a ata atual indica autores por nome (ex.: bets,
  `sessionDigest` em rules.ts:330). Isso é uma decisão de produto em aberto.
- Backup automático: `backupToR2` (worker.ts:254) guarda as últimas 8 versões
  do JSON da sala no R2 antes de sobrescrever; `backupRoom` (server.ts:137)
  faz o mesmo no disco local. **Não existe rota de restauração** — restaurar
  hoje é manual (copiar JSON de volta para o D1/disco, sem caminho pronto).
- `/api/health` (worker.ts:437, server.ts:637) devolve
  `{ok, rooms, ai, aiProviders}` — sem versão/commit, sem horário do deploy.
- Não existe CI: sem `.github/workflows/`, sem script `check` no package.json
  (`typecheck`, `test`, `build` existem separados).
- Rascunhos vivem só em `useState` da tela (StoriesView, DynamicBoardsView,
  RumsView, PactView, MaterialActorsSection) e somem no reload — o feedback
  atual só protege em erro, não em recarregar/fechar.
- IA local já tem aviso parcial: o cabeçalho mostra “📝 ata local” quando
  `aiInUse === 'local'` (ExpeditionHeader.tsx:208) e a Declaração explica o
  modo local (DeclarationView.tsx:146), mas nada visível na etapa Histórias,
  onde o Espelho é usado.
- Sala de exemplo não existe. Criar sala exige tema + convidar pessoas.

---

## Item 1 — Exportação em Markdown estruturado por etapas e participantes

### Decisão necessária do usuário (bloqueante, antes de codar)
A) **Quem aparece?** Três opções:
   1. Nomes reais (como hoje na ata) — útil para prestação de contas;
   2. Pseudônimo estável por sala (“Participante 1”, ou avatar+apelido
      escolhido em check-in) — protege identidade, mantém autoria rastreável;
   3. Anônimo total (sem autor, só o texto) — máximo sigilo.
   Recomendação: **2** como padrão, com opção “incluir nomes” só em mão de
   quem conduz, porque histórias são pessoais e a ata pode circular fora
   da sala.
B) **O que entra?** Proposta: tudo que a mesa produziu por etapa — lobby
   (tema, forças materiais), conselho (4 quadros), histórias (relatos
   **revelados** + selos; rascunhos selados **não** entram), rumos, pacto
   (apostas + rota) e divergências — mais o cabeçalho com data e código.
C) **Onde mora?** Na tela Declaração, ao lado do botão atual “Baixar .md”,
   como segundo arquivo: `ata-completa-bussola-<CODIGO>.md` (não substitui
   a declaração A/B resumida, que é o documento oficial curto).
D) **Quem pode baixar?** Quem está na sala (qualquer papel) ou só quem
   conduz? Recomendação: qualquer participante logado na sala; quem conduz
   pode baixar também a versão com nomes, se a opção A2 for escolhida.

### Implementação (quando A–D estiverem decididos)
- [ ] Nova função pura `buildFullRecord(session, opts)` em `src/rules.ts`,
  ao lado de `buildLocalDeclaration`, recebendo `{ identity:
  'names' | 'pseudonym' | 'anonymous' }`. Testável sem servidor.
- [ ] Mapear autor → rótulo: nome real; `Participante N` (ordem de entrada,
  estável na sala); ou omitido. Aplicar em cartas, histórias reveladas,
  selos, rumos, apostas e divergências.
- [ ] Estrutura do arquivo por etapa, nesta ordem:
  1. `# Ata completa — <tema>` + linha `Sala <CODIGO> · <data> · N participantes`
  2. `## 1 · Sala de Espera` — tema, forças materiais, lista de participantes
  3. `## 2 · Conselho` — um item por quadro (Preocupações, Dados, Desafios,
     Soluções), cada carta com autor
  4. `## 3 · Histórias` — só relatos revelados; selos agrupados por relato;
     nota fixa “relatos não revelados não fazem parte deste registro”
  5. `## 4 · Rumos` — lista com autor e “já funcionou antes”
  6. `## 5 · Pacto` — apostas com autor + rota experimental + suprimentos
  7. `## 6 · Divergências mantidas` — a mesma tabela da ata A/B
- [ ] Botão na DeclarationView: “Baixar ata completa (.md)” + seletor de
  identidade (visível só para quem conduz mostrar nomes; resto vê o padrão).
  Baixar no cliente, sem rota nova — o navegador já tem a sessão completa.
- [ ] Testes em `test/rules.test.ts`: estrutura por etapa, anonimato remove
  todos os nomes, pseudônimo é estável, relato não revelado não aparece,
  célula com `|` não quebra a tabela.
- [ ] Verificar ao vivo: baixar numa sala de teste com 2 clientes, conferir
  o arquivo, apagar a sala.

### Arquivos tocados
`src/rules.ts`, `src/components/DeclarationView.tsx`, `test/rules.test.ts`.
Sem mudança em `worker.ts`/`server.ts`.

---

## Item 2 — Publicar 5eefb31 e provar (JÁ FEITO em 10/12/2026)

Registrado por completude; foi a etapa anterior desta conversa.

- [x] Preview e produção servem `index-BOz1stHy.js` (SHA-256
  `78aefcd9…`, igual ao build limpo do commit `5eefb31`).
- [x] Carta, história e selo provados ao vivo nas duas URLs, com dois
  clientes, em pendente/erro/sucesso, sem perda nem divergência.
- [x] Salas de teste apagadas; contagens voltaram a 6 (preview) e 8 (prod).

Nada a implementar aqui. Este item só volta se um deploy futuro quebrar.

---

## Item 3 — Mostrar a versão ativa no `/api/health`

### Objetivo
Qualquer pessoa confere em 1 segundo se o site no ar é o commit esperado,
sem baixar o bundle.

### Desenho
- Novo campo `version` no health: o hash curto do commit, ex.:
  `"5eefb31"` (7 caracteres). Opcional: `deployedAt` (ISO) — só se o
  pipeline de deploy gravar; o hash já basta para o vínculo.
- Como o valor chega ao Worker: o build do deploy injeta uma constante.
  Hoje o worker é montado com `esbuild worker.ts --bundle` — dá para injetar
  com `--define:APP_VERSION='"5eefb31"'`, lido de `git rev-parse --short HEAD`
  no passo de build. Alternativa simples e igual de confiável: gerar
  `src/version.ts` no build com `export const APP_VERSION = '<hash>'` e
  importar nos dois servidores a partir de `src/shared.ts` (fonte única —
  o projeto já segue essa regra). Se o arquivo não existir (dev local),
  `APP_VERSION = 'dev'`.
- Health passa a devolver `{ ok, version, rooms, ai, aiProviders }` nos
  **dois** servidores (worker.ts:437 e server.ts:637), lendo a mesma
  constante de `src/shared.ts`.
- Não expor nada mais: sem IP, sem contagem de jogadores, sem segredo.

### Tarefas
- [ ] `src/shared.ts`: exportar `APP_VERSION` (lê de `src/version.ts`,
  fallback `'dev'`).
- [ ] Script de build do deploy: gerar `src/version.ts` a partir do git
  antes do `esbuild`/`vite build`; criar `.gitignore` para o arquivo
  gerado (ele não vai ao repo — é artefato de build, como `dist/`).
- [ ] `worker.ts` e `server.ts`: incluir `version: APP_VERSION` no health.
- [ ] Teste: health contém `version` não vazia; em dev, vale `'dev'`.
- [ ] Publicar e conferir: `curl /api/health` em preview e produção bate
  com `git rev-parse --short HEAD`.

### Critério de pronto
`curl https://…/api/health` mostra `"version":"<hash do HEAD>"` nos dois
ambientes, e o hash muda quando um novo commit for publicado.

---

## Item 4 — Teste automático a cada push no GitHub (CI)

### Desenho
- Um workflow `.github/workflows/ci.yml` rodando em `push` para `main` e em
  `pull_request`, em checkout limpo, com Node 20 e cache de npm:
  1. `npm ci`
  2. `npm run typecheck` (`tsc --noEmit`)
  3. `npm run test` (`vitest run`)
  4. `npm run build` (`vite build`)
  5. Build do worker: o passo de deploy (`esbuild worker.ts …`) como
     checagem de sintaxe — se o bundle do servidor não montar, falha aqui
     antes de publicar.
- Adicionar script único `"check": "tsc --noEmit && vitest run && vite build"`
  no package.json para o CI usar uma linha só (e nós usarmos local quando
  quisermos).
- Branch protection na `main` (se a conta permitir): exigir o CI verde
  antes de merge. Opcional nesta etapa; o aviso sozinho já vale.
- Sem deploy automático no CI por enquanto: publicar continua manual
  (decisão do usuário), só que agora com prova de que o código passa.

### Tarefas
- [ ] `package.json`: script `check`.
- [ ] `.github/workflows/ci.yml` com os 5 passos acima.
- [ ] Push de teste (um commit qualquer, ex.: o do item 3) e leitura do
  run até ficar verde; corrigir o que aparecer.
- [ ] (Opcional) ligar branch protection na `main`.

### Critério de pronto
Todo push para `main` mostra um run verde com typecheck, testes e build;
um erro proposital de tipo faz o run ficar vermelho (provar e reverter).

---

## Item 5 — Recuperar rascunho na mesma aba

### Objetivo
Texto digitado mas não enviado sobrevive a reload/fechar a aba, **só na
mesma aba/sala**, sem ir para o servidor — privacidade igual à de hoje.

### Desenho
- Chaves em `sessionStorage` (mesmo lugar da identidade), uma por campo:
  `bussola:draft:<CODIGO>:<campo>`, onde `<campo>` é estável:
  `story`, `seal:<storyId>`, `card:<frame>`, `rum`, `bet`, `actor`,
  `route:action|context|trigger`.
- Hook pequeno `useDraft(key, value, setValue)`: ao montar, lê a chave e
  restaura se houver texto salvo; a cada mudança, grava; ao limpar com
  sucesso (`act()` → true), apaga a chave.
- Em erro de envio, **não** mexe na chave (o texto já está preservado pela
  correção atual; o rascunho cobre o caso reload).
- Ao trocar de sala ou sair dela, as chaves da sala antiga são apagadas
  (junto do `leaveRoom`/troca de código) para não misturar rascunhos.
- Limite: textos são curtos (máx. 600–2000 caracteres pelos LIMITS), sem
  problema de cota do sessionStorage.

### Tarefas
- [ ] `src/hooks.ts` (ou arquivo novo `src/useDraft.ts`): hook com
  ler/gravar/apagar por chave; testes de unidade do hook puro (serializar
  chave, limpar no sucesso).
- [ ] Aplicar nos campos: `StoriesView` (relato + selos), `DynamicBoardsView`
  (carta por quadro), `RumsView`, `PactView` (aposta + rota),
  `MaterialActorsSection` (força material).
- [ ] Limpar rascunhos da sala ao sair/apagar a sala (App.tsx).
- [ ] Provar ao vivo: digitar, recarregar a aba, texto volta; enviar com
  sucesso, rascunho some; enviar com erro forçado, texto fica.

### Critério de pronto
Reload no meio de um relato longo não perde nada; envio com sucesso apaga
o rascunho; nada trafega para o servidor antes do clique.

---

## Item 6 — Testar a cópia de segurança na prática (restauração)

### Estado atual
Backup existe (R2 no Worker, disco no local, últimas 8 versões), mas
**restauração não tem caminho**: não há rota nem script. Testar exige
decidir o caminho mínimo de volta.

### Desenho da prova (sem criar rota pública de importação!)
A regra do projeto proíbe rota pública de importação. A restauração deve
ser **operação de servidor**, não endpoint:
- Caminho A (recomendado): script local `scripts/restore-room.ts` que lê
  um JSON de backup e grava direto no D1 (via `wrangler d1 execute` local
  ou binding em dev) / disco local — roda na mão de quem administra, com
  chave na env, nunca exposto pela web.
- Caminho B: provar só a leitura — baixar um objeto do R2, validar o JSON
  contra o formato da sala e gravar numa **sala fictícia nova**, conferir
  pelo GET e pelas duas telas, depois apagar tudo. Não restaura por cima
  de sala real.

### Tarefas
- [ ] Provar a leitura: listar `backups/<CODIGO_TESTE>/` no R2 do preview,
  baixar o JSON mais recente, validar campos (code, stage, players…).
- [ ] Restaurar numa sala fictícia com código novo (o script troca `code`
  e gera chave nova — nunca ressuscita a chave antiga).
- [ ] Conferir: GET devolve a sala restaurada; as duas abas mostram o
  conteúdo; realtime avisa a outra aba.
- [ ] Apagar a sala fictícia e os objetos de backup dela; contagens voltam.
- [ ] Documentar o passo a passo num `RESTORE.md` curto (quando usar,
  como rodar, como desfazer) — sem nenhum segredo no arquivo.
- [ ] Decidir com o usuário se o script vira ferramenta permanente ou
  fica só o documento com o passo a passo manual.

### Critério de pronto
Uma sala apagada/acidentada pode voltar de um backup do R2 seguindo o
documento, provado de ponta a ponta numa sala fictícia.

---

## Item 7 — Avisar quando a IA está em modo local

### Estado atual
Preview/produção: `aiProviders: 0`. Já há sinal no cabeçalho (“📝 ata
local”) e explicação na Declaração, mas a etapa **Histórias** — onde o
Espelho Empático é usado — não avisa nada.

### Desenho
- Aviso curto e visível só onde a IA é chamada: em `StoriesView`, antes do
  botão do Espelho, quando `aiProviders.length === 0`:
  “Você está no modo local: o Espelho organiza o texto sem modelo de IA.
  Para usar um modelo, ele precisa ser configurado no servidor do site.”
- Mesmo aviso, adaptado, ao lado de “Sintetizar ata com IA” na Declaração
  (hoje a explicação só aparece **depois** de gerar).
- Quem conduz vê o detalhe técnico (“0 provedores configurados”); quem só
  participa vê a frase simples. Nada de nome de provedor/chave na tela.

### Tarefas
- [ ] `StoriesView`: prop `aiProvidersCount` (já vem de `api.aiOptions` via
  App) e faixa `banner-warn` quando 0.
- [ ] `DeclarationView`: mesma faixa junto do botão de sintetizar.
- [ ] Conferir nos dois modos: local (aviso aparece) e com provedor
  fictício configurado em dev (aviso some) — ou, se não der para configurar
  provedor em dev, provar só o estado atual publicado + teste unitário da
  condição.
- [ ] Publicar e ver o aviso no preview real.

### Critério de pronto
Em produção/preview (modo local), o aviso aparece nas duas telas; com
provedor configurado, some.

---

## Item 8 — Sala de exemplo descartável

### Desenho
- Na tela inicial, botão “Criar sala de exemplo”: cria a sala pela rota
  normal (`POST /api/rooms` + join como quem conduz), já selada e na etapa
  Conselho, com tema fictício (“Exemplo — pode apagar”) e 1 carta de
  exemplo em cada quadro — sem pessoas inventadas além de quem criou.
- Estrela/distintivo: tema começa com “Exemplo” e a sala ganha uma marca
  na lista de quem conduz (“sala de exemplo — apague quando terminar”).
  Não criar campo novo no servidor se der para usar o tema; o simples.
- Botão “Apagar sala de exemplo” visível enquanto o tema for o de exemplo
  (o `DELETE` atual já exige chave + crachá de quem conduz).
- TTL automático seria ideal (apagar sozinha), mas exige varredura no
  servidor — fora do escopo mínimo; fica como melhoria futura se o
  usuário quiser. Sem TTL, o aviso na tela cobre o risco de lixo.
- Nome fictício fixo “Exemplo” para a primeira pessoa; as outras abas
  entram pelo link normal e veem que é exemplo no tema.

### Tarefas
- [ ] `App.tsx`/HomeScreen: botão + fluxo (criar → selar → montar conteúdo
  fictício mínimo via ações existentes, sem rota nova).
- [ ] Cabeçalho ou lobby: selo “Sala de exemplo” enquanto o tema bater.
- [ ] Provar: criar em 1 aba, abrir em outra, apagar — contagem volta.
- [ ] Teste: o fluxo de criação não toca salas existentes.

### Critério de pronto
Em ~2 minutos, uma pessoa sozinha testa o fluxo inteiro com outra aba,
sem convidar ninguém, e a sala de exemplo some com um clique.

---

## Ordem de execução proposta

1. **Item 1** — precisa da decisão A–D do usuário antes de codar.
2. **Item 3 (health)** — pequeno, destrava a conferência de todos os
   próximos deploys.
3. **Item 4 (CI)** — protege tudo que vem depois.
4. **Item 7 (aviso IA)** — rápido, visível, baixo risco.
5. **Item 5 (rascunho)** — toca vários componentes; fazer com calma.
6. **Item 8 (sala de exemplo)** — depende só da UI atual.
7. **Item 6 (restauração)** — por último: é operação rara e exige cuidado;
   a prova pode esperar os itens acima.

Item 2 já está feito (ver registro acima).

## Tasklist consolidada (para marcar ao implementar)

- [x] Decidir com o usuário: identidade na exportação (pseudônimo; nomes só quem conduz)
- [x] Decidir com o usuário: quem baixa a ata completa (qualquer participante)
- [x] Item 1: `buildFullRecord` em rules.ts + testes (16/16)
- [x] Item 1: botão “Baixar ata completa” na Declaração + prova ao vivo + limpeza
- [x] Item 3: `APP_VERSION` em shared.ts + geração no build + `.gitignore`
- [x] Item 3: `version` no health (worker + server) + publicar + conferir (`5eefb31` nos dois)
- [x] Item 4: script `check` + workflow CI (run no GitHub confere após o push)
- [x] Item 5: hook de rascunho por aba + aplicar nos campos + prova reload
- [x] Item 6: restauração fictícia local provada + `RESTORE.md` (R2 em produção é manual, sem rota pública)
- [x] Item 7: aviso modo local em Histórias e Declaração + publicar + conferir
- [x] Item 8: sala de exemplo (criar, selo, apagar) + prova ao vivo + limpeza
- [x] Fecho: contagens finais preview 6 / produção 8; sem segredo novo no GitHub

> Nota: o health e o bundle publicados mostram `5eefb31` porque o build
> publicado partiu do commit atual; ao commitar esta leva, o próximo
> publish já sai com o hash novo. O vínculo bundle↔build segue pela
> comparação de hash do JS.
