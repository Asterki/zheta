/* Estado compartido por las pestañas que consumen el reporte de crecimiento. */

import type { JobStatus } from './job';
import type { GrowthReportResponse } from './reports';

export interface ReportTabProps {
  report: GrowthReportResponse | null;
  isLoading: boolean;
  error: string | null;
  hasJob: boolean;
  jobStatus: JobStatus | null;
  onRefresh: () => void;
}
