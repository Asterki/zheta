import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Spin } from 'antd';
import { TopBar } from './components/TopBar';
import { ProblemStatement } from './components/ProblemStatement';
import { CodeEditorPanel } from './components/CodeEditorPanel';
import { JobStatusPanel } from './components/JobStatusPanel';
import { AnalysisTabs } from './components/AnalysisTabs';
import useDraft from './hooks/useDraft';
import useJobPolling from './hooks/useJobPolling';
import useBlockAnalysis from './hooks/useBlockAnalysis';
import useGrowthReport from './hooks/useGrowthReport';
import { getProblemById } from './data/problemLibrary';
import { listProblems } from './services/problemService';
import type { CodeBlockAnalysis } from './types/analysis';
import type { Problem, ValidationErrorDetail } from './types/problem';
import './App.css';

export const App: React.FC = () => {
  const [problems, setProblems] = useState<Problem[]>([]);
  const [isLoadingProblems, setIsLoadingProblems] = useState<boolean>(true);
  const [problemsError, setProblemsError] = useState<string | null>(null);

  const [selectedProblemId, setSelectedProblemId] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<ValidationErrorDetail[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [jobId, setJobId] = useState<string | null>(null);
  const [blockSelection, setBlockSelection] = useState<{
    jobId: string;
    blockId: string;
  } | null>(null);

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
    return getProblemById(selectedProblemId);
  }, [selectedProblemId]);

  const {
    code,
    updateCode,
    restoreDraft,
    resetDraft,
    hasSavedDraft,
    canRestoreDraft,
  } = useDraft(selectedProblemId ?? '', selectedProblem?.starterCode ?? '');

  const {
    job,
    isLoading: isLoadingJob,
    error: jobError,
    isPolling: isJobPolling,
    refresh: refreshJob,
  } = useJobPolling(jobId);

  const canLoadBlocks =
    job?.status === 'COMPLETADO' || job?.status === 'INCOMPLETO';

  const {
    analysis: blockAnalysis,
    isLoading: isLoadingBlocks,
    error: blockError,
    refresh: refreshBlocks,
  } = useBlockAnalysis(jobId, { enabled: canLoadBlocks });

  const canLoadReport =
    job?.status === 'COMPLETADO' ||
    job?.status === 'INCOMPLETO' ||
    job?.status === 'ERROR' ||
    job?.status === 'TIMEOUT';

  const {
    report,
    isLoading: isLoadingReport,
    error: reportError,
    refresh: refreshReport,
  } = useGrowthReport(jobId, { enabled: canLoadReport });

  const activeBlock = useMemo<CodeBlockAnalysis | null>(() => {
    const blocks = blockAnalysis?.blocks;
    if (!blocks || blocks.length === 0) {
      return null;
    }

    if (blockSelection && blockSelection.jobId === blockAnalysis.jobId) {
      const selected = blocks.find(
        (block) => block.blockId === blockSelection.blockId
      );
      if (selected) {
        return selected;
      }
    }

    return blocks[0];
  }, [blockAnalysis, blockSelection]);

  const activeBlockId = activeBlock?.blockId ?? null;

  const highlightRange = useMemo(
    () =>
      activeBlock
        ? { startLine: activeBlock.startLine, endLine: activeBlock.endLine }
        : null,
    [activeBlock]
  );

  const handleSelectProblem = (id: string) => {
    setSelectedProblemId(id);
    setValidationErrors([]);
    setSubmitError(null);
    setJobId(null);
    setBlockSelection(null);
  };

  const handleSelectBlock = (blockId: string) => {
    if (!blockAnalysis) {
      return;
    }

    setBlockSelection({ jobId: blockAnalysis.jobId, blockId });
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
      data-block-id={activeBlockId ?? ''}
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
            title="No se pudo enviar la solución"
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
            title="Error al cargar problemas"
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
                highlightRange={highlightRange}
                hasSavedDraft={hasSavedDraft}
                canRestoreDraft={canRestoreDraft}
                onRestoreDraft={restoreDraft}
                onDiscardDraft={resetDraft}
              />
            </section>

            <aside className="zheta-app__col zheta-app__col--right">
              <JobStatusPanel
                jobId={jobId}
                job={job}
                isLoading={isLoadingJob}
                error={jobError}
                isPolling={isJobPolling}
                onRefresh={refreshJob}
              />
            </aside>
          </div>

          <section className="zheta-app__bottom-panel">
            <AnalysisTabs
              blocks={blockAnalysis?.blocks ?? []}
              activeBlock={activeBlock}
              onSelectBlock={handleSelectBlock}
              isLoadingBlocks={isLoadingBlocks}
              blockError={blockError}
              hasJob={Boolean(jobId)}
              jobStatus={job?.status ?? null}
              onRefreshBlocks={refreshBlocks}
              report={report}
              isLoadingReport={isLoadingReport}
              reportError={reportError}
              onRefreshReport={refreshReport}
            />
          </section>
        </main>
      )}
    </div>
  );
};

export default App;
