/* Estado general, jobId copiable, etapas con su propio indicador y las insignias de pruebas. Muestra por
 separado “análisis incompleto” y “solución incorrecta”, y la lista expandible de casos de prueba.*/

import React from 'react';
import { Alert, Button, Collapse, Spin, Typography } from 'antd';
import {
  FiCheckCircle,
  FiCircle,
  FiHelpCircle,
  FiLoader,
  FiMinusCircle,
  FiRefreshCw,
  FiXCircle,
} from 'react-icons/fi';
import {
  JOB_STATUS_LABELS,
  STAGE_NAME_LABELS,
  STAGE_STATUS_LABELS,
  TEST_CASE_STATUS_LABELS,
  TEST_VERDICT_LABELS,
} from '../utils/constants';
import type {
  JobStatus,
  JobStatusResponse,
  StageState,
  TestCaseResult,
} from '../types/job';

const { Text } = Typography;

export interface JobStatusPanelProps {
  jobId: string | null;
  job: JobStatusResponse | null;
  isLoading: boolean;
  error: string | null;
  isPolling: boolean;
  onRefresh: () => void;
}

type StatusTone =
  | 'queued'
  | 'running'
  | 'success'
  | 'error'
  | 'warning'
  | 'unknown';

function getStatusTone(status: JobStatus): StatusTone {
  switch (status) {
    case 'EN_COLA':
      return 'queued';
    case 'EN_EJECUCION':
      return 'running';
    case 'COMPLETADO':
      return 'success';
    case 'ERROR':
      return 'error';
    case 'INCOMPLETO':
    case 'TIMEOUT':
      return 'warning';
    case 'DESCONOCIDO':
      return 'unknown';
  }
}

function StageStatusIcon({
  status,
}: {
  status: StageState['status'];
}): React.ReactElement {
  switch (status) {
    case 'COMPLETADA':
      return (
        <FiCheckCircle
          className="job-status__stage-icon job-status__stage-icon--completed"
          aria-hidden="true"
        />
      );
    case 'EN_CURSO':
      return (
        <FiLoader
          className="job-status__stage-icon job-status__stage-icon--running"
          aria-hidden="true"
        />
      );
    case 'FALLIDA':
      return (
        <FiXCircle
          className="job-status__stage-icon job-status__stage-icon--failed"
          aria-hidden="true"
        />
      );
    case 'OMITIDA':
      return (
        <FiMinusCircle
          className="job-status__stage-icon job-status__stage-icon--skipped"
          aria-hidden="true"
        />
      );
    case 'DESCONOCIDO':
      return (
        <FiHelpCircle
          className="job-status__stage-icon job-status__stage-icon--unknown"
          aria-hidden="true"
        />
      );
    case 'PENDIENTE':
      return (
        <FiCircle
          className="job-status__stage-icon job-status__stage-icon--pending"
          aria-hidden="true"
        />
      );
  }
}

type CaseTone = 'ok' | 'failed' | 'timeout' | 'exception' | 'unknown';

function getCaseTone(status: TestCaseResult['status']): CaseTone {
  switch (status) {
    case 'OK':
      return 'ok';
    case 'FALLO':
      return 'failed';
    case 'TIMEOUT':
      return 'timeout';
    case 'EXCEPCION':
      return 'exception';
    case 'DESCONOCIDO':
      return 'unknown';
  }
}

function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function JobCaseItem({
  testCase,
  index,
}: {
  testCase: TestCaseResult;
  index: number;
}): React.ReactElement {
  const tone = getCaseTone(testCase.status);

  return (
    <li className="job-status__case">
      <div className="job-status__case-header">
        <span className="job-status__case-id">Caso {index + 1}</span>
        <span className={`job-status__case-status job-status__case-status--${tone}`}>
          {TEST_CASE_STATUS_LABELS[testCase.status]}
          {testCase.rawStatus && ` (${testCase.rawStatus})`}
        </span>
      </div>

      {testCase.inputPreview && (
        <div className="job-status__case-row">
          <span>Entrada: </span>
          <code>{testCase.inputPreview}</code>
        </div>
      )}

      {testCase.expectedOutput && (
        <div className="job-status__case-row">
          <span>Esperado: </span>
          <code>{testCase.expectedOutput}</code>
        </div>
      )}

      {testCase.actualOutput && (
        <div className="job-status__case-row">
          <span>Obtenido: </span>
          <code>{testCase.actualOutput}</code>
        </div>
      )}

      {testCase.executionTimeMs !== undefined && (
        <div className="job-status__case-row">
          Tiempo: {testCase.executionTimeMs} ms
        </div>
      )}

      {testCase.errorMessage && (
        <div className="job-status__case-error">{testCase.errorMessage}</div>
      )}
    </li>
  );
}

export const JobStatusPanel: React.FC<JobStatusPanelProps> = ({
  jobId,
  job,
  isLoading,
  error,
  isPolling,
  onRefresh,
}) => {
  const statusTone = job ? getStatusTone(job.status) : 'queued';
  const tests = job?.tests;

  const hasFailedAnalysisStage = Boolean(
    job?.stages.some(
      (stage) =>
        stage.name !== 'PRUEBAS' &&
        (stage.status === 'FALLIDA' || stage.status === 'OMITIDA')
    )
  );

  const isSolutionIncorrect =
    job?.status !== 'DESCONOCIDO' && tests?.verdict === 'INCORRECTA';
  const isAnalysisIncomplete = Boolean(
    job &&
      job.status !== 'DESCONOCIDO' &&
      (job.status === 'INCOMPLETO' ||
        (tests?.verdict === 'APROBADA' && hasFailedAnalysisStage))
  );

  const failedStageMessage = job?.stages.find(
    (stage) => stage.status === 'FALLIDA' && stage.errorMessage
  )?.errorMessage;

  return (
    <div className="job-status">
      <div className="job-status__header">
        <h2 className="job-status__title">Estado del trabajo</h2>
        <Button
          type="text"
          size="small"
          icon={<FiRefreshCw aria-hidden="true" />}
          onClick={onRefresh}
          loading={isLoading && !job}
          disabled={!jobId}
          aria-label="Actualizar estado del trabajo"
          className="job-status__refresh"
        />
      </div>

      {!jobId && (
        <p className="job-status__hint">
          Envía una solución para generar un trabajo de análisis.
        </p>
      )}

      {jobId && !job && !error && (
        <div className="job-status__loading">
          <Spin size="small" />
          <span>Consultando estado…</span>
        </div>
      )}

      {jobId && !job && error && (
        <Alert
          type="error"
          showIcon
          title="No se pudo consultar el estado"
          description={error}
          action={
            <Button size="small" onClick={onRefresh}>
              Reintentar
            </Button>
          }
        />
      )}

      {job && (
        <>
          {error && (
            <Alert
              type="warning"
              showIcon
              title="No se pudo actualizar el estado"
              description={error}
              action={
                <Button size="small" onClick={onRefresh}>
                  Reintentar
                </Button>
              }
            />
          )}

          <div
            className={`job-status__status job-status__status--${statusTone}`}
            aria-live="polite"
          >
            <span
              className={`job-status__dot job-status__dot--${statusTone}`}
              aria-hidden="true"
            />
            <span>{JOB_STATUS_LABELS[job.status]}</span>
          </div>

          {job.status === 'DESCONOCIDO' && job.rawStatus && (
            <p className="job-status__hint">
              Valor reportado por el backend: {job.rawStatus}
            </p>
          )}

          <div className="job-status__job-id">
            <Text
              code
              copyable={{
                text: job.jobId,
                tooltips: ['Copiar jobId', 'Copiado'],
              }}
            >
              {job.jobId}
            </Text>
          </div>

          <ul className="job-status__stages">
            {job.stages.map((stage) => (
              <li
                key={stage.name}
                className="job-status__stage"
                aria-label={`${STAGE_NAME_LABELS[stage.name]}: ${STAGE_STATUS_LABELS[stage.status]}`}
              >
                <StageStatusIcon status={stage.status} />
                <span className="job-status__stage-name">
                  {STAGE_NAME_LABELS[stage.name]}
                  {stage.status === 'DESCONOCIDO' && stage.rawStatus && (
                    <span className="job-status__raw">
                      {' '}
                      ({stage.rawStatus})
                    </span>
                  )}
                </span>
                {stage.errorMessage && stage.status !== 'COMPLETADA' && (
                  <span className="job-status__stage-error">
                    {stage.errorMessage}
                  </span>
                )}
              </li>
            ))}
          </ul>

          {isSolutionIncorrect && (
            <Alert
              type="error"
              showIcon
              title="Solución incorrecta"
              description="Las pruebas encontraron al menos un caso que no pasó."
            />
          )}

          {isAnalysisIncomplete && (
            <Alert
              type="warning"
              showIcon
              title="Análisis incompleto"
              description={
                failedStageMessage ??
                'Las pruebas terminaron, pero el profiling o el modelado no se completaron.'
              }
            />
          )}

          {job.status === 'ERROR' && (
            <Alert
              type="error"
              showIcon
              title="El trabajo terminó con error"
              description={
                failedStageMessage ??
                'El backend no pudo completar la ejecución del trabajo.'
              }
            />
          )}

          {job.status === 'TIMEOUT' && (
            <Alert
              type="warning"
              showIcon
              title="Tiempo de ejecución excedido"
              description="El trabajo superó el tiempo máximo permitido."
            />
          )}

          {job.status === 'DESCONOCIDO' && (
            <Alert
              type="info"
              showIcon
              title="Estado no compatible"
              description="Esta versión del frontend no reconoce el estado reportado; no se generan conclusiones."
            />
          )}

          {tests ? (
            <div className="job-status__section">
              <h3 className="job-status__section-title">Pruebas</h3>

              <div className="job-status__badges">
                <span className="job-status__badge job-status__badge--ok">
                  {pluralize(tests.ok, 'ok', 'ok')}
                </span>
                <span className="job-status__badge job-status__badge--failed">
                  {pluralize(tests.failed, 'fallo', 'fallos')}
                </span>
                <span className="job-status__badge job-status__badge--timeout">
                  {pluralize(tests.timeout, 'timeout', 'timeouts')}
                </span>
                <span className="job-status__badge job-status__badge--exception">
                  {pluralize(tests.exceptions, 'excep.', 'excep.')}
                </span>
              </div>

              <p className="job-status__verdict">
                Veredicto: <strong>{TEST_VERDICT_LABELS[tests.verdict]}</strong>
                {tests.verdict === 'DESCONOCIDO' && tests.rawVerdict && (
                  <span className="job-status__raw"> ({tests.rawVerdict})</span>
                )}
              </p>

              {tests.cases && tests.cases.length > 0 && (
                <Collapse
                  ghost
                  size="small"
                  className="job-status__cases"
                  items={[
                    {
                      key: 'test-cases',
                      label: `Ver casos de prueba (${tests.cases.length})`,
                      children: (
                        <ul className="job-status__case-list">
                          {tests.cases.map((testCase, index) => (
                            <JobCaseItem
                              key={testCase.id}
                              testCase={testCase}
                              index={index}
                            />
                          ))}
                        </ul>
                      ),
                    },
                  ]}
                />
              )}
            </div>
          ) : (
            <p className="job-status__hint">
              {job.status === 'EN_COLA' || job.status === 'EN_EJECUCION'
                ? 'Todavía no hay resultados de pruebas.'
                : 'El trabajo terminó sin resultados de pruebas.'}
            </p>
          )}

          <p className="job-status__footer">
            {isPolling
              ? 'Actualizando automáticamente…'
              : 'Sin más consultas automáticas.'}
          </p>
        </>
      )}
    </div>
  );
};

export default JobStatusPanel;
