# Bússola Coletiva

Conselho de sabedoria em tempo real. Node + Express no servidor, React + Vite na tela.
As salas ficam em arquivos JSON no disco; a presença e o limite de tentativas ficam só na memória.

## Inspirações

A Bússola Coletiva junta métodos de facilitação e escuta:

- **Conselho de Sabedoria (Wisdom Council / Wise Democracy, Jim Rough):** grupo enfrenta um dilema comum e produz uma declaração pública, sem forçar consenso.
- **Facilitação Dinâmica (Jim Rough):** os 4 quadros — preocupações, dados, desafios centrais e soluções.
- **Deep Canvassing:** histórias vividas em primeira pessoa, com escuta sem debate.
- **Ecoautoria e testemunhas externas (Michael White):** selos de ressonância que outras pessoas depositam sobre uma história.
- **Cartografia de controvérsias e Teoria Ator-Rede (Bruno Latour):** forças materiais — regras, custos, sistemas e prazos — que também agem sobre o grupo.
- **Divergência mantida:** discordâncias reais ficam registradas, com sinal de alarme e uma pessoa guardiã.
- **Rumos e Rota Experimental:** caminhos de menor atrito, com ação, contexto e gatilho, após checar subsistência, combustível e equipamento.

## Rodar

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # gera dist/ para produção
npm start        # NODE_ENV=production tsx server.ts
```

Cada sala só abre com o link do convite, que traz a chave no hash: `/?sala=CODIGO#k=<chave>`.
O código sozinho não abre a sala. Quem só tem o código pede entrada, e quem conduz aprova.
Quem conduz recebe um crachá separado. Sem os dois, o servidor responde `403`.

## Variáveis de ambiente

Nenhuma é obrigatória. Sem elas o app roda 100% local.

| Variável | Padrão | O que faz |
|---|---|---|
| `PORT` | `3000` | Porta HTTP. |
| `DATA_DIR` | `./data/rooms` | Onde ficam os JSON das salas. |
| `BACKUP_DIR` | `./data/backups` | Onde ficam as versões antigas (8 por sala). |
| `HOST_ABSENT_MS` | `90000` | Tempo sem sinal até a condução ficar livre. |
| `AI_PROVIDERS` | vazio | Lista JSON de provedores de IA. Veja abaixo. |
| `AI_DEFAULT` | primeiro da lista | Provedor padrão, no formato `nome/modelo`. `local` desliga a IA. |
| `AI_MODEL` | vazio | Formato antigo de um provedor só. Ainda funciona. |
| `AI_API_KEY` | vazio | Chave do formato antigo. |
| `AI_BASE_URL` | `https://api.openai.com/v1` | Endpoint do formato antigo. |

### `AI_PROVIDERS`

JSON com uma lista de provedores compatíveis com `/chat/completions` da OpenAI
(OpenAI, Groq, OpenRouter, DeepSeek, Ollama e outros). A chave de cada provedor fica
só no servidor: a rota `/api/ai/options` devolve apenas `name` e `model`.

```bash
export AI_PROVIDERS='[
  {"name":"openai","model":"gpt-4o-mini","baseUrl":"https://api.openai.com/v1","key":"sk-..."},
  {"name":"ollama","model":"llama3.1","baseUrl":"http://127.0.0.1:11434/v1"}
]'
export AI_DEFAULT="openai/gpt-4o-mini"
```

- `name`: apelido curto do provedor. Aparece na tela.
- `model`: nome do modelo no provedor.
- `baseUrl`: opcional; padrão `https://api.openai.com/v1`.
- `key`: opcional (ex.: Ollama local não pede chave).

A sala guarda o provedor escolhido. Quem conduz troca no cabeçalho. A ata registra a
origem como `provedor/modelo` (ex.: `openai/gpt-4o-mini`) ou `local`. Se o provedor
falhar, a ata cai para o local e a tela avisa qual provedor caiu.

A chave da IA nunca vai para o navegador e nunca aparece em resposta HTTP.
