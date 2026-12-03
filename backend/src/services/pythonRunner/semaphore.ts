import { HttpError } from "../../utils/httpError";

type Waiter = {
  resolve: (release: () => void) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
};

export type Semaphore = {
  acquire: (timeoutMs: number) => Promise<() => void>;
};

export const createSemaphore = (
  maxConcurrency: number,
  busyMessage = "Python runner is busy, try again later",
): Semaphore => {
  let activeCount = 0;
  const waiters: Waiter[] = [];

  const createRelease = (): (() => void) => {
    let released = false;

    return () => {
      if (released) {
        return;
      }

      released = true;
      const next = waiters.shift();

      if (next) {
        clearTimeout(next.timer);
        next.resolve(createRelease());
        return;
      }

      activeCount -= 1;
    };
  };

  const acquire = (timeoutMs: number): Promise<() => void> => {
    if (activeCount < maxConcurrency) {
      activeCount += 1;
      return Promise.resolve(createRelease());
    }

    return new Promise<() => void>((resolve, reject) => {
      const waiter: Waiter = {
        resolve,
        reject,
        timer: setTimeout(() => {
          const index = waiters.indexOf(waiter);

          if (index >= 0) {
            waiters.splice(index, 1);
          }

          reject(new HttpError(503, busyMessage));
        }, timeoutMs),
      };

      waiters.push(waiter);
    });
  };

  return { acquire };
};
