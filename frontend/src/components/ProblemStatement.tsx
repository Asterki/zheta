/* Enunciado, firma en caja de código, restricciones y ejemplos de entrada/salida.*/

import React from 'react';
import { Space, Tag, Typography } from 'antd';
import type { Problem } from '../types/problem';

const { Title, Paragraph, Text } = Typography;

export interface ProblemStatementProps {
  problem: Problem | null;
}

const FREE_FORM_TIPS = [
  'No hay una firma ni una función obligatoria.',
  'Puedes escribir un script completo o varias funciones.',
  'El envío analiza el código tal como está, sin pruebas de ejercicio.',
];

export const ProblemStatement: React.FC<ProblemStatementProps> = ({ problem }) => {
  if (!problem) {
    return (
      <div className="problem-statement problem-statement--empty">
        <Text type="secondary">Selecciona un ejercicio o el modo libre para comenzar.</Text>
      </div>
    );
  }

  return (
    <section className="problem-statement" aria-label="Enunciado del problema">
      <Title level={4} className="problem-statement__title">
        {problem.title}
      </Title>

      <Space size={[8, 8]} wrap className="problem-statement__meta">
        {problem.category && (
          <Tag bordered={false} className="problem-statement__tag">
            {problem.category}
          </Tag>
        )}
        {problem.difficulty && (
          <Tag bordered={false} color="blue" className="problem-statement__tag">
            {problem.difficulty}
          </Tag>
        )}
        {problem.testCases && problem.testCases.length > 0 && (
          <Tag bordered={false} className="problem-statement__tag">
            {problem.testCases.length} casos de prueba
          </Tag>
        )}
      </Space>

      <div className="problem-statement__section">
        <Text strong className="problem-statement__label">
          Enunciado
        </Text>
        <Paragraph className="problem-statement__text">
          {problem.statement}
        </Paragraph>
      </div>

      {problem.isFreeForm ? (
        <>
          <div className="problem-statement__section">
            <Text strong className="problem-statement__label">
              Cómo funciona
            </Text>
            <ul className="problem-statement__restrictions">
              {FREE_FORM_TIPS.map((tip) => (
                <li key={tip} className="problem-statement__restriction-item">
                  <Text>{tip}</Text>
                </li>
              ))}
            </ul>
          </div>

          <div className="problem-statement__section">
            <Text strong className="problem-statement__label">
              Para empezar
            </Text>
            <Paragraph className="problem-statement__text">
              Usa el editor como un espacio de pruebas: cambia el código de ejemplo,
              experimenta con distintas estructuras y envía cuando quieras ver el análisis.
            </Paragraph>
          </div>
        </>
      ) : (
        <>
          <div className="problem-statement__section">
            <Text strong className="problem-statement__label">
              Firma
            </Text>
            <div className="problem-statement__signature">
              <Text code>{problem.signature}</Text>
            </div>
          </div>

          <div className="problem-statement__section">
            <Text strong className="problem-statement__label">
              Restricciones
            </Text>
            <ul className="problem-statement__restrictions">
              {problem.restrictions.map((restriction, index) => (
                <li
                  key={`${index}-${restriction}`}
                  className="problem-statement__restriction-item"
                >
                  <Text>{restriction}</Text>
                </li>
              ))}
            </ul>
          </div>

          <div className="problem-statement__section">
            <Text strong className="problem-statement__label">
              {problem.examples.length === 1 ? 'Ejemplo' : 'Ejemplos'}
            </Text>
            <Space orientation="vertical" size="middle" className="problem-statement__examples">
              {problem.examples.map((example, index) => (
                <div key={index} className="problem-statement__example">
                  <div className="problem-statement__example-io">
                    <div>
                      <Text strong>in: </Text>
                      <pre className="problem-statement__code-block">
                        <code>{example.input}</code>
                      </pre>
                    </div>
                    <div>
                      <Text strong>out: </Text>
                      <pre className="problem-statement__code-block">
                        <code>{example.output}</code>
                      </pre>
                    </div>
                  </div>
                  {example.explanation && (
                    <Paragraph className="problem-statement__explanation">
                      <Text type="secondary">{example.explanation}</Text>
                    </Paragraph>
                  )}
                </div>
              ))}
            </Space>
          </div>
        </>
      )}
    </section>
  );
};

export default ProblemStatement;
