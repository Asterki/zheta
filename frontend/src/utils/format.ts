/* Convierte y muestra unidades (ns, ms, KiB) y redondea números. F03 pide unidades en toda métrica. */

import type { MetricWithUnit } from '../types/analysis';

const NUMBER_FORMATTER = new Intl.NumberFormat('es-HN', {
  maximumFractionDigits: 3,
});

export function formatNumber(value: number): string {
  return NUMBER_FORMATTER.format(value);
}

export function formatMetricValue(metric: MetricWithUnit): string {
  if (metric.value === null) {
    return 'Sin dato';
  }

  return `${formatNumber(metric.value)} ${metric.unit}`;
}

export function formatLineRange(startLine: number, endLine: number): string {
  if (startLine === endLine) {
    return `línea ${startLine}`;
  }

  return `líneas ${startLine} a ${endLine}`;
}
