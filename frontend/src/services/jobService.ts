/* Consulta el estado del trabajo, los bloques de análisis y el reporte. Solo hace las llamadas sueltas;
 el ciclo de repetición vive en el hook.*/

import {
  MOCK_BLOCK_ANALYSIS_BY_PROBLEM,
  MOCK_DEFAULT_JOB_RESULT,
  MOCK_GROWTH_ERROR_REPORT,
  MOCK_GROWTH_REPORT_BY_PROBLEM,
  MOCK_JOB_RESULTS_BY_PROBLEM,
  type MockJobResult,
} from './mockData';
import type { BlockAnalysisResponse } from '../types/analysis';
import type { JobStatusResponse, StageState } from '../types/job';
import type { GrowthReportResponse } from '../types/reports';

// SUPUESTO PROVISIONAL: mientras B01 no exista, la consulta se simula con tiempos
// y resultados locales. Cuando llegue el contrato real se reemplaza por requestJson.
const MOCK_STATUS_DELAY_MS = 280;
const MOCK_BLOCKS_DELAY_MS = 350;
const MOCK_REPORT_DELAY_MS = 380;
const MOCK_QUEUED_MS = 600;
const MOCK_TESTS_MS = 1300;
const MOCK_PROFILING_MS = 2000;

interface MockJobContext {
  problemId: string;
  startedAt: number;
}

type MockJobPhase = 'QUEUED' | 'TESTS' | 'PROFILING' | 'FINAL';

const mockJobs = new Map<string, MockJobContext>();

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, milliseconds);
  });
}

// SUPUESTO PROVISIONAL: registro interno de los jobs simulados. No forma parte
// del contrato de la API; desaparecerá cuando B01 esté integrado.
export function registerMockJob(jobId: string, problemId: string): void {
  mockJobs.set(jobId, { problemId, startedAt: Date.now() });
}

function buildStages(
  result: MockJobResult,
  phase: MockJobPhase
): StageState[] {
  if (phase === 'FINAL') {
    return result.stages.map((stage) => ({ ...stage }));
  }

  if (phase === 'QUEUED') {
    return result.stages.map((stage) => ({
      name: stage.name,
      status: 'PENDIENTE',
    }));
  }

  if (phase === 'TESTS') {
    return result.stages.map((stage, index) => ({
      name: stage.name,
      status: index === 0 ? 'EN_CURSO' : 'PENDIENTE',
    }));
  }

  return result.stages.map((stage, index) => {
    if (index === 0) {
      return { name: stage.name, status: 'COMPLETADA' };
    }
    if (index === 1) {
      return { name: stage.name, status: 'EN_CURSO' };
    }
    return { name: stage.name, status: 'PENDIENTE' };
  });
}

export async function getJobStatus(jobId: string): Promise<JobStatusResponse> {
  await delay(MOCK_STATUS_DELAY_MS);

  const context = mockJobs.get(jobId);
  const result = context
    ? MOCK_JOB_RESULTS_BY_PROBLEM[context.problemId] ?? MOCK_DEFAULT_JOB_RESULT
    : MOCK_DEFAULT_JOB_RESULT;
  const problemId = context?.problemId ?? 'desconocido';
  const elapsed = context ? Date.now() - context.startedAt : MOCK_PROFILING_MS;

  if (elapsed < MOCK_QUEUED_MS) {
    return {
      jobId,
      problemId,
      status: 'EN_COLA',
      stages: buildStages(result, 'QUEUED'),
    };
  }

  if (elapsed < MOCK_TESTS_MS) {
    return {
      jobId,
      problemId,
      status: 'EN_EJECUCION',
      stages: buildStages(result, 'TESTS'),
    };
  }

  if (elapsed < MOCK_PROFILING_MS) {
    return {
      jobId,
      problemId,
      status: 'EN_EJECUCION',
      stages: buildStages(result, 'PROFILING'),
      tests: result.tests,
    };
  }

  return {
    jobId,
    problemId,
    status: result.status,
    stages: buildStages(result, 'FINAL'),
    tests: result.tests,
  };
}

export async function getBlockAnalysis(
  jobId: string
): Promise<BlockAnalysisResponse> {
  await delay(MOCK_BLOCKS_DELAY_MS);

  const context = mockJobs.get(jobId);

  if (!context || Date.now() - context.startedAt < MOCK_PROFILING_MS) {
    return { jobId, blocks: [] };
  }

  const result = MOCK_JOB_RESULTS_BY_PROBLEM[context.problemId];

  if (
    !result ||
    result.status === 'ERROR' ||
    result.status === 'TIMEOUT' ||
    result.status === 'DESCONOCIDO'
  ) {
    return { jobId, blocks: [] };
  }

  const blocks = MOCK_BLOCK_ANALYSIS_BY_PROBLEM[context.problemId] ?? [];

  return {
    jobId,
    blocks: blocks.map((block) => ({ ...block })),
  };
}

export async function getGrowthReport(
  jobId: string
): Promise<GrowthReportResponse> {
  await delay(MOCK_REPORT_DELAY_MS);

  const context = mockJobs.get(jobId);

  if (!context || Date.now() - context.startedAt < MOCK_PROFILING_MS) {
    return {
      ...MOCK_GROWTH_ERROR_REPORT,
      jobId,
      inconclusiveReason:
        'El reporte todavía no está disponible para este trabajo.',
    };
  }

  const result = MOCK_JOB_RESULTS_BY_PROBLEM[context.problemId];

  if (
    !result ||
    result.status === 'ERROR' ||
    result.status === 'TIMEOUT' ||
    result.status === 'DESCONOCIDO'
  ) {
    return { ...MOCK_GROWTH_ERROR_REPORT, jobId };
  }

  const template =
    MOCK_GROWTH_REPORT_BY_PROBLEM[context.problemId] ?? MOCK_GROWTH_ERROR_REPORT;

  return { ...template, jobId };
}
