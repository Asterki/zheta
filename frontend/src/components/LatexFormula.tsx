/* Renderiza expresiones LaTeX con KaTeX y sanitiza el HTML resultante. */

import React, { useMemo } from 'react';
import DOMPurify from 'dompurify';
import { renderToString } from 'katex';
import 'katex/dist/katex.min.css';

export interface LatexFormulaProps {
  latex: string;
  displayMode?: boolean;
  className?: string;
}

export const LatexFormula: React.FC<LatexFormulaProps> = ({
  latex,
  displayMode = false,
  className,
}) => {
  const html = useMemo(() => {
    try {
      const rendered = renderToString(latex, {
        displayMode,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
      });

      return DOMPurify.sanitize(rendered);
    } catch {
      return null;
    }
  }, [latex, displayMode]);

  if (!html) {
    return (
      <code className={['latex-formula__fallback', className].filter(Boolean).join(' ')}>
        {latex}
      </code>
    );
  }

  return (
    <span
      className={['latex-formula', className].filter(Boolean).join(' ')}
      role="math"
      aria-label={latex}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

export default LatexFormula;
