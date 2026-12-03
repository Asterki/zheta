/* Estado común de las pestañas Gráficas, Reporte y Asistente IA. */

import React from 'react';
import { Alert, Button, Spin } from 'antd';
import { FiRefreshCw } from 'react-icons/fi';
import type { ReportTabProps } from '../types/reportTab';
import type { GrowthReportResponse } from '../types/reports';

export interface ReportTabContainerProps extends ReportTabProps {
  children: (report: GrowthReportResponse) => React.ReactNode;
  loadingLabel?: string;
}

function isActiveStatus(status: string): boolean {
  return status === 'EN_COLA' || status === 'EN_EJECUCION';
}

export const ReportTabContainer: React.FC<ReportTabContainerProps> = ({
  report,
  isLoading,
  error,
  hasJob,
  jobStatus,
  onRefresh,
  children,
  loadingLabel = 'Cargando reporte…',
}) => {
  if (isLoading) {
    return (
      <div className="report-tab__loading">
        <Spin size="small" />
        <span>{loadingLabel}</span>
      </div>
    );
  }

  if (error) {
    return (
      <Alert
        type="error"
        showIcon
        title="No se pudo cargar el reporte"
        description={error}
        action={
          <Button size="small" icon={<FiRefreshCw />} onClick={onRefresh}>
            Reintentar
          </Button>
        }
      />
    );
  }

  if (!hasJob) {
    return (
      <p className="report-tab__empty">
        Envía una solución y espera a que termine el análisis para ver el
        reporte.
      </p>
    );
  }

  if (!jobStatus) {
    return (
      <p className="report-tab__empty">Consultando el estado del trabajo…</p>
    );
  }

  if (isActiveStatus(jobStatus)) {
    return (
      <p className="report-tab__empty">
        El reporte estará disponible cuando el trabajo termine.
      </p>
    );
  }

  if (jobStatus === 'DESCONOCIDO') {
    return (
      <p className="report-tab__empty">
        El estado del trabajo no es compatible; no se generan gráficas ni
        conclusiones.
      </p>
    );
  }

  if (!report) {
    return (
      <p className="report-tab__empty">
        No hay reporte disponible para este trabajo.
      </p>
    );
  }

  return <>{children(report)}</>;
};

export default ReportTabContainer;
