import type { ReactNode } from 'react';
import type { ActiveDivergence } from '../types';

interface Props {
  divergence: ActiveDivergence;
  icon?: string;
  /** Guardião aparece como texto. Passe children para trocar por um seletor. */
  showGuardian?: boolean;
  children?: ReactNode;
}

/** Cartão único de divergência mantida, usado no Conselho, no Pacto e na Declaração. */
export default function DivergenceCard({ divergence: d, icon = '🦜', showGuardian = true, children }: Props) {
  return (
    <li className="divergence-card">
      <header>
        <span className="divergence-icon">{icon}</span>
        <strong>{d.objection}</strong>
      </header>
      <dl>
        <div>
          <dt>{d.tensionKind === 'person' ? 'Pessoa / papel da tensão' : 'Força material da tensão'}</dt>
          <dd>{d.tensionKind === 'person' ? '👤' : '⚙️'} {d.tensionLabel}</dd>
        </div>
        <div>
          <dt>Canário na mina</dt>
          <dd>{d.canary}</dd>
        </div>
        {showGuardian && (
          <div>
            <dt>Guardião do alerta</dt>
            <dd>{d.guardianName || 'não designado'}</dd>
          </div>
        )}
      </dl>
      {children}
      <footer>
        <span className="muted tiny">registrada por {d.createdByName}</span>
      </footer>
    </li>
  );
}
