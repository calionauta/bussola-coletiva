# Bússola Coletiva — Plataforma de Jogo do Wisdom Council Adaptado & Cartografia Sociotécnica

Plataforma de jogo colaborativo virtual em tempo real que sintetiza a sabedoria do **Wisdom Council** e da **Facilitação Dinâmica (Wise Democracy / Jim Rough)**, enriquecida com a profundidade do **Deep Canvassing** (histórias de vida e vulnerabilidade segura), a **Ecoautoria / Práticas Narrativas com Testemunhas Externas** (selos estruturados e autorreflexão), o **Mapeamento de Rumos** (brechas de menor atrito) e a **Rota Experimental** (auditoria da Linha de Suprimentos: subsistência, combustível e equipamento), com **Espelho Empático com IA (modelo opcional, endpoint compatível com OpenAI)** e a **Cartografia de Controvérsias / Actor-Network Theory (Atores Não-Humanos e Matriz de Divergências Ativas)**.

---

## 1. Glossário Operacional dos Conceitos e Métodos

Para garantir clareza conceitual e técnica para qualquer desenvolvedor ou agente de IA que leia este documento:

- **Wisdom Council (Conselho de Sabedoria / Jim Rough)**: Processo deliberativo no qual um grupo heterogêneo de cidadãos ou membros de uma comunidade/organização se reúne para enfrentar um dilema compartilhado, passando do conflito inicial à criação de escolhas conscientes (*choice-creating*), emitindo uma declaração de sabedoria pública.
- **Cartografia de Controvérsias & Teoria Ator-Rede (Bruno Latour / ANT)**: Abordagem metodológica que reconhece que o comportamento de grupos não decorre apenas de "vontade interpessoal", mas da agência ativa de **atores não-humanos / infraestruturais** (ex.: APIs, limites de custo, SLAs, sistemas legados, compliance, metas de OKR, cláusulas contratuais). A plataforma mapeia essas forças materiais para evitar a personalização indevida do conflito.
- **Divergência Mantida (Anti-Consenso Cosmético)**: Recusa ativa do falso consenso pasteurizado. Em vez de forçar as pessoas a concordarem com frases genéricas de boa vontade, a plataforma mapeia, preserva e documenta abertamente as discordâncias legítimas que não puderam ser resolvidas, convertendo-as em postos de observação operacional.
- **Indicador de Alarme (*Canário na Mina*)**: Dado, métrica objetiva ou evento concreto que sinalizará, durante a execução futura da aposta coletiva, que a preocupação levantada pela divergência está se confirmando na prática antes que um colapso ocorra.
- **Guardião do Alerta**: Conselheiro da mesa (o autor da objeção ou um parceiro escolhido) formalmente encarregado de monitorar o *Canário na Mina* e deter o mandato de pausar a rota caso o sinal seja disparado.
- **Dynamic Facilitation (Facilitação Dinâmica)**: Metodologia não-linear que opera através de 4 quadros interativos simultâneos, acolhendo emoções e queixas em vez de suprimi-las, transformando desabafos em dados, dados em perguntas-chave e perguntas em avanços criativos (*breakthroughs*).
- **Os 4 Quadros Dinâmicos**:
  1. *Quadro 1: Preocupações / Frustrações (Concerns & Dores)* — Onde se descarregam medos, incômodos, queixas e riscos percebidos.
  2. *Quadro 2: Dados / Informações / Contexto (Data & Fatos)* — Onde se registram fatos observáveis, números, restrições e vivências concretas.
  3. *Quadro 3: Desafios Centrais / "Como Nós Podemos?" (Key Issues / Frame)* — Perguntas que reformulam a dor em um convite criativo à solução.
  4. *Quadro 4: Soluções / Ideias / Possibilidades (Solutions & Protótipos)* — Onde ideias brotam sem censura inicial.
- **Deep Canvassing**: Prática de diálogo profundo focada em evocar histórias vividas em primeira pessoa e vulnerabilidade autêntica, em vez de debate teórico ou estatístico.
- **Ecoautoria & Testemunhas Externas (Michael White)**: Técnica narrativa onde ouvintes não julgam, aconselham ou criticam. Eles atuam como "testemunhas" e depositam 4 tipos de selos de ressonância humana (*Palavra Marcante, Imagem/Metáfora, Ponto de Toque Pessoal e Transporte*).
- **Rumos (Mapeamento de Brechas)**: Fase de pós-convergência que mapeia os caminhos que oferecem menor resistência no presente e o que já funcionou no passado, gerando desdobramentos viáveis sem forçar escolha precipitada.
- **Rota Experimental & Linha de Suprimentos**: Verificação logística da base antes da partida. Audita se a base está segura em **Subsistência** (tempo/descanso), **Combustível** (motivação/propósito) e **Equipamento** (habilidades/ferramentas). Se a base estiver firme, define uma rota com **Ação Específica + Contexto + Gatilho Habitual**.
- **Cabine Hermética**: Mecânica de jogo em que cada conselheiro trabalha em paralelo, em sigilo (*blind draft*). Com modelo de IA configurado, o Espelho Empático lapida o relato antes da revelação; sem modelo, o texto fica como foi escrito e o Espelho só mostra uma lista de conferência.

---

## 2. As Três Novas Funcionalidades de Mapeamento Sociotécnico

### Alteração 1: Inventário de "Atores Não-Humanos / Restrições Materiais"
- **Local no Fluxo**: 
  1. No painel de configuração da Sala de Espera / Lobby (`LobbyView.tsx` e `SetupModal.tsx`), logo abaixo da definição do tema do Conselho.
  2. Faixa expansível persistente fixada no HUD principal (`ExpeditionHeader.tsx`), visível durante **todas** as etapas da expedição.
- **Pergunta Disparadora para o Grupo**:
  > *"Quais ferramentas, restrições contratuais, sistemas legados, SLAs ou metas financeiras estão ditando o comportamento do grupo hoje?"*
- **Comportamento & UI**:
  - Campo de digitação livre (sem tags pré-fabricadas, preservando o vocabulário autêntico do time), com tecla Enter ou botão `+ Adicionar Força Material`.
  - Exibição em badges técnicas destacadas com ícone de engrenagem/infraestrutura (ex.: `[SLA < 2min]`, `[API Custo por Token]`, `[Compliance LGPD]`, `[Sistemas Legados em Mainframe]`, `[Orçamento Q4 Congelado]`).
  - Cada participante pode adicionar novas forças ou excluir as suas durante o lobby.
- **Presença Contínua no Topo da Aplicação**:
  - No `ExpeditionHeader.tsx`, uma faixa compacta e colapsável: *"Forças Materiais e Infraestruturais Ativas (X registradas)"*.
  - Ao expandir, exibe todos os atores não-humanos com seus nomes e badges, funcionando como restrições de contorno cognitivas para que ninguém faça propostas mágicas que ignorem a realidade material.

---

### Alteração 2: Mapeamento de Divergências e Guardiões de Alerta
- **Local no Fluxo**:
  - Integrado de forma orgânica na transição entre o levantamento inicial / preocupações e a pactuação (no `PactView.tsx` e no `DynamicBoardsView.tsx` no Quadro 1).
  - Um botão solene destacado: **"⚡ Registrar Divergência Ativa (Objeção Real)"**.
- **Estrutura Obrigatória em 3 Campos**:
  1. **A Divergência / Objeção**: *"O que você considera um risco real ou insustentável no rumo atual?"* (ex.: *"Não temos contingência se a fila de processamento atrasar"*).
  2. **Ator Responsável pela Tensão**: Seleção rápida vinculando a uma das forças não-humanas cadastradas (ex.: `SLA < 2min`) ou indicação de uma força/papel humano.
  3. **Indicador de Alarme (*Canário na Mina*)**: *"Qual dado observável, métrica ou evento concreto indicará na prática que essa divergência se confirmou?"* (ex.: *"Se a taxa de erro HTTP 504 ultrapassar 2% nos primeiros 3 dias"*).
  4. **Designação do Guardião do Alerta**: O autor da objeção pode assumir a guarda ou transferi-la a qualquer conselheiro presente na mesa.
- **Sinalização Visual**:
  - Cartões com borda amarelo-âmbar com padrão de advertência técnica e ícone de radar/canário (🦜 / 🚨), visíveis para toda a mesa.

---

### Alteração 3: Matriz de Divergências Mantidas no Pacto e na Declaração Final
- **Local no Fluxo**:
  - Na tela do Pacto (`PactView.tsx`) e na Declaração Oficial de Sabedoria (`DeclarationView.tsx`).
- **Eliminação do Consenso Cosmético**:
  - Em vez de um texto homogêneo que finge que todos concordam com tudo, o documento final do Conselho é formalmente dividido em duas metades indissociáveis:
  
  #### Parte A: Apostas Coletivas (Acordos Ativos)
  - O que o grupo decide experimentar e sustentar em conjunto (a rota formulada, compromissos unânimes, ações específicas e linha de suprimentos).

  #### Parte B: Matriz de Divergências Mantidas & Protocolos de Interrupção
  - Tabela / painel estruturado contendo:
    | Divergência / Objeção | Força / Ator da Tensão | Indicador de Alarme (*Canário na Mina*) | Guardião do Alerta | Ação de Contingência / Mandato de Pausa |
    |---|---|---|---|---|
    | *"O time de Engenharia não concorda com o prazo X"* | `SLA < 2min` / `API Custo por Token` | *"Se até o dia 10 a API atingir 80% da cota mensal"* | Sofia (Engenharia) | *O projeto pausa imediatamente para reavaliação do conselho.* |
- **Exportação & Ata**:
  - As seções são incluídas na síntese com IA (`/api/synthesize-declaration`), na cópia para Área de Transferência em Markdown e na versão imprimível.

---

## 3. Pessoas Reais, Identificação Pessoal e Sala de Espera Autêntica

### A. Fluxo de Entrada Individual (Eliminação Total de Nomes Fictícios)
- **Zero Membros Fictícios Pré-carregados**: A sala de espera inicia estritamente com os seres humanos reais presentes.
- **Check-in Pessoal e Soberania do Jogador**:
  1. Cada participante digita seu próprio **nome ou apelido**, escolhe seu **avatar** e define seu papel (**✍️ Conselheiro Ativo** ou **👁️ Ouvinte**).
  2. **Isolamento Estrito de Permissões**: Cada jogador só edita seu próprio crachá e status de prontidão.
  3. **Deduplicação Rigorosa**: O sistema não duplica jogadores ao atualizar nomes ou estados locais e sincronizados via `/api/rooms/:roomId/sync`.

### B. Ignição Consensual sem Facilitador Humano
- **Regra do Sino por Prontidão**: Quando todos os conselheiros ativos marcam "Estou Pronto", dispara a contagem de 10s.
- **Objeção Protetora "Ainda não! (+45s)"**: Botão de uso único para quem precisar de tempo extra.
- **Selamento Irreversível (`isSealed: true`)**: As portas se fecham ao soar o sino. Novos participantes entram como observadores.

---

## 4. Estrutura de Telas e Atualizações nos Componentes

1. `src/types.ts`:
   - Adição das interfaces `MaterialActor` e `ActiveDivergence`.
   - Atualização da interface `CouncilSession` para incluir `materialActors: MaterialActor[]` e `activeDivergences: ActiveDivergence[]`.
2. `src/components/LobbyView.tsx`:
   - Nova seção *"Forças Invisíveis & Atores Não-Humanos"* com input livre e lista de tags materiais.
   - Atualização em tempo real sincronizada com o estado da sessão.
3. `src/components/ExpeditionHeader.tsx`:
   - Barra retrátil no topo *"Atores Materiais & Restrições de Contorno"* com badge de contagem e visualização das forças presentes.
4. `src/components/PactView.tsx` & `src/components/DynamicBoardsView.tsx`:
   - Modal e formulário de 3 campos para registrar Divergências Ativas vinculadas aos atores cadastrados com Indicador Canário na Mina e Guardião.
   - Painel de visualização das divergências no Quadro 1.
5. `src/components/DeclarationView.tsx`:
   - Renderização da Matriz de Divergências Mantidas lado a lado com as Apostas Coletivas.
   - Atualização do prompt de síntese em `server.ts` para respeitar as divergências mantidas na ata oficial.

---

## 5. Verificação e Critérios de Aceite

1. **Compilação e Tipagem**: `compile_applet` e `lint_applet` sem erros.
2. **Entrada de Atores Não-Humanos**: Usuários podem adicionar e remover livremente atores materiais no lobby.
3. **Visibilidade Persistente**: A faixa no topo exibe os atores durante todas as etapas da sessão.
4. **Registro Estruturado de Divergência**: Os 3 campos obrigatórios (*Objeção*, *Ator da Tensão*, *Indicador Canário na Mina*) e a escolha do *Guardião do Alerta*.
5. **Declaração Final Bipartida**: Exibição clara e exportação em Markdown da Matriz de Divergências Mantidas ao lado dos Acordos.
