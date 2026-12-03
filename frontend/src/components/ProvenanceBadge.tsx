/* Etiqueta visual para distinguir datos derivados, observados, estimados y sugeridos por IA. */

import React from 'react';
import {
  PROVENANCE_DESCRIPTIONS,
  PROVENANCE_LABELS,
} from '../utils/constants';
import type { ProvenanceType } from '../types/analysis';

const PROVENANCE_CLASS: Record<ProvenanceType, string> = {
  DERIVADO: 'derivado',
  OBSERVADO: 'observado',
  ESTIMADO: 'estimado',
  SUGERIDO_IA: 'sugerido-ia',
};

export interface ProvenanceBadgeProps {
  provenance: ProvenanceType;
}

export const ProvenanceBadge: React.FC<ProvenanceBadgeProps> = ({
  provenance,
}) => (
  <span
    className={`provenance-badge provenance-badge--${PROVENANCE_CLASS[provenance]}`}
    title={PROVENANCE_DESCRIPTIONS[provenance]}
  >
    {PROVENANCE_LABELS[provenance]}
  </span>
);

export default ProvenanceBadge;
