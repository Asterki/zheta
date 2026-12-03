import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { benchmarkDataSchema, type BenchmarkData } from "@shared";

import { HttpError } from "../../utils/httpError";

export type BenchmarkStore = {
  get: (experimentId: string) => Promise<BenchmarkData | undefined>;
  save: (data: BenchmarkData) => Promise<void>;
};

const errorCode = (error: unknown): string | undefined =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  typeof (error as { code?: unknown }).code === "string"
    ? (error as { code: string }).code
    : undefined;

const isNotFoundError = (error: unknown): boolean => errorCode(error) === "ENOENT";

const isReplaceError = (error: unknown): boolean => {
  const code = errorCode(error);

  return code === "EEXIST" || code === "EPERM";
};

export const createFileBenchmarkStore = (directory: string): BenchmarkStore => {
  const pathFor = (experimentId: string): string =>
    join(directory, `${experimentId}.json`);

  return {
    get: async (experimentId) => {
      let raw: string;

      try {
        raw = await readFile(pathFor(experimentId), "utf8");
      } catch (error) {
        if (isNotFoundError(error)) {
          return undefined;
        }

        throw error;
      }

      let parsedJson: unknown;

      try {
        parsedJson = JSON.parse(raw);
      } catch {
        throw new HttpError(
          500,
          `Stored benchmark experiment "${experimentId}" is not valid JSON`,
        );
      }

      const parsed = benchmarkDataSchema.safeParse(parsedJson);

      if (!parsed.success) {
        throw new HttpError(
          500,
          `Stored benchmark experiment "${experimentId}" does not match the contract`,
          parsed.error.issues,
        );
      }

      return parsed.data;
    },
    save: async (data) => {
      await mkdir(directory, { recursive: true });
      const targetPath = pathFor(data.experimentId);
      const unique = randomUUID();
      const tempPath = join(directory, `.${data.experimentId}-${unique}.tmp`);

      await writeFile(tempPath, JSON.stringify(data, null, 2), "utf8");

      try {
        await rename(tempPath, targetPath);
        return;
      } catch (error) {
        if (!isReplaceError(error)) {
          await rm(tempPath, { force: true }).catch(() => undefined);
          throw error;
        }
      }

      // Platforms that refuse to replace an existing target keep the previous
      // document as a backup until the new one is in place.
      const backupPath = join(directory, `.${data.experimentId}-${unique}.bak`);
      let hasBackup = false;

      try {
        await rename(targetPath, backupPath);
        hasBackup = true;
      } catch (error) {
        if (!isNotFoundError(error)) {
          await rm(tempPath, { force: true }).catch(() => undefined);
          throw error;
        }
      }

      try {
        await rename(tempPath, targetPath);
      } catch (error) {
        if (hasBackup) {
          await rename(backupPath, targetPath).catch(() => undefined);
        }

        await rm(tempPath, { force: true }).catch(() => undefined);
        throw error;
      }

      if (hasBackup) {
        await rm(backupPath, { force: true }).catch(() => undefined);
      }
    },
  };
};

export const createMemoryBenchmarkStore = (
  initial: BenchmarkData[] = [],
): BenchmarkStore => {
  const documents = new Map(initial.map((data) => [data.experimentId, data]));

  return {
    get: async (experimentId) => documents.get(experimentId),
    save: async (data) => {
      documents.set(data.experimentId, data);
    },
  };
};
