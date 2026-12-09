/* Contenedor con las pestañas Bloques, Gráficas, Reporte y Asistente IA. */

import React from 'react';
import { Tabs } from 'antd';
import { AiAssistantTab } from './AiAssistantTab';
import { BlockDetailsTab } from './BlockDetailsTab';
import { GrowthChartTab } from './GrowthChartTab';
import { ReportSummaryTab } from './ReportSummaryTab';
import type { CodeBlockAnalysis } from '../types/analysis';
import type { JobStatus } from '../types/job';
import type { GrowthReportResponse } from '../types/reports';
import type { ReportTabProps } from '../types/reportTab';

export interface AnalysisTabsProps {
  blocks: CodeBlockAnalysis[];
  activeBlock: CodeBlockAnalysis | null;
  onSelectBlock: (blockId: string) => void;
  isLoadingBlocks: boolean;
  blockError: string | null;
  hasJob: boolean;
  jobStatus: JobStatus | null;
  onRefreshBlocks: () => void;
  report: GrowthReportResponse | null;
  isLoadingReport: boolean;
  reportError: string | null;
  onRefreshReport: () => void;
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
  report,
  isLoadingReport,
  reportError,
  onRefreshReport,
}) => {
  const reportTabProps: ReportTabProps = {
    report,
    isLoading: isLoadingReport,
    error: reportError,
    hasJob,
    jobStatus,
    onRefresh: onRefreshReport,
  };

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
          report={report}
        />
      ),
    },
    {
      key: 'graficas',
      label: 'Gráficas',
      children: <GrowthChartTab {...reportTabProps} />,
    },
    {
      key: 'reporte',
      label: 'Reporte',
      children: <ReportSummaryTab {...reportTabProps} />,
    },
    {
      key: 'asistente',
      label: 'Asistente IA',
      children: <AiAssistantTab {...reportTabProps} />,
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
