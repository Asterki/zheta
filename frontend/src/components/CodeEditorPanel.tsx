/* Envuelve a Monaco con números de línea. Guarda el borrador con useDraft, resalta el rango del bloque
seleccionado y muestra la alerta roja inferior con las validaciones de envío.*/

import React, { useEffect, useRef } from 'react';
import Editor, { type BeforeMount, type OnMount } from '@monaco-editor/react';
import { Button, Typography } from 'antd';
import {
  FiAlertTriangle,
  FiCheck,
  FiRotateCcw,
  FiTrash2,
} from 'react-icons/fi';
import type { Problem, ValidationErrorDetail } from '../types/problem';

const { Text } = Typography;

type MonacoEditor = Parameters<OnMount>[0];

export interface EditorHighlightRange {
  startLine: number;
  endLine: number;
}

const MONACO_THEME = 'zheta-dark';

const configureMonacoTheme: BeforeMount = (monaco) => {
  monaco.editor.defineTheme(MONACO_THEME, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: '7aa2ff' },
      { token: 'string', foreground: '9ece6a' },
      { token: 'number', foreground: 'e0af68' },
      { token: 'comment', foreground: '6b7280' },
      { token: 'identifier', foreground: 'e6edf3' },
    ],
    colors: {
      'editor.background': '#15161a',
      'editor.foreground': '#e6edf3',
      'editorLineNumber.foreground': '#4b5059',
      'editorLineNumber.activeForeground': '#9aa0a6',
      'editor.lineHighlightBackground': '#1b1e24',
      'editor.selectionBackground': '#1f3a5f',
      'editor.inactiveSelectionBackground': '#1a2b45',
      'editorCursor.foreground': '#4c8dff',
      'editorIndentGuide.background1': '#24272e',
    },
  });
};

export interface CodeEditorPanelProps {
  problem: Problem | null;
  code: string;
  onChangeCode: (value: string) => void;
  validationErrors?: ValidationErrorDetail[];
  highlightRange?: EditorHighlightRange | null;
  hasSavedDraft?: boolean;
  canRestoreDraft?: boolean;
  onRestoreDraft?: () => void;
  onDiscardDraft?: () => void;
}

function formatValidationError(error: ValidationErrorDetail): string {
  const linePrefix = error.line ? `Línea ${error.line}: ` : '';
  return `${linePrefix}${error.message}`;
}

function applyHighlight(
  editor: MonacoEditor,
  range: EditorHighlightRange | null,
  decorationIds: string[]
): string[] {
  if (!range) {
    return editor.deltaDecorations(decorationIds, []);
  }

  const nextDecorations = editor.deltaDecorations(decorationIds, [
    {
      range: {
        startLineNumber: range.startLine,
        startColumn: 1,
        endLineNumber: range.endLine,
        endColumn: 1,
      },
      options: {
        isWholeLine: true,
        className: 'code-editor-panel__highlight',
        linesDecorationsClassName: 'code-editor-panel__highlight-gutter',
        zIndex: 1,
      },
    },
  ]);

  editor.revealLineInCenterIfOutsideViewport(range.startLine);

  return nextDecorations;
}

export const CodeEditorPanel: React.FC<CodeEditorPanelProps> = ({
  problem,
  code,
  onChangeCode,
  validationErrors = [],
  highlightRange = null,
  hasSavedDraft = false,
  canRestoreDraft = false,
  onRestoreDraft,
  onDiscardDraft,
}) => {
  const editorRef = useRef<MonacoEditor | null>(null);
  const decorationIdsRef = useRef<string[]>([]);

  const handleEditorChange = (value: string | undefined) => {
    onChangeCode(value ?? '');
  };

  const handleEditorMount: OnMount = (editor) => {
    editorRef.current = editor;
    decorationIdsRef.current = applyHighlight(
      editor,
      highlightRange,
      decorationIdsRef.current
    );
  };

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) {
      return;
    }

    decorationIdsRef.current = applyHighlight(
      editor,
      highlightRange,
      decorationIdsRef.current
    );
  }, [highlightRange]);

  if (!problem) {
    return (
      <section
        className="code-editor-panel code-editor-panel--empty"
        aria-label="Editor de código"
      >
        <Text type="secondary">
          Selecciona un problema para escribir tu solución.
        </Text>
      </section>
    );
  }

  const hasValidationErrors = validationErrors.length > 0;

  return (
    <section className="code-editor-panel" aria-label="Editor de código">
      <div className="code-editor-panel__header">
        <span className="code-editor-panel__filename">
          {problem.isFreeForm ? 'libre.py' : 'solution.py'}
        </span>

        <div className="code-editor-panel__draft-actions">
          {canRestoreDraft ? (
            <>
              <span className="code-editor-panel__draft-note">
                Hay un borrador guardado
              </span>
              <Button
                type="text"
                size="small"
                icon={<FiRotateCcw aria-hidden="true" />}
                className="code-editor-panel__restore-btn"
                onClick={onRestoreDraft}
              >
                Restaurar
              </Button>
              <Button
                type="text"
                size="small"
                icon={<FiTrash2 aria-hidden="true" />}
                className="code-editor-panel__discard-btn"
                onClick={onDiscardDraft}
              >
                Descartar
              </Button>
            </>
          ) : hasSavedDraft ? (
            <span className="code-editor-panel__draft">
              <FiCheck aria-hidden="true" />
              Borrador guardado
            </span>
          ) : (
            <span className="code-editor-panel__draft code-editor-panel__draft--empty">
              Código inicial
            </span>
          )}
        </div>
      </div>

      <div className="code-editor-panel__editor-wrapper">
        <Editor
          height="100%"
          language="python"
          theme={MONACO_THEME}
          value={code}
          beforeMount={configureMonacoTheme}
          onMount={handleEditorMount}
          onChange={handleEditorChange}
          loading={
            <div className="code-editor-panel__loading">
              Cargando editor…
            </div>
          }
          options={{
            lineNumbers: 'on',
            minimap: { enabled: false },
            automaticLayout: true,
            scrollBeyondLastLine: false,
            fontFamily:
              "'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
            fontSize: 14,
            lineHeight: 22,
            tabSize: 4,
            padding: { top: 16, bottom: 16 },
            renderLineHighlight: 'line',
            glyphMargin: false,
            folding: false,
            lineNumbersMinChars: 3,
          }}
        />
      </div>

      {hasValidationErrors && (
        <div className="code-editor-panel__errors" role="alert">
          <FiAlertTriangle
            className="code-editor-panel__errors-icon"
            aria-hidden="true"
          />
          <div className="code-editor-panel__error-content">
            <span className="code-editor-panel__error-title">
              Error de validación:
            </span>
            {validationErrors.length === 1 ? (
              <span>{formatValidationError(validationErrors[0])}</span>
            ) : (
              <ul className="code-editor-panel__error-list">
                {validationErrors.map((error, index) => (
                  <li key={`${index}-${error.code ?? error.message}`}>
                    {formatValidationError(error)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

export default CodeEditorPanel;
