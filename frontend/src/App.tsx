import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Spin, Typography } from 'antd';
import { TopBar } from './components/TopBar';
import { ProblemStatement } from './components/ProblemStatement';
import { CodeEditorPanel } from './components/CodeEditorPanel';
import useDraft from './hooks/useDraft';
import { listProblems } from './services/problemService';
import type { Problem, ValidationErrorDetail } from './types/problem';
import './App.css';

const { Text } = Typography;

export const App: React.FC = () => {
  const [problems, setProblems] = useState<Problem[]>([]);
  const [isLoadingProblems, setIsLoadingProblems] = useState<boolean>(true);
  const [problemsError, setProblemsError] = useState<string | null>(null);

  const [selectedProblemId, setSelectedProblemId] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<ValidationErrorDetail[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Huecos reservados para futuras entregas (F02 / F03)
  const [jobId, setJobId] = useState<string | null>(null);
  const [selectedBlockId] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    const loadProblems = async () => {
      setIsLoadingProblems(true);
      setProblemsError(null);

      try {
        const data = await listProblems();
        if (!isMounted) return;

        setProblems(data);
        if (data.length > 0) {
          setSelectedProblemId((currentId) => currentId ?? data[0].id);
        }
      } catch (error: unknown) {
        if (!isMounted) return;
        const messageText =
          error instanceof Error
            ? error.message
            : 'No se pudieron cargar los problemas.';
        setProblemsError(messageText);
      } finally {
        if (isMounted) {
          setIsLoadingProblems(false);
        }
      }
    };

    void loadProblems();

    return () => {
      isMounted = false;
    };
  }, []);

  const selectedProblem = useMemo<Problem | null>(() => {
    if (!selectedProblemId) return null;
    return problems.find((item) => item.id === selectedProblemId) ?? null;
  }, [problems, selectedProblemId]);

  const { code, updateCode } = useDraft(
    selectedProblemId ?? '',
    selectedProblem?.starterCode ?? ''
  );

  const handleSelectProblem = (id: string) => {
    setSelectedProblemId(id);
    setValidationErrors([]);
    setSubmitError(null);
    setJobId(null);
  };

  const handleSubmitted = (submittedJobId: string) => {
    setJobId(submittedJobId);
    setSubmitError(null);
  };

  const handleSubmitError = (messageText: string | null) => {
    setJobId(null);
    setSubmitError(messageText);
  };

  const handleResetJob = () => {
    setJobId(null);
  };

  return (
    <div
      className="zheta-app"
      data-job-id={jobId ?? ''}
      data-block-id={selectedBlockId ?? ''}
    >
      <TopBar
        problems={problems}
        selectedProblemId={selectedProblemId}
        onSelectProblem={handleSelectProblem}
        code={code}
        problemId={selectedProblemId}
        onValidationError={setValidationErrors}
        onSubmitted={handleSubmitted}
        onSubmitError={handleSubmitError}
        onResetJob={handleResetJob}
      />

      {submitError && (
        <div className="zheta-app__banner">
          <Alert
            type="error"
            showIcon
            message="No se pudo enviar la solución"
            description={submitError}
            closable
            onClose={() => setSubmitError(null)}
          />
        </div>
      )}

      {isLoadingProblems && (
        <div className="zheta-app__loading">
          <Spin description="Cargando problemas..." />
        </div>
      )}

      {!isLoadingProblems && problemsError && (
        <div className="zheta-app__error">
          <Alert
            type="error"
            showIcon
            message="Error al cargar problemas"
            description={problemsError}
          />
        </div>
      )}

      {!isLoadingProblems && !problemsError && (
        <main className="zheta-app__workspace">
          <div className="zheta-app__three-columns">
            <aside className="zheta-app__col zheta-app__col--left">
              <ProblemStatement problem={selectedProblem} />
            </aside>

            <section className="zheta-app__col zheta-app__col--center">
              <CodeEditorPanel
                problem={selectedProblem}
                code={code}
                onChangeCode={updateCode}
                validationErrors={validationErrors}
              />
            </section>

            <aside className="zheta-app__col zheta-app__col--right">
              <div className="job-summary">
                <h2 className="job-summary__title">Estado del trabajo</h2>

                {jobId ? (
                  <>
                    <div className="job-summary__status">
                      <span className="job-summary__dot" aria-hidden="true" />
                      Enviado
                    </div>
                    <div className="job-summary__job-id">
                      <Text
                        code
                        copyable={{
                          text: jobId,
                          tooltips: ['Copiar jobId', 'Copiado'],
                        }}
                      >
                        {jobId}
                      </Text>
                    </div>
                    <p className="job-summary__hint">
                      El detalle de pruebas y etapas aparecerá aquí.
                    </p>
                  </>
                ) : (
                  <p className="job-summary__hint">
                    Envía una solución para generar un trabajo de análisis.
                  </p>
                )}
              </div>
            </aside>
          </div>

          <section className="zheta-app__bottom-panel">
            <div className="zheta-app__bottom-empty">
              <span className="zheta-app__bottom-title">Análisis</span>
              <Text type="secondary">
                El análisis por bloques, las gráficas y el reporte aparecerán
                aquí cuando el trabajo termine.
              </Text>
            </div>
          </section>
        </main>
      )}
    </div>
  );
};

export default App;
