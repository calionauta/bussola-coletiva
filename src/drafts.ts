/** Rascunho só nesta aba. Nada vai para o servidor antes do envio. */
export function draftKey(code: string, field: string): string {
  return `bussola:draft:${code}:${field}`;
}

export function readDraft(code: string, field: string): string {
  try {
    return window.sessionStorage.getItem(draftKey(code, field)) || '';
  } catch {
    return '';
  }
}

export function writeDraft(code: string, field: string, value: string): void {
  try {
    const key = draftKey(code, field);
    if (value) window.sessionStorage.setItem(key, value);
    else window.sessionStorage.removeItem(key);
  } catch {
    /* armazenamento cheio ou bloqueado: a tela continua sem rascunho */
  }
}

export function clearDraft(code: string, field: string): void {
  writeDraft(code, field, '');
}

/** Apaga todos os rascunhos de uma sala ao sair ou apagar a sala. */
export function clearRoomDrafts(code: string): void {
  try {
    const prefix = draftKey(code, '');
    const keys: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith(prefix)) keys.push(key);
    }
    keys.forEach((key) => window.sessionStorage.removeItem(key));
  } catch {
    /* sem acesso: nada a limpar aqui */
  }
}
