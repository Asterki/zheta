import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CurveFitObservation } from "@shared";

import { HttpError } from "../../utils/httpError";
import { fitEmpiricalCurves } from "./fitEmpiricalCurves";

const sizes = [10, 20, 40, 80, 160, 320, 640];

const series = (
  inputFamily: string,
  unit: string,
  evaluate: (n: number) => number,
  values: number[] = sizes,
): CurveFitObservation[] =>
  values.map((n) => ({
    n,
    value: evaluate(n),
    unit,
    inputFamily,
  }));

const fit = (observations: CurveFitObservation[]) => fitEmpiricalCurves({ observations });

describe("fitEmpiricalCurves", () => {
  it("recovers a linear candidate", () => {
    const result = fit(series("linear", "ms", (n) => 5 + 2 * n));

    assert.equal(result.status, "compatible");
    assert.equal(result.selectedCandidate, "n");
    assert.match(result.summaryStatement, /Compatible con patrón n/);
    assert.match(result.summaryStatement, /no demostrado fuera de este rango/);
  });

  it("recovers an n log n candidate", () => {
    const result = fit(series("n_log_n", "ms", (n) => n * Math.log(n)));

    assert.equal(result.status, "compatible");
    assert.equal(result.selectedCandidate, "n_log_n");
  });

  it("recovers a quadratic candidate", () => {
    const result = fit(series("quadratic", "ms", (n) => 3 * n * n + 2 * n + 1));

    assert.equal(result.status, "compatible");
    assert.equal(result.selectedCandidate, "n_squared");
  });

  it("recovers a cubic candidate", () => {
    const result = fit(series("cubic", "ms", (n) => 0.5 * n * n * n + n));

    assert.equal(result.status, "compatible");
    assert.equal(result.selectedCandidate, "n_cubed");
  });

  it("partitions distinct sizes into train and extrapolation test ranges", () => {
    const observations = series(
      "e04-sample",
      "ms",
      (n) => 10 + n,
      [10, 20, 30, 40, 50, 60, 70, 80, 90, 100],
    );
    const result = fit(observations);

    assert.equal(result.testedRange.distinctSizesCount, 10);
    assert.equal(result.testedRange.trainMaxN, 70);
    assert.equal(result.testedRange.testMinN, 80);
    assert.deepEqual(result.diagnostics.trainSizes, [10, 20, 30, 40, 50, 60, 70]);
    assert.deepEqual(result.diagnostics.testSizes, [80, 90, 100]);
  });

  it("detects a nearly flat slope and reports compatibility with the constant candidate", () => {
    const result = fit(series("flat", "ms", (n) => 100 + 0.001 * n, [10, 20, 40, 80, 160, 320, 640]));

    assert.equal(result.status, "compatible");
    assert.equal(result.selectedCandidate, "1");
    assert.ok(result.diagnostics.candidateComparison.some((item) => item.candidate === "1"));
  });

  it("marks ambiguous ranges as inconclusive when candidates compete within the margin", () => {
    const result = fit(series("ambiguous", "ms", (n) => n ** 1.1));

    assert.equal(result.status, "inconclusive");
    assert.equal(result.selectedCandidate, null);
    assert.match(result.summaryStatement, /Inconcluso/);
  });

  it("marks exponential growth as a poor fit", () => {
    const result = fit(series("exponential", "ms", (n) => 2 ** (n / 10)));

    assert.equal(result.status, "poor_fit");
    assert.equal(result.selectedCandidate, null);
    assert.match(result.summaryStatement, /Sin ajuste suficiente/);
  });

  it("rejects mixed input families", () => {
    const observations: CurveFitObservation[] = [
      { n: 10, value: 1, unit: "ms", inputFamily: "family-a" },
      { n: 20, value: 2, unit: "ms", inputFamily: "family-b" },
    ];

    assert.throws(
      () => fit(observations),
      (error: unknown) => error instanceof HttpError && error.statusCode === 400,
    );
  });

  it("rejects mixed measurement units", () => {
    const observations: CurveFitObservation[] = [
      { n: 10, value: 1, unit: "ms", inputFamily: "family" },
      { n: 20, value: 2, unit: "bytes", inputFamily: "family" },
    ];

    assert.throws(
      () => fit(observations),
      (error: unknown) => error instanceof HttpError && error.statusCode === 400,
    );
  });

  it("requires at least four distinct sizes for extrapolation", () => {
    const result = fit(series("short", "ms", (n) => n, [10, 20, 30]));

    assert.equal(result.status, "inconclusive");
    assert.equal(result.testedRange.distinctSizesCount, 3);
    assert.equal(result.selectedCandidate, null);
  });
});
