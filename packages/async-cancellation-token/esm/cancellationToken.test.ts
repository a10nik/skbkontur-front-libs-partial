import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { beginCancellationTokenScope } from "./beginCancellationTokenScope.js";
import type { Action, AsyncCancellationToken } from "./createAsyncCancellationTokenSource.js";
import { createAsyncCancellationTokenSource } from "./createAsyncCancellationTokenSource.js";

function createDeferred<T>(): [Promise<T>, (param: T) => void] {
  let resolve: (param: T) => void = () => {
    throw Error("Incorrect Promise constructor");
  };
  const promise = new Promise<T>((r) => (resolve = r));
  return [promise, resolve];
}

export const createVoidDeferred: () => [Promise<void>, (param: void) => void] = createDeferred<void>;

export const createAction = (result: number) => async (): Promise<number> => result;

export function ensureScope<TResult>(token: AsyncCancellationToken<TResult, unknown>): {
  dispose: () => void;
  register: (action: Action<TResult, unknown>, options?: { readonly signal: AbortSignal }) => void;
} {
  const scope = beginCancellationTokenScope(token);
  if (scope.isCancelled) {
    throw Error("Scope should not be canceled");
  }

  return {
    dispose: scope.dispose,
    register: scope.register,
  };
}

export function registerSingleActionWithSignal(
  token: AsyncCancellationToken<unknown, unknown>,
  result: number,
  signal: AbortSignal,
): void {
  const { dispose, register } = ensureScope(token);
  register(createAction(result), { signal });
  dispose();
}

export function registerSingleAction(token: AsyncCancellationToken<unknown, unknown>, result: number): void {
  const { dispose, register } = ensureScope(token);
  register(createAction(result));
  dispose();
}

test("Not canceled", async () => {
  const { token } = createAsyncCancellationTokenSource();

  expect(token.isCancelled).toBe(false);
});

test("Canceled token", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  await cancel(undefined);

  expect(token.isCancelled).toBe(true);
});

test("Cancel return result", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  registerSingleAction(token, 1);

  const result = await cancel(undefined);

  expect(result).toStrictEqual([1]);
});

test("Cancel return two results", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  registerSingleAction(token, 1);
  registerSingleAction(token, 2);

  const result = await cancel(undefined);

  expect(result).toStrictEqual([2, 1]);
});

test("Accept signal", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  registerSingleActionWithSignal(token, 1, AbortSignal.any([]));

  const result = await cancel(undefined);

  expect(result).toStrictEqual([1]);
});

test("Do not register aborted signal", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  registerSingleActionWithSignal(token, 1, AbortSignal.abort());

  const result = await cancel(undefined);

  expect(result).toStrictEqual([]);
});

test("Allow abort signal", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  const abortController = new AbortController();
  registerSingleActionWithSignal(token, 1, abortController.signal);

  const result = await cancel(undefined);
  abortController.abort();

  expect(result).toStrictEqual([1]);
});

test("Do not execute aborted signal", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  const abortController = new AbortController();
  registerSingleActionWithSignal(token, 1, abortController.signal);

  abortController.abort();
  const result = await cancel(undefined);

  expect(result).toStrictEqual([]);
});

test("Abort during execution return result", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  const abortController = new AbortController();
  const { dispose, register } = ensureScope(token);
  register(
    async function action() {
      abortController.abort();
      return 1;
    },
    { signal: abortController.signal },
  );
  dispose();

  const result = await cancel(undefined);

  expect(result).toStrictEqual([1]);
});

test("Repeated cancel return nothing", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  registerSingleAction(token, 1);
  await cancel(undefined);

  expect(await cancel(undefined)).toStrictEqual([]);
});

test("Simultaneous cancel return same array", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  const { dispose, register } = ensureScope(token);
  const [action2Start, action2] = createVoidDeferred();
  const [action2pause, unpauseAction2] = createVoidDeferred();

  register(createAction(1));
  register(async () => {
    action2();
    await action2pause;
    return 2;
  });
  register(createAction(3));
  dispose();

  const result1 = cancel(undefined);
  await action2Start;
  const result2 = cancel(undefined);
  unpauseAction2();

  expect(await result1).toStrictEqual([3, 2, 1]);
  expect(await result2).toStrictEqual([3, 2, 1]);
});

test("Register during cancellation", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  const { dispose, register } = ensureScope(token);

  register(createAction(1));
  register(async () => {
    registerSingleAction(token, 42);
    return 2;
  });
  register(createAction(3));
  dispose();

  const result = await cancel(undefined);

  expect(result).toStrictEqual([3, 2, 42, 1]);
});

test("Return reason", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();

  const { dispose, register } = ensureScope(token);
  register(async ({ reason }) => reason);
  dispose();

  const result = await cancel(5);
  expect(result).toStrictEqual([5]);
});

test("Get reason for canceled token", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  const { dispose, register } = ensureScope(token);
  dispose();

  await cancel(5);
  const [result, setResult] = createDeferred();
  try {
    register(async ({ reason }) => setResult(reason));
  } catch {}

  expect(await result).toBe(5);
});

test("Throw for canceled token", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  const { dispose, register } = ensureScope(token);
  dispose();

  await cancel(undefined);

  const action = createAction(1);
  expect(() => register(action)).toThrowError(action.toString());
});

test("Canceled token scope native", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  await cancel(undefined);

  const scope = token.beginScope(new AbortController().signal);

  expect(scope.isCancelled).toBe(true);
});

test("Canceled token scope", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  await cancel(undefined);

  const scope = beginCancellationTokenScope(token);

  expect(scope.isCancelled).toBe(true);
});

test("Canceled token scope by aborted signal", async () => {
  const { token } = createAsyncCancellationTokenSource();

  const scope = token.beginScope(AbortSignal.abort());

  expect(scope.isCancelled).toBe(true);
});

test("Not canceled token scope", async () => {
  const { token } = createAsyncCancellationTokenSource();

  const scope = beginCancellationTokenScope(token);

  expect(scope.isCancelled).toBe(false);
});

test("Not canceled token scope native", async () => {
  const { token } = createAsyncCancellationTokenSource();

  const scope = token.beginScope(new AbortController().signal);

  expect(scope.isCancelled).toBe(false);
});

describe("races", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("No races between cancel and begin scope sync", async () => {
    const { cancel, token } = createAsyncCancellationTokenSource();
    const mock = vi.fn();

    cancel(undefined).then(mock);
    ensureScope(token);

    await vi.advanceTimersByTimeAsync(10000);

    expect(mock).not.toHaveBeenCalled(); // Scope is isCancelled=true is also correct
  });

  test("No races between cancel and begin scope microtask before cancel", async () => {
    const { cancel, token } = createAsyncCancellationTokenSource();
    const mock = vi.fn();

    queueMicrotask(() => ensureScope(token));
    cancel(undefined).then(mock);

    await vi.advanceTimersByTimeAsync(10000);

    expect(mock).not.toHaveBeenCalled(); // Scope is isCancelled=true is also correct
  });
});

test("No races between cancel and begin scope microtask after cacnel", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  const [promise, set] = createDeferred<{ isCancelled: boolean }>();
  const cancelPromise = cancel(undefined);
  queueMicrotask(() => set(beginCancellationTokenScope(token)));
  await cancelPromise;

  const result = await promise;
  expect(result.isCancelled).toBe(true); // Cancel promise never resolves isCancelled=false and is also correct
});

test("No races between cancel and begin scope macrotask", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  const [promise, set] = createDeferred<{ isCancelled: boolean }>();
  setTimeout(() => set(beginCancellationTokenScope(token)), 0);
  await cancel(undefined);

  const result = await promise;
  expect(result.isCancelled).toBe(true); // Cancel promise never resolves isCancelled=false and is also correct
});

test("integration", async () => {
  const { token, cancel } = createAsyncCancellationTokenSource();
  const { dispose, register } = ensureScope(token);

  const registrationController = new AbortController();
  register(createAction(1));
  register(createAction(2), { signal: registrationController.signal });
  register(createAction(3));
  registrationController.abort();

  dispose();

  const cancellationResultTS1 = cancel("reason");

  const finalResultTS1 = await cancellationResultTS1;

  expect(finalResultTS1).toStrictEqual([3, 1]);
  expect(token.isCancelled).toBe(true);
});

export function registerAsyncAction(token: AsyncCancellationToken<unknown, unknown>, result: number): void {
  const { dispose, register } = ensureScope(token);
  register(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    return result;
  });
  dispose();
}

test("Async actions", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  registerAsyncAction(token, 1);
  registerAsyncAction(token, 2);

  const result = await cancel(undefined);

  expect(result).toStrictEqual([2, 1]);
});
