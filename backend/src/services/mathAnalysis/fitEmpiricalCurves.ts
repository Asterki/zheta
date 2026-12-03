import {
  curveCandidateSchema,
  type CurveCandidate,
  type CurveCandidateFit,
  type CurveFitObservation,
  type CurveFitResult,
  type FitCurvesRequest,
} from "@shared";

import { HttpError } from "../../utils/httpError";

const CANDIDATES = curveCandidateSchema.options;
const TEST_FRACTION = 0.3;
const COMPETITION_MARGIN = 0.05;
const POOR_FIT_MAPE = 0.25;
const FLAT_NET_RELATIVE_GROWTH = 0.15;
const FLAT_VARIABLE_SHARE = 0.1;
const EPSILON = 1e-9;

type Point = {
  n: number;
  value: number;
};

type NonNegativeFit = {
  beta0: number;
  beta1: number;
  sse: number;
};

const basis = (candidate: CurveCandidate, n: number): number => {
  const safeN = Math.max(0, n);
  const logN = Math.log(Math.max(1, safeN));

  switch (candidate) {
    case "1":
      return 1;
    case "log_n":
      return logN;
    case "n":
      return safeN;
    case "n_log_n":
      return safeN * logN;
    case "n_squared":
      return safeN * safeN;
    case "n_cubed":
      return safeN * safeN * safeN;
  }
};

const sumSquaredError = (
  points: Point[],
  candidate: CurveCandidate,
  beta0: number,
  beta1: number,
): number =>
  points.reduce((total, point) => {
    const predicted = beta0 + beta1 * basis(candidate, point.n);
    const residual = point.value - predicted;
    return total + residual * residual;
  }, 0);

const solveNonNegative = (points: Point[], candidate: CurveCandidate): NonNegativeFit => {
  if (candidate === "1") {
    const mean = points.reduce((total, point) => total + point.value, 0) / Math.max(1, points.length);
    const beta0 = Math.max(0, mean);
    return { beta0, beta1: 0, sse: sumSquaredError(points, candidate, beta0, 0) };
  }

  const count = points.length;
  if (count === 0) {
    return { beta0: 0, beta1: 0, sse: 0 };
  }

  let sy = 0;
  let sx = 0;
  let sxx = 0;
  let sxy = 0;

  for (const point of points) {
    const x = basis(candidate, point.n);
    sy += point.value;
    sx += x;
    sxx += x * x;
    sxy += x * point.value;
  }

  const candidates: NonNegativeFit[] = [];
  const determinant = count * sxx - sx * sx;

  if (Math.abs(determinant) > EPSILON) {
    const beta0 = (sy * sxx - sx * sxy) / determinant;
    const beta1 = (count * sxy - sx * sy) / determinant;

    if (beta0 >= 0 && beta1 >= 0) {
      candidates.push({
        beta0,
        beta1,
        sse: sumSquaredError(points, candidate, beta0, beta1),
      });
    }
  }

  const interceptOnly = sy / count;

  if (interceptOnly >= 0) {
    candidates.push({
      beta0: interceptOnly,
      beta1: 0,
      sse: sumSquaredError(points, candidate, interceptOnly, 0),
    });
  }

  if (sxx > EPSILON) {
    const slopeOnly = sxy / sxx;

    if (slopeOnly >= 0) {
      candidates.push({
        beta0: 0,
        beta1: slopeOnly,
        sse: sumSquaredError(points, candidate, 0, slopeOnly),
      });
    }
  }

  candidates.push({ beta0: 0, beta1: 0, sse: sumSquaredError(points, candidate, 0, 0) });

  return candidates.reduce((best, current) => (current.sse < best.sse ? current : best));
};

const meanAbsolute = (values: number[]): number =>
  values.reduce((total, value) => total + Math.abs(value), 0) / Math.max(1, values.length);

const metrics = (
  points: Point[],
  candidate: CurveCandidate,
  beta0: number,
  beta1: number,
): { mape: number; nrmse: number } => {
  if (points.length === 0) {
    return { mape: 0, nrmse: 0 };
  }

  const relativeErrors: number[] = [];
  const squaredErrors: number[] = [];
  const actualValues: number[] = [];

  for (const point of points) {
    const predicted = beta0 + beta1 * basis(candidate, point.n);
    const residual = point.value - predicted;
    relativeErrors.push(Math.abs(residual) / Math.max(Math.abs(point.value), EPSILON));
    squaredErrors.push(residual * residual);
    actualValues.push(point.value);
  }

  const mape = relativeErrors.reduce((total, value) => total + value, 0) / relativeErrors.length;
  const rmse = Math.sqrt(
    squaredErrors.reduce((total, value) => total + value, 0) / squaredErrors.length,
  );
  const nrmse = rmse / Math.max(meanAbsolute(actualValues), EPSILON);

  return { mape, nrmse };
};

const fitCandidate = (
  candidate: CurveCandidate,
  train: Point[],
  test: Point[],
): CurveCandidateFit => {
  const fit = solveNonNegative(train, candidate);
  const trainMetrics = metrics(train, candidate, fit.beta0, fit.beta1);
  const testMetrics = metrics(test, candidate, fit.beta0, fit.beta1);

  return {
    candidate,
    beta0: Math.max(0, fit.beta0),
    beta1: Math.max(0, fit.beta1),
    trainMape: trainMetrics.mape,
    trainNrmse: trainMetrics.nrmse,
    testMape: testMetrics.mape,
    testNrmse: testMetrics.nrmse,
    isPositiveSlope: fit.beta1 > EPSILON,
  };
};

const sortedByError = (fits: CurveCandidateFit[]): CurveCandidateFit[] =>
  [...fits].sort((left, right) => {
    if (Math.abs(left.testMape - right.testMape) > EPSILON) {
      return left.testMape - right.testMape;
    }

    if (Math.abs(left.trainMape - right.trainMape) > EPSILON) {
      return left.trainMape - right.trainMape;
    }

    return CANDIDATES.indexOf(left.candidate) - CANDIDATES.indexOf(right.candidate);
  });

const findFlatFit = (
  fits: CurveCandidateFit[],
  minN: number,
  maxN: number,
): CurveCandidateFit | undefined =>
  [...fits]
    .filter((fit) => fit.candidate !== "1" && fit.isPositiveSlope)
    .sort((left, right) => left.testMape - right.testMape)
    .find((fit) => {
      const phiMin = basis(fit.candidate, minN);
      const phiMax = basis(fit.candidate, maxN);
      const predictedMin = fit.beta0 + fit.beta1 * phiMin;
      const predictedMax = fit.beta0 + fit.beta1 * phiMax;
      const netRelativeGrowth =
        Math.abs(predictedMax - predictedMin) / Math.max(Math.abs(predictedMin), EPSILON);
      const variableShareAtMax =
        (fit.beta1 * phiMax) /
        Math.max(Math.abs(fit.beta0) + fit.beta1 * phiMax, EPSILON);

      return (
        netRelativeGrowth < FLAT_NET_RELATIVE_GROWTH &&
        variableShareAtMax < FLAT_VARIABLE_SHARE
      );
    });

const formatCandidate = (candidate: CurveCandidate): string => candidate;

export const fitEmpiricalCurves = (request: FitCurvesRequest): CurveFitResult => {
  const observations = request.observations;

  if (observations.length === 0) {
    throw new HttpError(400, "At least one observation is required");
  }

  const families = new Set(observations.map((observation) => observation.inputFamily));
  const units = new Set(observations.map((observation) => observation.unit));

  if (families.size > 1) {
    throw new HttpError(
      400,
      "Observations from different input families cannot be mixed in one regression",
      [...families],
    );
  }

  if (units.size > 1) {
    throw new HttpError(
      400,
      "Observations with different measurement units cannot be mixed in one regression",
      [...units],
    );
  }

  const family = observations[0]?.inputFamily ?? "unknown";
  const distinctSizes = [...new Set(observations.map((observation) => observation.n))].sort(
    (left, right) => left - right,
  );
  const minN = distinctSizes[0] ?? 0;
  const maxN = distinctSizes[distinctSizes.length - 1] ?? 0;
  const points: Point[] = observations.map((observation: CurveFitObservation) => ({
    n: observation.n,
    value: observation.value,
  }));

  if (distinctSizes.length < 4) {
    const fits = sortedByError(
      CANDIDATES.map((candidate) => fitCandidate(candidate, points, points)),
    );

    return {
      status: "inconclusive",
      testedRange: {
        minN,
        maxN,
        trainMaxN: maxN,
        testMinN: maxN,
        distinctSizesCount: distinctSizes.length,
      },
      selectedCandidate: null,
      alternatives: fits,
      summaryStatement: `Inconcluso: se requieren al menos 4 tamaños distintos para separar entrenamiento y prueba en la familia '${family}' (no demostrado fuera del rango [${minN}, ${maxN}]).`,
      diagnostics: {
        trainSizes: distinctSizes,
        testSizes: [],
        notes: [
          "Menos de 4 tamaños distintos: no se reserva una muestra de extrapolación.",
          "El ajuste es una compatibilidad empírica, no una demostración de complejidad.",
        ],
        candidateComparison: fits,
      },
    };
  }

  const testCount = Math.max(1, Math.floor(distinctSizes.length * TEST_FRACTION));
  const trainCount = Math.max(1, distinctSizes.length - testCount);
  const trainSizes = distinctSizes.slice(0, trainCount);
  const testSizes = distinctSizes.slice(trainCount);
  const trainMaxN = trainSizes[trainSizes.length - 1] ?? maxN;
  const testMinN = testSizes[0] ?? maxN;
  const train = points.filter((point) => point.n <= trainMaxN);
  const test = points.filter((point) => point.n >= testMinN);
  const fits = CANDIDATES.map((candidate) => fitCandidate(candidate, train, test));
  const sorted = sortedByError(fits);
  const best = sorted[0];
  const constantFit = fits.find((fit) => fit.candidate === "1");
  const flatFit = findFlatFit(fits, minN, maxN);
  const testedRange = {
    minN,
    maxN,
    trainMaxN,
    testMinN,
    distinctSizesCount: distinctSizes.length,
  };

  let status: CurveFitResult["status"] = "compatible";
  let selectedCandidate: CurveCandidate | null = best?.candidate ?? null;
  let summaryStatement: string;

  if (!best || best.testMape > POOR_FIT_MAPE) {
    status = "poor_fit";
    selectedCandidate = null;
    summaryStatement = `Sin ajuste suficiente: ningún candidato alcanza MAPE de prueba <= 0.25 en el rango probado [${minN}, ${maxN}] para la familia '${family}' (no demostrado fuera de este rango).`;
  } else if (flatFit && constantFit && constantFit.testMape <= POOR_FIT_MAPE) {
    status = "compatible";
    selectedCandidate = "1";
    summaryStatement = `Compatible con patrón ${formatCandidate("1")} en el rango probado [${minN}, ${maxN}] para la familia '${family}' (no demostrado fuera de este rango).`;
  } else {
    const competitors = sorted.filter(
      (fit) => Math.abs(fit.testMape - best.testMape) <= COMPETITION_MARGIN,
    );

    if (competitors.length >= 2) {
      status = "inconclusive";
      selectedCandidate = null;
      summaryStatement = `Inconcluso: varios candidatos compiten dentro de ΔMAPE <= 0.05 en el rango probado [${minN}, ${maxN}] para la familia '${family}' (no demostrado fuera de este rango).`;
    } else {
      summaryStatement = `Compatible con patrón ${formatCandidate(best.candidate)} en el rango probado [${minN}, ${maxN}] para la familia '${family}' (no demostrado fuera de este rango).`;
    }
  }

  return {
    status,
    testedRange,
    selectedCandidate,
    alternatives: sorted,
    summaryStatement,
    diagnostics: {
      trainSizes,
      testSizes,
      notes: [
        "El ~70% inferior de tamaños distintos entrena y el ~30% superior evalúa extrapolación.",
        "El error de ajuste no es una probabilidad de complejidad.",
        "Una pendiente casi nula se contrasta con el patrón constante antes de declarar crecimiento.",
      ],
      candidateComparison: sorted,
    },
  };
};
