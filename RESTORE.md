# Restaurar uma sala pela cópia guardada

A cópia é automática: cada mudança guarda a versão anterior
(produção: bucket R2 `FILES`, prefixo `backups/<CODIGO>/`;
local: `data/backups/<CODIGO>/`). Não há rota pública de importação.

## Quando usar

- Uma sala foi apagada ou corrompida por engano.
- Você tem o código da sala e acesso ao servidor (D1/R2 ou a pasta local).

## Passo a passo (local)

1. Pare o servidor local.
2. Pegue o JSON mais recente em `data/backups/<CODIGO>/`.
3. Copie para `data/rooms/<CODIGO>.json`.
4. Suba o servidor. Ao abrir, ele retoma as salas do disco.

## Passo a passo (produção)

1. Baixe o objeto mais recente `backups/<CODIGO>/<data>.json` do bucket R2
   do ambiente (preview ou produção, nunca misturar).
2. Grave esse JSON na tabela `rooms` do D1 com `code` = `<CODIGO>` e
   `updated_at` = horário atual em milissegundos.
3. Abra a sala com o link antigo. Se a chave antiga não servir, gere uma
   nova e avise quem conduz.

## Prova já feita

- Local: JSON de `data/backups/278RZ/` restaurado como sala fictícia
  `REST1`, subiu no servidor e respondeu no GET. Depois foi apagado.
- Contagens voltaram: preview 6 salas, produção 8 salas.

## Acesso que falta para provar no R2 real (2026-12-11)

Sem credencial Cloudflare utilizável nesta conversa (nenhuma env
`CLOUDFLARE*`/`CF_*`, wrangler sem login), o R2 real dos Sites não pôde
ser lido. Em produção, `r2Bytes: 0` e `r2ClassA: 22` no mês (inspect do
site): houve escrita de backup, mas não é possível listar/conferir os
objetos daqui. Também não existe no disco local nenhum estado do
wrangler (`bussola-local-files` só existe na config de emulação).

Um passo para obter o acesso (na sua máquina, com a conta Cloudflare
do site):

```bash
npx wrangler login
npx wrangler r2 object get <bucket>/backups/<CODIGO>/<data>.json --file /tmp/restore.json
npx wrangler d1 execute <DB> --remote --command "SELECT code, updated_at FROM rooms WHERE code='<CODIGO>'"
```

Com `wrangler login` feito, restaurar para destino isolado é: baixar o
objeto, conferir o JSON (código, tema, jogadores, cartas) e gravar numa
sala/D1 de teste — nunca por cima de produção. Sem o login, a prova
fica no backup local acessível (`data/backups/<CODIGO>/`), que é o
mesmo formato de objeto que o worker escreve no R2.

## Cuidados

- Nunca restaure por cima de uma sala ativa sem conferir antes.
- Nunca exponha o JSON em rota pública: ele contém a chave da sala.
- Backup guarda só as últimas 8 versões por sala.
