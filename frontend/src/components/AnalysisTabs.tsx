/* Contenedor con las pestañas Bloques, Gráficas, Reporte y Asistente IA. */

import React from 'react';
import { Tabs } from 'antd';
import { BlockDetailsTab } from './BlockDetailsTab';
import type { CodeBlockAnalysis } from '../types/analysis';
import type { JobStatus } from '../types/job';

export interface AnalysisTabsProps {
  blocks: CodeBlockAnalysis[];
  activeBlock: CodeBlockAnalysis | null;
  onSelectBlock: (blockId: string) => void;
  isLoadingBlocks: boolean;
  blockError: string | null;
  hasJob: boolean;
  jobStatus: JobStatus | null;
  onRefreshBlocks: () => void;
}

function PendingTab({ children }: { children: React.ReactNode }): React.ReactElement {
  return <p className="analysis-tabs__placeholder">{children}</p>;
}

export const AnalysisTabs: React.FC<AnalysisTabsProps> = ({
  blocks,
  activeBlock,
  onSelectBlock,
  isLoadingBlocks,
  blockError,
  hasJob,
  jobStatus,
  onRefreshBlocks,
}) => {
  const items = [
    {
      key: 'bloques',
      label: 'Bloques',
      children: (
        <BlockDetailsTab
          blocks={blocks}
          activeBlock={activeBlock}
          onSelectBlock={onSelectBlock}
          isLoading={isLoadingBlocks}
          error={blockError}
          hasJob={hasJob}
          jobStatus={jobStatus}
          onRefresh={onRefreshBlocks}
        />
      ),
    },
    {
      key: 'graficas',
      label: 'Gráficas',
      children: (
        <PendingTab>
          Las gráficas de tiempo y memoria contra el tamaño de entrada se
          mostrarán aquí cuando el reporte esté disponible.
        </PendingTab>
      ),
    },
    {
      key: 'reporte',
      label: 'Reporte',
      children: (
        <PendingTab>
          El reporte consolidado, la familia de complejidad elegida y el ajuste
          se mostrarán aquí.
        </PendingTab>
      ),
    },
    {
      key: 'asistente',
      label: 'Asistente IA',
      children: (
        <PendingTab>
          Las sugerencias de la IA aparecerán en este panel separado cuando
          estén disponibles.
        </PendingTab>
      ),
    },
  ];

  return (
    <Tabs
      defaultActiveKey="bloques"
      items={items}
      className="analysis-tabs"
    />
  );
};

export default AnalysisTabs;
