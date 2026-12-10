import { Fragment, type ReactNode } from 'react';

function inline(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|_[^_]+_|`[^`]+`)/g).filter(Boolean);
  return parts.map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('_') && part.endsWith('_') && part.length > 2) return <em key={key}>{part.slice(1, -1)}</em>;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={key}>{part.slice(1, -1)}</code>;
    return <Fragment key={key}>{part}</Fragment>;
  });
}

/** Renderizador mínimo: títulos, tabelas, listas, citações e parágrafos. */
export default function MarkdownBlock({ markdown }: { markdown: string }) {
  const lines = markdown.split('\n');
  const blocks: ReactNode[] = [];
  let table: string[][] = [];
  let list: string[] = [];

  function flushTable(index: number) {
    if (table.length === 0) return;
    const [head, ...body] = table;
    const rows = body.filter((row) => row.length > 1);
    blocks.push(
      <div key={`table-${index}`} className="table-wrap">
        <table>
          <thead>
            <tr>
              {head.map((cell, cellIndex) => (
                <th key={cellIndex}>{inline(cell, `th-${index}-${cellIndex}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex}>{inline(cell, `td-${index}-${rowIndex}-${cellIndex}`)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>,
    );
    table = [];
  }

  function flushList(index: number) {
    if (list.length === 0) return;
    blocks.push(
      <ul key={`list-${index}`}>
        {list.map((item, itemIndex) => (
          <li key={itemIndex}>{inline(item, `li-${index}-${itemIndex}`)}</li>
        ))}
      </ul>,
    );
    list = [];
  }

  function flushAll(index: number) {
    flushTable(index);
    flushList(index);
  }

  lines.forEach((raw, index) => {
    const line = raw.trimEnd();
    const trimmed = line.trim();
    if (trimmed.startsWith('|')) {
      flushList(index);
      const cells = trimmed
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => cell.trim());
      const isSeparator = cells.every((cell) => /^:?-{2,}:?$/.test(cell));
      if (!isSeparator) table.push(cells);
      return;
    }
    if (/^[-*] |^\d+\. /.test(trimmed)) {
      flushTable(index);
      list.push(trimmed.replace(/^[-*] |^\d+\. /, ''));
      return;
    }
    flushAll(index);
    if (!trimmed) return;
    const key = `line-${index}`;
    if (trimmed.startsWith('### ')) blocks.push(<h4 key={key}>{inline(trimmed.slice(4), key)}</h4>);
    else if (trimmed.startsWith('## ')) blocks.push(<h3 key={key}>{inline(trimmed.slice(3), key)}</h3>);
    else if (trimmed.startsWith('# ')) blocks.push(<h2 key={key}>{inline(trimmed.slice(2), key)}</h2>);
    else if (trimmed.startsWith('> ')) blocks.push(<blockquote key={key}>{inline(trimmed.slice(2), key)}</blockquote>);
    else blocks.push(<p key={key}>{inline(trimmed, key)}</p>);
  });
  flushAll(lines.length);

  return <div className="markdown">{blocks}</div>;
}
