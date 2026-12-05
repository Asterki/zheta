/* Reporte consolidado (familia elegida, error de ajuste, variabilidad). Funciona aunque la IA no esté
 disponible.*/

import React from 'react';
import { Alert, Table } from 'antd';
import type { TableProps } from 'antd';
import { ProvenanceBadge } from './ProvenanceBadge';
import { ReportTabContainer } from './ReportTabContainer';
import { formatNumber } from '../utils/format';
import type { GrowthDataPoint, GrowthReportResponse } from '../types/reports';
import type { ReportTabProps } from '../types/reportTab';

interface Variability {
  value: number;
  unit: string;
}

function getMaxVariability(
  points: GrowthDataPoint[],
  metric: 'TIEMPO' | 'MEMORIA'
): Variability | null {
  return points.reduce<Variability | null>((currentMax, point) => {
    if (metric === 'TIEMPO') {
      if (point.timeValue === null || point.timeStdDev === undefined) {
        return currentMax;
      }

      return currentMax === null || point.timeStdDev > currentMax.value
        ? { value: point.timeStdDev, unit: point.timeUnit }
        : currentMax;
    }

    if (point.memoryValue === null || point.memoryStdDev === undefined) {
      return currentMax;
    }

    return currentMax === null || point.memoryStdDev > currentMax.value
      ? { value: point.memoryStdDev, unit: point.memoryUnit }
      : currentMax;
  }, null);
}

function ReportSummaryView({
  report,
}: {
  report: GrowthReportResponse;
}): React.ReactElement {
  const timeVariability = getMaxVariability(report.dataPoints, 'TIEMPO');
  const memoryVariability = getMaxVariability(report.dataPoints, 'MEMORIA');
  const inputModel = report.inputDimensions
    ?.map((input) => `${input.symbol}: ${input.representation}`)
    .join(' · ');
  const timeComplexity = report.timeComplexity
    ? `Mejor ${report.timeComplexity.best} · Peor ${report.timeComplexity.worst}`
    : report.selectedComplexityFamily;

  const columns: TableProps<GrowthDataPoint>['columns'] = [
    {
      title: 'n',
      dataIndex: 'n',
      key: 'n',
      render: (value: number) => formatNumber(value),
    },
    {
      title: 'Tiempo',
      key: 'time',
      render: (_, record) =>
        record.timeValue === null
          ? 'Sin dato'
          : `${formatNumber(record.timeValue)} ${record.timeUnit}${
              record.timeStdDev !== undefined
                ? ` ± ${formatNumber(record.timeStdDev)}`
                : ''
            }`,
    },
    {
      title: 'Memoria',
      key: 'memory',
      render: (_, record) =>
        record.memoryValue === null
          ? 'Sin dato'
          : `${formatNumber(record.memoryValue)} ${record.memoryUnit}${
              record.memoryStdDev !== undefined
                ? ` ± ${formatNumber(record.memoryStdDev)}`
                : ''
            }`,
    },
    {
      title: 'Procedencia',
      key: 'provenance',
      render: (_, record) => (
        <ProvenanceBadge provenance={record.provenance} />
      ),
    },
    {
      title: 'Evaluación',
      key: 'evaluation',
      render: (_, record) =>
        record.isReservedEvaluationPoint ? (
          <span className="report-summary__reserved">Reservado</span>
        ) : (
          <span className="report-summary__fit">Ajuste</span>
        ),
    },
  ];

  return (
    <div className="report-summary">
      <div className="report-summary__grid">
        <div className="report-summary__card">
          <span className="report-summary__label">Familia de entrada</span>
          <strong>{report.inputFamily}</strong>
        </div>
        {inputModel && (
          <div className="report-summary__card">
            <span className="report-summary__label">Modelo de entrada</span>
            <strong>{inputModel}</strong>
          </div>
        )}
        <div className="report-summary__card">
          <span className="report-summary__label">Complejidad temporal</span>
          <strong>{timeComplexity ?? 'Sin familia concluyente'}</strong>
        </div>
        {report.spaceComplexity && (
          <div className="report-summary__card">
            <span className="report-summary__label">Complejidad espacial</span>
            <strong>{report.spaceComplexity}</strong>
          </div>
        )}
        {report.dominantOperation && (
          <div className="report-summary__card">
            <span className="report-summary__label">Operación dominante</span>
            <strong>{report.dominantOperation}</strong>
          </div>
        )}
        <div className="report-summary__card">
          <span className="report-summary__label">Error de ajuste</span>
          <strong>
            {report.fitErrorMetric
              ? `${report.fitErrorMetric.name} = ${formatNumber(report.fitErrorMetric.value)}`
              : 'No disponible'}
          </strong>
        </div>
        <div className="report-summary__card">
          <span className="report-summary__label">Variabilidad máxima</span>
          <strong>
            {timeVariability === null && memoryVariability === null
              ? 'Sin datos de variabilidad'
              : [
                  timeVariability !== null
                    ? `Tiempo ± ${formatNumber(timeVariability.value)} ${timeVariability.unit}`
                    : null,
                  memoryVariability !== null
                    ? `Memoria ± ${formatNumber(memoryVariability.value)} ${memoryVariability.unit}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </strong>
        </div>
      </div>

      {report.isFitInconclusive && (
        <Alert
          type="warning"
          showIcon
          title="Ajuste inconcluso"
          description={
            report.inconclusiveReason ??
            'No hay evidencia suficiente para elegir una familia de complejidad.'
          }
        />
      )}

      <Table<GrowthDataPoint>
        columns={columns}
        dataSource={report.dataPoints}
        rowKey="n"
        pagination={false}
        size="small"
        className="report-summary__table"
        scroll={{ x: 620 }}
        locale={{
          emptyText: 'Sin puntos de medición para este trabajo.',
        }}
      />

      <p className="report-summary__ai-note">
        {report.aiStatus === 'DISPONIBLE'
          ? 'Las sugerencias de la IA están disponibles en la pestaña Asistente IA y no forman parte de las conclusiones matemáticas.'
          : 'El reporte se generó sin la IA; las gráficas y la familia de complejidad no dependen de ella.'}
      </p>
    </div>
  );
}

export const ReportSummaryTab: React.FC<ReportTabProps> = (props) => (
  <ReportTabContainer {...props} loadingLabel="Cargando reporte…">
    {(report) => <ReportSummaryView report={report} />}
  </ReportTabContainer>
);

export default ReportSummaryTab;
