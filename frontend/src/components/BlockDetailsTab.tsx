/* Lista de bloques y detalle del seleccionado, con métricas, unidades, tiempo inclusivo y exclusivo sin
 sumarse, la derivación y su insignia de procedencia.*/

import React from 'react';
import { Alert, Button, Collapse, Spin } from 'antd';
import { FiRefreshCw } from 'react-icons/fi';
import { LatexFormula } from './LatexFormula';
import { ProvenanceBadge } from './ProvenanceBadge';
import { formatLineRange, formatMetricValue } from '../utils/format';
import type { CodeBlockAnalysis, MetricWithUnit } from '../types/analysis';
import type { JobStatus } from '../types/job';
import type { GrowthReportResponse } from '../types/reports';

export interface BlockDetailsTabProps {
  blocks: CodeBlockAnalysis[];
  activeBlock: CodeBlockAnalysis | null;
  onSelectBlock: (blockId: string) => void;
  isLoading: boolean;
  error: string | null;
  hasJob: boolean;
  jobStatus: JobStatus | null;
  onRefresh: () => void;
  report: GrowthReportResponse | null;
}

interface MetricDefinition {
  key: string;
  label: string;
  metric?: MetricWithUnit;
}

function isActiveStatus(status: JobStatus | null): boolean {
  return status === 'EN_COLA' || status === 'EN_EJECUCION';
}

function EmptyState({ children }: { children: React.ReactNode }): React.ReactElement {
  return <p className="block-details__empty">{children}</p>;
}

export const BlockDetailsTab: React.FC<BlockDetailsTabProps> = ({
  blocks,
  activeBlock,
  onSelectBlock,
  isLoading,
  error,
  hasJob,
  jobStatus,
  onRefresh,
  report,
}) => {
  if (isLoading) {
    return (
      <div className="block-details__loading">
        <Spin size="small" />
        <span>Cargando bloques…</span>
      </div>
    );
  }

  if (error) {
    return (
      <Alert
        type="error"
        showIcon
        title="No se pudo cargar el análisis por bloques"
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
      <EmptyState>
        Envía una solución y espera a que termine el análisis para ver sus
        bloques.
      </EmptyState>
    );
  }

  if (!jobStatus) {
    return (
      <EmptyState>Consultando el estado del trabajo…</EmptyState>
    );
  }

  if (isActiveStatus(jobStatus)) {
    return (
      <EmptyState>
        El análisis por bloques estará disponible cuando el trabajo termine.
      </EmptyState>
    );
  }

  if (jobStatus === 'DESCONOCIDO') {
    return (
      <EmptyState>
        El estado del trabajo no es compatible; no se muestran bloques ni
        derivaciones.
      </EmptyState>
    );
  }

  if (jobStatus === 'ERROR' || jobStatus === 'TIMEOUT') {
    return (
      <EmptyState>
        El trabajo terminó sin análisis por bloques. Revisa el estado del
        trabajo para más detalles.
      </EmptyState>
    );
  }

  if (blocks.length === 0) {
    return (
      <EmptyState>
        No hay bloques disponibles para este trabajo.
      </EmptyState>
    );
  }

  const selectedBlock = activeBlock ?? blocks[0];
  const derivation = selectedBlock.derivation;
  const complexity = selectedBlock.complexity;
  const widestBlock = blocks.reduce((widest, block) => {
    const widestSize = widest.endLine - widest.startLine;
    const blockSize = block.endLine - block.startLine;
    return blockSize > widestSize ? block : widest;
  }, blocks[0]);

  const wholeTime = report?.timeComplexity
    ? `${report.timeComplexity.best} / ${report.timeComplexity.worst}`
    : report?.selectedComplexityFamily ??
      widestBlock.derivation?.asymptoticClass ??
      'Sin dato';
  const wholeSpace =
    report?.spaceComplexity ??
    widestBlock.complexity?.space ??
    'Sin dato';
  const wholeInputs =
    report?.inputDimensions?.map((input) => `${input.symbol} = ${input.representation}`).join(' · ') ??
    report?.inputFamily ??
    widestBlock.complexity?.inputs.map((input) => `${input.symbol}: ${input.description}`).join(' · ') ??
    'Sin entrada declarada';
  const wholeOperation =
    report?.dominantOperation ??
    widestBlock.complexity?.dominantOperation ??
    widestBlock.derivation?.assumptions[0] ??
    'Sin operación dominante';
  const metrics: MetricDefinition[] = [
    {
      key: 'iterations',
      label: 'Operaciones',
      metric: selectedBlock.iterations,
    },
    {
      key: 'inclusive-time',
      label: 'Tiempo inclusivo',
      metric: selectedBlock.inclusiveTime,
    },
    {
      key: 'exclusive-time',
      label: 'Tiempo exclusivo',
      metric: selectedBlock.exclusiveTime,
    },
    {
      key: 'memory-peak',
      label: 'Memoria pico',
      metric: selectedBlock.memoryPeak,
    },
  ];

  return (
    <div className="block-details">
      <section className="whole-code-analysis" aria-label="Análisis del código completo">
        <div className="whole-code-analysis__heading-row">
          <h3 className="block-details__heading">
            Código completo <span>· {blocks.length} bloques analizados</span>
          </h3>
          <span className="whole-code-analysis__lines">
            {formatLineRange(
              Math.min(...blocks.map((block) => block.startLine)),
              Math.max(...blocks.map((block) => block.endLine))
            )}
          </span>
        </div>

        <div className="whole-code-analysis__grid">
          <div className="whole-code-analysis__item">
            <span>Complejidad temporal</span>
            <strong>{wholeTime}</strong>
          </div>
          <div className="whole-code-analysis__item">
            <span>Espacio auxiliar</span>
            <strong>{wholeSpace}</strong>
          </div>
          <div className="whole-code-analysis__item">
            <span>Entrada</span>
            <strong>{wholeInputs}</strong>
          </div>
          <div className="whole-code-analysis__item">
            <span>Operación dominante</span>
            <strong>{wholeOperation}</strong>
          </div>
        </div>
      </section>

      <div className="block-details__list" role="group" aria-label="Bloques analizados">
        {blocks.map((block) => {
          const isSelected = block.blockId === selectedBlock.blockId;

          return (
            <button
              key={block.blockId}
              type="button"
              className={[
                'block-details__block',
                isSelected ? 'block-details__block--selected' : '',
                block.isCompatible ? '' : 'block-details__block--incompatible',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => onSelectBlock(block.blockId)}
              aria-pressed={isSelected}
              aria-label={`${block.label}, ${formatLineRange(block.startLine, block.endLine)}`}
            >
              <span className="block-details__block-label">{block.label}</span>
              <span className="block-details__block-line">
                {formatLineRange(block.startLine, block.endLine)}
              </span>
              {!block.isCompatible && (
                <span className="block-details__block-warning">Sin datos</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="block-details__content">
        <section className="block-details__panel">
          <h3 className="block-details__heading">
            Bloque seleccionado:{' '}
            <span>{selectedBlock.label}</span>
          </h3>
          <p className="block-details__line-range">
            {formatLineRange(selectedBlock.startLine, selectedBlock.endLine)}
          </p>

          {!selectedBlock.isCompatible ? (
            <Alert
              type="warning"
              showIcon
              title="Bloque sin datos compatibles"
              description={
                selectedBlock.incompatibilityReason ??
                'No hay métricas ni derivación disponibles para este bloque.'
              }
            />
          ) : (
            <>
              <div className="block-details__metric-grid">
                {metrics.map(({ key, label, metric }) => (
                  <div key={key} className="block-metric">
                    <span className="block-metric__label">{label}</span>
                    <div className="block-metric__value-row">
                      <span
                        className={[
                          'block-metric__value',
                          metric?.value === null || metric === undefined
                            ? 'block-metric__value--empty'
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        {metric ? formatMetricValue(metric) : 'Sin dato'}
                      </span>
                      {metric && (
                        <ProvenanceBadge provenance={metric.provenance} />
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <p className="block-details__note">
                El tiempo inclusivo y el exclusivo se muestran por separado; no
                se suman.
              </p>

              {selectedBlock.source && (
                <div className="block-details__source">
                  <span className="block-details__subheading">Código del bloque</span>
                  <pre>
                    <code>{selectedBlock.source}</code>
                  </pre>
                </div>
              )}

              {complexity && (
                <div className="block-complexity">
                  <span className="block-details__subheading">Complejidad del bloque</span>
                  <div className="block-complexity__grid">
                    <div className="block-complexity__item">
                      <span>Mejor caso</span>
                      <strong>{complexity.timeBest}</strong>
                    </div>
                    <div className="block-complexity__item">
                      <span>Peor caso</span>
                      <strong>{complexity.timeWorst}</strong>
                    </div>
                    {complexity.timeAverage && (
                      <div className="block-complexity__item">
                        <span>Caso promedio</span>
                        <strong>{complexity.timeAverage}</strong>
                      </div>
                    )}
                    <div className="block-complexity__item">
                      <span>Espacio</span>
                      <strong>{complexity.space}</strong>
                    </div>
                  </div>

                  <p className="block-complexity__operation">
                    Operación dominante: <strong>{complexity.dominantOperation}</strong>
                  </p>

                  <div className="block-complexity__inputs">
                    <span className="block-details__subheading">Entradas consideradas</span>
                    <ul>
                      {complexity.inputs.map((input) => (
                        <li key={input.symbol}>
                          <code>{input.symbol}</code>
                          <span>{input.description}</span>
                          <em>{input.representation}</em>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        <section className="block-details__panel">
          <div className="block-details__heading-row">
            <h3 className="block-details__heading">Derivación</h3>
            {derivation && (
              <ProvenanceBadge provenance={derivation.provenance} />
            )}
          </div>

          {derivation ? (
            <>
              <div className="block-derivation__formulas">
                <LatexFormula latex={derivation.expressionLatex} />
                <span className="block-derivation__arrow" aria-hidden="true">
                  →
                </span>
                <LatexFormula latex={derivation.simplifiedLatex} />
              </div>

              <p className="block-derivation__class">
                Clase asintótica: <strong>{derivation.asymptoticClass}</strong>
              </p>

              {(derivation.assumptions.length > 0 ||
                derivation.limitations.length > 0) && (
                <Collapse
                  ghost
                  size="small"
                  className="block-derivation__notes"
                  items={[
                    {
                      key: 'notes',
                      label: 'Supuestos y limitaciones',
                      children: (
                        <div className="block-derivation__note-lists">
                          {derivation.assumptions.length > 0 && (
                            <div>
                              <h4>Supuestos</h4>
                              <ul>
                                {derivation.assumptions.map((assumption) => (
                                  <li key={assumption}>{assumption}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {derivation.limitations.length > 0 && (
                            <div>
                              <h4>Limitaciones</h4>
                              <ul>
                                {derivation.limitations.map((limitation) => (
                                  <li key={limitation}>{limitation}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      ),
                    },
                  ]}
                />
              )}
            </>
          ) : (
            <p className="block-details__empty">
              Sin derivación disponible para este bloque.
            </p>
          )}
        </section>
      </div>
    </div>
  );
};

export default BlockDetailsTab;
