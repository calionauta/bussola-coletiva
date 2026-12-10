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

## Cuidados

- Nunca restaure por cima de uma sala ativa sem conferir antes.
- Nunca exponha o JSON em rota pública: ele contém a chave da sala.
- Backup guarda só as últimas 8 versões por sala.
