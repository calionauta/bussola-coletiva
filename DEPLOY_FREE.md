# Deploy grátis com disco persistente

Plano para publicar a Bússola Coletiva sem pagar hospedagem.
O plano não foi executado. Ele deixa os passos prontos.

## Escolha

**Oracle Cloud Always Free**, uma máquina virtual pequena sempre ligada.

Por quê:

- O app precisa ficar ligado o tempo todo.
- O app guarda as salas em arquivos JSON no disco.
- O disco precisa continuar depois de reiniciar a máquina.

A Oracle oferece máquinas Always Free sem prazo, com disco incluído.
Em dezembro de 2026, o plano gratuito tem 2 máquinas AMD pequenas e uma
máquina Arm com 2 CPUs e 12 GB de memória no total. O disco total gratuito
é de 200 GB, e cada máquina usa parte dele.

Fontes:

- <https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm>
- <https://www.epifive.com/blog/oracle-cloud-always-free-tier-what-you-get>

## O que fazer na Oracle

1. Crie uma conta gratuita na Oracle Cloud.
2. Escolha a região com cuidado. A região inicial não pode ser trocada.
3. Abra **Compute → Instances → Create instance**.
4. Use a imagem Ubuntu.
5. Comece pela máquina Arm `VM.Standard.A1.Flex`, com 1 ou 2 CPUs e 6 ou 12 GB de memória.
6. Se faltar máquina Arm na região, use a máquina AMD `VM.Standard.E2.1.Micro`.
7. Libere as portas 80 e 443 com HTTPS.
8. Guarde a chave SSH com segurança.

## Instalar o app

Na máquina, instale Node.js 20 ou mais novo e o gerenciador `npm`.

Depois baixe o projeto já testado e rode:

```bash
npm ci
npm run build
npm start
```

O app usa a porta definida por `PORT`. O padrão é `3000`.

Ponha um proxy na frente, por exemplo Caddy ou Nginx.

- O proxy recebe a porta 443 com HTTPS.
- O proxy passa as chamadas para a porta 3000 do app.
- O app continua sendo o único processo que escreve nos arquivos das salas.

## Onde ficam os dados

- Salas: `DATA_DIR`, padrão `./data/rooms`
- Cópias guardadas: `BACKUP_DIR`, padrão `./data/backups`

As cópias guardadas ficam no mesmo disco. Elas protegem contra erro dentro
de uma sala. Elas não protegem se o disco inteiro for apagado.

## Backup diário fora da máquina

Use o Object Storage gratuito da Oracle, com 20 GB no total.

1. Crie um balde privado chamado `bussola-backup`.
2. Crie um agendamento diário na máquina.
3. O agendamento compacta `DATA_DIR` e `BACKUP_DIR`.
4. O agendamento envia o arquivo para o balde.
5. Apague os envios com mais de 14 dias.
6. Teste a restauração em outro disco antes de confiar no backup.

Exemplo de comando diário, para adaptar com a sua chave da Oracle:

```bash
tar -czf /tmp/bussola-$(date +%F).tar.gz -C data rooms backups
# Envie /tmp/bussola-AAAA-MM-DD.tar.gz para o balde bussola-backup.
```

## Variáveis no servidor

Defina no ambiente do processo, ou num arquivo `.env` que só o servidor lê:

| Variável | Valor |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | `3000` |
| `DATA_DIR` | `/srv/bussola/data/rooms` |
| `BACKUP_DIR` | `/srv/bussola/data/backups` |
| `AI_PROVIDERS` | opcional, JSON com os provedores de IA |
| `AI_DEFAULT` | opcional, por exemplo `openai/gpt-4o-mini` |

Não ponha chave de IA no código nem no navegador.
A chave fica só no servidor.

## Antes de publicar

1. Faça `npm run build`.
2. Suba o app com `npm start`.
3. Abra `/api/health` e confirme `{"ok": true}`.
4. Crie uma sala de teste.
5. Entre com o link do convite.
6. Copie e baixe as salas antigas.
7. Apague só as salas de teste criadas para a prova.

## Limites e riscos

- A Oracle pode faltar com capacidade Arm na região escolhida.
- O cadastro pode pedir cartão de crédito para confirmar a conta.
- A máquina pode ser retirada se ficar quase sem uso por muito tempo.
- O disco gratuito é dividido entre todas as máquinas da conta.
- Sem backup fora da máquina, apagar o disco apaga as salas.

## Alternativa

Se a Oracle não der conta, o próximo passo é trocar os arquivos JSON por
um banco PostgreSQL grátis. Isso exige mudar o código de leitura e escrita
das salas. Não é um simples ajuste de configuração.
