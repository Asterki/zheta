/* Lista de estados terminales, textos en español para cada estado y colores de cada tipo de procedencia. */

import type {
  JobStatus,
  StageName,
  StageStatus,
  TestCaseResult,
  TestVerdict,
} from '../types/job';

// SUPUESTO PROVISIONAL: los estados finales los define B01. DESCONOCIDO se trata
// como final para no consultar indefinidamente un estado que no sabemos interpretar.
export const TERMINAL_JOB_STATUSES: ReadonlySet<JobStatus> = new Set<JobStatus>([
  'COMPLETADO',
  'ERROR',
  'INCOMPLETO',
  'TIMEOUT',
  'DESCONOCIDO',
]);

export function isTerminalJobStatus(status: JobStatus): boolean {
  return TERMINAL_JOB_STATUSES.has(status);
}

export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  EN_COLA: 'En cola',
  EN_EJECUCION: 'En ejecución',
  COMPLETADO: 'Completado',
  ERROR: 'Error',
  INCOMPLETO: 'Análisis incompleto',
  TIMEOUT: 'Tiempo excedido',
  DESCONOCIDO: 'Estado no compatible',
};

export const STAGE_NAME_LABELS: Record<StageName, string> = {
  PRUEBAS: 'Pruebas',
  PROFILING: 'Profiling',
  MODELADO: 'Modelado',
};

export const STAGE_STATUS_LABELS: Record<StageStatus, string> = {
  PENDIENTE: 'Pendiente',
  EN_CURSO: 'En curso',
  COMPLETADA: 'Completada',
  FALLIDA: 'Fallida',
  OMITIDA: 'Omitida',
  DESCONOCIDO: 'No compatible',
};

export const TEST_VERDICT_LABELS: Record<TestVerdict, string> = {
  APROBADA: 'Solución correcta',
  INCORRECTA: 'Solución incorrecta',
  INDETERMINADO: 'Sin veredicto',
  DESCONOCIDO: 'Veredicto no compatible',
};

export const TEST_CASE_STATUS_LABELS: Record<
  TestCaseResult['status'],
  string
> = {
  OK: 'OK',
  FALLO: 'Fallo',
  TIMEOUT: 'Timeout',
  EXCEPCION: 'Excepción',
  DESCONOCIDO: 'No compatible',
};
