/* Sugerencias de la IA con la etiqueta “Sugerencia de IA, no conclusión matemática” y
 un estado “IA no disponible”.*/

import React from 'react';
import { Alert } from 'antd';
import { ProvenanceBadge } from './ProvenanceBadge';
import { ReportTabContainer } from './ReportTabContainer';
import type { GrowthReportResponse } from '../types/reports';
import type { ReportTabProps } from '../types/reportTab';

function AiAssistantView({
  report,
}: {
  report: GrowthReportResponse;
}): React.ReactElement {
  if (report.aiStatus === 'NO_DISPONIBLE') {
    return (
      <Alert
        type="info"
        showIcon
        title="IA no disponible"
        description="El reporte y las gráficas siguen disponibles sin la IA. No hay sugerencias para mostrar."
      />
    );
  }

  if (report.aiStatus === 'ERROR') {
    return (
      <Alert
        type="warning"
        showIcon
        title="La IA no pudo generar sugerencias"
        description="El error de la IA no afecta al reporte de complejidad ni a las gráficas."
      />
    );
  }

  if (report.aiSuggestions.length === 0) {
    return (
      <Alert
        type="info"
        showIcon
        title="Sin sugerencias"
        description="La IA está disponible, pero no generó sugerencias para este trabajo."
      />
    );
  }

  return (
    <div className="ai-assistant">
      <Alert
        type="info"
        showIcon
        title="Sugerencias de IA"
        description="Son propuestas de mejora, no conclusiones matemáticas. El reporte de complejidad se calcula por separado."
      />

      <div className="ai-assistant__list">
        {report.aiSuggestions.map((suggestion) => (
          <article key={suggestion.id} className="ai-suggestion">
            <div className="ai-suggestion__header">
              <h3>{suggestion.title}</h3>
              <ProvenanceBadge provenance={suggestion.provenance} />
            </div>

            <p className="ai-suggestion__disclaimer">
              Sugerencia de IA, no conclusión matemática.
            </p>

            {suggestion.targetLines && (
              <p className="ai-suggestion__target">
                Líneas {suggestion.targetLines.startLine} a{' '}
                {suggestion.targetLines.endLine}
              </p>
            )}

            <p className="ai-suggestion__explanation">
              {suggestion.explanation}
            </p>

            {suggestion.suggestedCode && (
              <pre className="ai-suggestion__code">
                <code>{suggestion.suggestedCode}</code>
              </pre>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}

export const AiAssistantTab: React.FC<ReportTabProps> = (props) => (
  <ReportTabContainer {...props} loadingLabel="Cargando sugerencias…">
    {(report) => <AiAssistantView report={report} />}
  </ReportTabContainer>
);

export default AiAssistantTab;
