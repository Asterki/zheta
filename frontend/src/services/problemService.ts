/* Lista los problemas y envía la solución (submitSolution). Devuelve el jobId o los errores de validación.*/

import {
  MOCK_PROBLEMS,
  MOCK_SUBMIT_VALIDATION_ERROR,
} from './mockData';
import { registerMockJob } from './jobService';
import type { Problem, SubmitRequest, SubmitResponse } from '../types/problem';

// SUPUESTO PROVISIONAL: mientras B01 no exista, los servicios trabajan con mocks.
const MOCK_LIST_DELAY_MS = 250;
const MOCK_SUBMIT_DELAY_MS = 650;

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, milliseconds);
  });
}

export async function listProblems(): Promise<Problem[]> {
  await delay(MOCK_LIST_DELAY_MS);
  return [...MOCK_PROBLEMS];
}

export async function submitSolution(
  request: SubmitRequest
): Promise<SubmitResponse> {
  await delay(MOCK_SUBMIT_DELAY_MS);

  // SUPUESTO PROVISIONAL: validación simulada para poder probar el flujo de
  // errores de F01. La validación real llegará con B01.
  const hasExpectedSignature = /^\s*def\s+solve\s*\(/m.test(request.code);

  if (!hasExpectedSignature) {
    return MOCK_SUBMIT_VALIDATION_ERROR;
  }

  // SUPUESTO PROVISIONAL: el jobId lo generará B01. Se usa uno distinto por envío
  // para que el polling de F02 se reinicie al enviar una nueva solución.
  const jobId = `job_${Math.random().toString(36).slice(2, 8)}`;
  registerMockJob(jobId, request.problemId);

  return { success: true, jobId };
}
