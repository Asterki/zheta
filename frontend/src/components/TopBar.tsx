// Ruta: frontend/src/components/TopBar.tsx
/*logo ζ Zheta, Select de antd para cambiar de problema y el botón Enviar, con estados de carga y deshabilitado
mientras envía.*/

import React, { useState } from 'react';
import { App as AntdApp, Button, Select } from 'antd';
import { FiCode, FiSearch, FiSend } from 'react-icons/fi';
import { FREE_FORM_PROBLEM_ID } from '../data/problemLibrary';
import { ApiError } from '../services/apiClient';
import { submitSolution } from '../services/problemService';
import type { Problem, ValidationErrorDetail } from '../types/problem';

export interface TopBarProps {
  problems: Problem[];
  selectedProblemId: string | null;
  onSelectProblem: (id: string) => void;
  code: string;
  problemId: string | null;
  onValidationError?: (errors: ValidationErrorDetail[]) => void;
  onSubmitted?: (jobId: string) => void;
  onSubmitError?: (messageText: string | null) => void;
  onResetJob?: () => void;
}

function describeSubmitError(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.kind) {
      case 'RED':
        return 'No se pudo conectar con el servidor. Revisa tu conexión.';
      case 'TIMEOUT':
        return 'El servidor tardó demasiado en responder. Intenta de nuevo.';
      case 'HTTP':
        return `El servidor respondió con un error${error.status ? ` (${error.status})` : ''}.`;
      case 'RESPUESTA_INVALIDA':
        return 'La respuesta del servidor no tiene el formato esperado.';
    }
  }

  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return 'Ocurrió un error inesperado al enviar la solución.';
}

export const TopBar: React.FC<TopBarProps> = ({
  problems,
  selectedProblemId,
  onSelectProblem,
  code,
  problemId,
  onValidationError,
  onSubmitted,
  onSubmitError,
  onResetJob,
}) => {
  const { message } = AntdApp.useApp();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const hasValidSelection = Boolean(problemId) && code.trim().length > 0;
  const selectorOptions = [
    {
      label: `Biblioteca de ejercicios (${problems.length})`,
      options: problems.map((problem) => ({
        value: problem.id,
        label: problem.difficulty
          ? `${problem.title} · ${problem.difficulty}`
          : problem.title,
      })),
    },
    {
      label: 'Modo libre',
      options: [
        {
          value: FREE_FORM_PROBLEM_ID,
          label: 'Código libre · sin firma obligatoria',
        },
      ],
    },
  ];

  const handleProblemChange = (value: string) => {
    onValidationError?.([]);
    onResetJob?.();
    onSelectProblem(value);
  };

  const handleSubmit = async () => {
    if (!problemId || code.trim().length === 0) {
      message.warning('Selecciona un ejercicio o el modo libre y escribe código antes de enviar.');
      return;
    }

    setIsSubmitting(true);
    onValidationError?.([]);
    onSubmitError?.(null);
    onResetJob?.();

    try {
      const response = await submitSolution({ problemId, code });

      if (response.success) {
        onSubmitted?.(response.jobId);
        message.success(`Solución enviada. Trabajo: ${response.jobId}`);
        return;
      }

      onValidationError?.(response.validationErrors);
    } catch (error: unknown) {
      const errorMessage = describeSubmitError(error);
      onSubmitError?.(errorMessage);
      message.error(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <header className="top-bar">
      <div className="top-bar__brand">
        <span className="top-bar__logo" aria-hidden="true">
          ζ
        </span>
        <span className="top-bar__brand-name">Zheta</span>
      </div>

      <div className="top-bar__selector">
        <FiCode className="top-bar__selector-icon" aria-hidden="true" />
        <span className="top-bar__selector-label">Ejercicio:</span>
        <Select<string>
          showSearch
          placeholder="Elige un ejercicio o código libre"
          value={selectedProblemId ?? undefined}
          onChange={handleProblemChange}
          optionFilterProp="label"
          suffix={<FiSearch aria-hidden="true" />}
          options={selectorOptions}
          popupMatchSelectWidth={false}
          variant="borderless"
          className="top-bar__select"
        />
      </div>

      <div className="top-bar__actions">
        <Button
          type="primary"
          icon={<FiSend aria-hidden="true" />}
          loading={isSubmitting}
          disabled={isSubmitting || !hasValidSelection}
          onClick={handleSubmit}
          className="top-bar__submit-btn"
        >
          Enviar
        </Button>
      </div>
    </header>
  );
};

export default TopBar;
