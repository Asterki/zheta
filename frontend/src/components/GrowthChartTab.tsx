/* Tiempo y memoria contra n con Recharts. Puntos medidos sólidos, predicciones punteadas, curvas candidatas
 con interruptores, puntos reservados con otro símbolo y mensaje explícito de “ajuste inconcluso”.*/

import React, { useMemo } from 'react';
import {
  CartesianGrid,
  ComposedChart,
  ErrorBar,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ScatterPointItem, TooltipContentProps } from 'recharts';
import { Alert } from 'antd';
import { ReportTabContainer } from './ReportTabContainer';
import { LatexFormula } from './LatexFormula';
import { ProvenanceBadge } from './ProvenanceBadge';
import { formatNumber } from '../utils/format';
import type { MemoryUnit, TimeUnit } from '../types/analysis';
import type { CandidateCurve, GrowthDataPoint, GrowthReportResponse } from '../types/reports';
import type { ReportTabProps } from '../types/reportTab';

type ChartMetric = 'TIEMPO' | 'MEMORIA';

type GrowthChartDatum = {
  n: number;
  value?: number;
  stdDev?: number;
  isReserved?: boolean;
  provenance?: GrowthDataPoint['provenance'];
} & Record<string, number | string | boolean | undefined>;

const CURVE_COLORS = ['#8ab4ff', '#d8b4fe', '#7ee2a8', '#f5d06f'];
const TIME_UNITS: ReadonlySet<string> = new Set(['ns', 'us', 'ms', 's']);
const MEMORY_UNITS: ReadonlySet<string> = new Set(['B', 'KiB', 'MiB']);

function isTimeUnit(unit: string): unit is TimeUnit {
  return TIME_UNITS.has(unit);
}

function isMemoryUnit(unit: string): unit is MemoryUnit {
  return MEMORY_UNITS.has(unit);
}

function getTimeUnit(report: GrowthReportResponse): TimeUnit {
  const pointUnit = report.dataPoints.find(
    (point) => point.timeValue !== null
  )?.timeUnit;

  if (pointUnit) {
    return pointUnit;
  }

  const curve = report.candidateCurves.find(
    (candidate) => candidate.metric === 'TIEMPO' && isTimeUnit(candidate.unit)
  );

  return curve && isTimeUnit(curve.unit) ? curve.unit : 'ms';
}

function getMemoryUnit(report: GrowthReportResponse): MemoryUnit {
  const pointUnit = report.dataPoints.find(
    (point) => point.memoryValue !== null
  )?.memoryUnit;

  if (pointUnit) {
    return pointUnit;
  }

  const curve = report.candidateCurves.find(
    (candidate) => candidate.metric === 'MEMORIA' && isMemoryUnit(candidate.unit)
  );

  return curve && isMemoryUnit(curve.unit) ? curve.unit : 'MiB';
}

function getCurveKey(curveId: string): string {
  return `curve_${curveId}`;
}

function getMetricCurves(
  report: GrowthReportResponse,
  metric: ChartMetric,
  unit: string
): CandidateCurve[] {
  return report.candidateCurves.filter(
    (curve) => curve.metric === metric && curve.unit === unit
  );
}

function buildChartData(
  report: GrowthReportResponse,
  metric: ChartMetric,
  unit: string
): GrowthChartDatum[] {
  const dataByN = new Map<number, GrowthChartDatum>();

  const ensureDatum = (n: number): GrowthChartDatum => {
    const existing = dataByN.get(n);
    if (existing) {
      return existing;
    }

    const created: GrowthChartDatum = { n };
    dataByN.set(n, created);
    return created;
  };

  report.dataPoints.forEach((point) => {
    if (metric === 'TIEMPO') {
      if (point.timeValue === null || point.timeUnit !== unit) {
        return;
      }

      const datum = ensureDatum(point.n);
      datum.value = point.timeValue;
      datum.stdDev = point.timeStdDev;
      datum.isReserved = point.isReservedEvaluationPoint;
      datum.provenance = point.provenance;
      return;
    }

    if (point.memoryValue === null || point.memoryUnit !== unit) {
      return;
    }

    const datum = ensureDatum(point.n);
    datum.value = point.memoryValue;
    datum.stdDev = point.memoryStdDev;
    datum.isReserved = point.isReservedEvaluationPoint;
    datum.provenance = point.provenance;
  });

  report.candidateCurves.forEach((curve) => {
    if (curve.metric !== metric || curve.unit !== unit) {
      return;
    }

    curve.points.forEach((point) => {
      ensureDatum(point.n)[getCurveKey(curve.id)] = point.value;
    });
  });

  return [...dataByN.values()].sort((left, right) => left.n - right.n);
}

function GrowthPointShape(props: ScatterPointItem): React.ReactElement | null {
  const { cx, cy, payload } = props;
  const datum = payload as GrowthChartDatum | undefined;

  if (
    cx === undefined ||
    cy === undefined ||
    !datum ||
    datum.value === undefined
  ) {
    return null;
  }

  if (datum.isReserved) {
    return (
      <rect
        x={cx - 4.5}
        y={cy - 4.5}
        width={9}
        height={9}
        transform={`rotate(45 ${cx} ${cy})`}
        fill="#eab308"
        stroke="#0b0c0f"
        strokeWidth={1}
      />
    );
  }

  if (datum.provenance === 'ESTIMADO') {
    return (
      <path
        d={`M${cx},${cy - 5} L${cx + 5},${cy + 4} L${cx - 5},${cy + 4} Z`}
        fill="#d8b4fe"
        stroke="#0b0c0f"
        strokeWidth={1}
      />
    );
  }

  return (
    <circle
      cx={cx}
      cy={cy}
      r={4}
      fill="#4c8dff"
      stroke="#0b0c0f"
      strokeWidth={1}
    />
  );
}

interface GrowthTooltipProps extends TooltipContentProps {
  unit: string;
}

function GrowthTooltip({
  active,
  payload,
  label,
  unit,
}: GrowthTooltipProps): React.ReactElement | null {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const firstEntry = payload[0];
  const datum = firstEntry?.payload as GrowthChartDatum | undefined;
  const measuredEntry = payload.find((entry) => entry.dataKey === 'value');
  const curveEntries = payload.filter(
    (entry) =>
      typeof entry.dataKey === 'string' && entry.dataKey.startsWith('curve_')
  );

  return (
    <div className="growth-chart__tooltip">
      <div className="growth-chart__tooltip-title">
        n = {formatNumber(datum?.n ?? Number(label))}
      </div>

      {measuredEntry && datum?.value !== undefined && (
        <div className="growth-chart__tooltip-row">
          <span className="growth-chart__tooltip-value">
            {formatNumber(datum.value)} {unit}
          </span>
          {datum.provenance && (
            <ProvenanceBadge provenance={datum.provenance} />
          )}
          {datum.isReserved && (
            <span className="growth-chart__reserved-label">Reservado</span>
          )}
          {datum.stdDev !== undefined && (
            <span className="growth-chart__tooltip-muted">
              ± {formatNumber(datum.stdDev)} {unit}
            </span>
          )}
        </div>
      )}

      {curveEntries.map((entry) => (
        <div
          key={String(entry.dataKey)}
          className="growth-chart__tooltip-row"
        >
          <span
            className="growth-chart__tooltip-name"
            style={{ color: entry.color }}
          >
            {entry.name}
          </span>
          <span>
            {typeof entry.value === 'number'
              ? `${formatNumber(entry.value)} ${unit}`
              : String(entry.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

function PointLegend(): React.ReactElement {
  return (
    <div className="growth-chart__point-legend">
      <span>
        <i className="growth-chart__dot growth-chart__dot--observed" />
        Observado
      </span>
      <span>
        <i className="growth-chart__dot growth-chart__dot--estimated" />
        Estimado
      </span>
      <span>
        <i className="growth-chart__dot growth-chart__dot--reserved" />
        Evaluación reservada
      </span>
      <span>
        <i className="growth-chart__line-swatch" />
        Curva candidata
      </span>
    </div>
  );
}

interface GrowthChartProps {
  title: string;
  metric: ChartMetric;
  unit: string;
  report: GrowthReportResponse;
}

function GrowthChart({
  title,
  metric,
  unit,
  report,
}: GrowthChartProps): React.ReactElement {
  const data = useMemo(
    () => buildChartData(report, metric, unit),
    [report, metric, unit]
  );
  const curves = useMemo(
    () => getMetricCurves(report, metric, unit),
    [report, metric, unit]
  );
  const omittedCurves = report.candidateCurves.filter(
    (curve) => curve.metric === metric && curve.unit !== unit
  ).length;
  const omittedPoints = report.dataPoints.filter((point) =>
    metric === 'TIEMPO'
      ? point.timeValue !== null && point.timeUnit !== unit
      : point.memoryValue !== null && point.memoryUnit !== unit
  ).length;
  const hasMeasuredData = data.some((datum) => datum.value !== undefined);

  return (
    <div className="growth-chart__card">
      <div className="growth-chart__card-header">
        <h3>{title}</h3>
        <span className="growth-chart__unit">{unit}</span>
      </div>

      <PointLegend />

      {hasMeasuredData || curves.length > 0 ? (
        <div className="growth-chart__canvas">
          <ResponsiveContainer width="100%" height={260}>
            <ComposedChart
              data={data}
              margin={{ top: 8, right: 12, bottom: 8, left: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#2a2d35" />
              <XAxis
                dataKey="n"
                type="number"
                domain={['dataMin', 'dataMax']}
                tick={{ fill: '#9ba1a9', fontSize: 11 }}
                tickFormatter={(value: number | string) =>
                  formatNumber(Number(value))
                }
                label={{
                  value: 'n',
                  position: 'insideBottomRight',
                  offset: -4,
                  fill: '#9ba1a9',
                  fontSize: 11,
                }}
              />
              <YAxis
                width={58}
                tick={{ fill: '#9ba1a9', fontSize: 11 }}
                tickFormatter={(value: number | string) =>
                  formatNumber(Number(value))
                }
                label={{
                  value: `${title} (${unit})`,
                  angle: -90,
                  position: 'insideLeft',
                  fill: '#9ba1a9',
                  fontSize: 11,
                }}
              />
              <Tooltip
                content={(props) => <GrowthTooltip {...props} unit={unit} />}
                cursor={{ stroke: '#3b4350', strokeDasharray: '3 3' }}
              />
              <Scatter
                dataKey="value"
                name="Puntos medidos"
                shape={GrowthPointShape}
                fill="#4c8dff"
                legendType="none"
              >
                <ErrorBar
                  dataKey="stdDev"
                  width={4}
                  stroke="#9ba1a9"
                  direction="y"
                />
              </Scatter>
              {curves.map((curve, index) => (
                <Line
                  key={curve.id}
                  type="monotone"
                  dataKey={getCurveKey(curve.id)}
                  name={curve.familyLabel}
                  stroke={CURVE_COLORS[index % CURVE_COLORS.length]}
                  strokeWidth={1.5}
                  strokeDasharray="6 4"
                  dot={false}
                  activeDot={false}
                  connectNulls
                  legendType="none"
                />
              ))}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="growth-chart__empty">
          No hay puntos de {title.toLowerCase()} para graficar.
        </p>
      )}

      {curves.length > 0 && (
        <ul className="growth-chart__curve-list">
          {curves.map((curve, index) => (
            <li key={curve.id}>
              <span
                className="growth-chart__curve-swatch"
                style={{
                  borderColor: CURVE_COLORS[index % CURVE_COLORS.length],
                }}
              />
              <span className="growth-chart__curve-name">
                {curve.familyLabel}
              </span>
              <LatexFormula latex={curve.formulaLatex} />
              {curve.rSquared !== undefined && (
                <span className="growth-chart__curve-fit">
                  R² = {formatNumber(curve.rSquared)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {omittedCurves > 0 && (
        <p className="growth-chart__note">
          Se omitieron {omittedCurves} curva(s) con una unidad distinta a {unit}.
        </p>
      )}

      {omittedPoints > 0 && (
        <p className="growth-chart__note">
          Se omitieron {omittedPoints} punto(s) con una unidad distinta a {unit}.
        </p>
      )}
    </div>
  );
}

function GrowthChartView({
  report,
}: {
  report: GrowthReportResponse;
}): React.ReactElement {
  const timeUnit = getTimeUnit(report);
  const memoryUnit = getMemoryUnit(report);
  const hasPoints = report.dataPoints.length > 0;
  const hasCurves = report.candidateCurves.length > 0;

  return (
    <div className="growth-chart">
      <div className="growth-chart__heading">
        <div>
          <h3>Curvas de crecimiento</h3>
          <p>Familia de entrada: {report.inputFamily}</p>
        </div>
        {report.selectedComplexityFamily ? (
          <span className="growth-chart__family">
            {report.selectedComplexityFamily}
          </span>
        ) : (
          <span className="growth-chart__family growth-chart__family--empty">
            Sin familia concluyente
          </span>
        )}
      </div>

      {report.isFitInconclusive && (
        <Alert
          type="warning"
          showIcon
          title="Ajuste inconcluso"
          description={
            report.inconclusiveReason ??
            'No hay evidencia suficiente para elegir una familia de complejidad.'
          }
        />
      )}

      {!hasPoints && !hasCurves ? (
        <p className="report-tab__empty">
          No hay puntos de medición ni curvas candidatas para graficar.
        </p>
      ) : (
        <div className="growth-chart__grid">
          <GrowthChart
            title="Tiempo"
            metric="TIEMPO"
            unit={timeUnit}
            report={report}
          />
          <GrowthChart
            title="Memoria"
            metric="MEMORIA"
            unit={memoryUnit}
            report={report}
          />
        </div>
      )}
    </div>
  );
}

export const GrowthChartTab: React.FC<ReportTabProps> = (props) => (
  <ReportTabContainer {...props} loadingLabel="Cargando gráficas…">
    {(report) => <GrowthChartView report={report} />}
  </ReportTabContainer>
);

export default GrowthChartTab;
