import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { beginCancellationTokenScope } from "./beginCancellationTokenScope.js";
import {
  createAction,
  createVoidDeferred,
  ensureScope,
  registerAsyncAction,
  registerSingleAction,
  registerSingleActionWithSignal,
} from "./cancellationToken.test.js";
import { createAsyncCancellationTokenSource } from "./createAsyncCancellationTokenSource.js";
import { createLinkedAsyncCancellationToken } from "./createLinkedAsyncCancellationToken.js";

function createTokens() {
  const { cancel: cancel1, token } = createAsyncCancellationTokenSource();
  const { cancel: cancel2, token: token2 } = createAsyncCancellationTokenSource();
  return { cancel: [cancel1, cancel2] as const, token: createLinkedAsyncCancellationToken([token, token2]) };
}

test("Not canceled", async () => {
  const { token } = createTokens();

  expect(token.isCancelled).toBe(false);
});

test("Not canceled scope", async () => {
  const { token } = createTokens();

  const scope = beginCancellationTokenScope(token);

  expect(scope.isCancelled).toBe(false);
});

const tests = test.for([0, 1] as const);

tests("Cancel", async (i) => {
  const { cancel, token } = createTokens();

  await cancel[i](undefined);

  expect(token.isCancelled).toBe(true);
});

tests("Cancel scope", async (i) => {
  const { cancel, token } = createTokens();

  await cancel[i](undefined);

  const scope = beginCancellationTokenScope(token);
  expect(scope.isCancelled).toBe(true);
});

test("Both canceled", async () => {
  const { cancel, token } = createTokens();

  await cancel[0](undefined);
  await cancel[1](undefined);

  expect(token.isCancelled).toBe(true);
});

test("Both canceled scope", async () => {
  const { cancel, token } = createTokens();

  await cancel[0](undefined);
  await cancel[1](undefined);

  const scope = beginCancellationTokenScope(token);
  expect(scope.isCancelled).toBe(true);
});

tests("Return result", async (i) => {
  const { cancel, token } = createTokens();
  registerSingleAction(token, 1);

  const result = await cancel[i](undefined);

  expect(result).toStrictEqual([1]);
});

tests("Return result only once", async (i) => {
  const { cancel, token } = createTokens();
  registerSingleAction(token, 1);

  await cancel[i](undefined);

  expect(await cancel[0](undefined)).toStrictEqual([]);
  expect(await cancel[1](undefined)).toStrictEqual([]);
});

test("Action called once", async () => {
  const { cancel, token } = createTokens();
  const results: boolean[] = [];
  const { dispose, register } = ensureScope(token);

  register(async () => results.push(true));

  dispose();

  await cancel[0](undefined);
  await cancel[1](undefined);

  expect(results).toStrictEqual([true]);
});

tests("Pass reason", async (i) => {
  const { cancel, token } = createTokens();
  const results: unknown[] = [];
  const { dispose, register } = ensureScope(token);

  register(async ({ reason }) => results.push(reason));

  dispose();

  await cancel[i](true);

  expect(results).toStrictEqual([true]);
});

tests("Accept signal", async (i) => {
  const { cancel, token } = createTokens();
  registerSingleActionWithSignal(token, 1, AbortSignal.any([]));

  const result = await cancel[i](undefined);

  expect(result).toStrictEqual([1]);
});

tests("Do not register aborted signal", async (i) => {
  const { cancel, token } = createTokens();
  registerSingleActionWithSignal(token, 1, AbortSignal.abort());

  const result = await cancel[i](undefined);

  expect(result).toStrictEqual([]);
});

tests("Allow abort signal", async (i) => {
  const { cancel, token } = createTokens();
  const abortController = new AbortController();
  registerSingleActionWithSignal(token, 1, abortController.signal);

  const result = await cancel[i](undefined);
  abortController.abort();

  expect(result).toStrictEqual([1]);
});

tests("Do not execute aborted signal", async (i) => {
  const { cancel, token } = createTokens();
  const abortController = new AbortController();
  registerSingleActionWithSignal(token, 1, abortController.signal);

  abortController.abort();
  const result = await cancel[i](undefined);

  expect(result).toStrictEqual([]);
});

tests("Abort during execution return result", async (i) => {
  const { cancel, token } = createTokens();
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

  const result = await cancel[i](undefined);

  expect(result).toStrictEqual([1]);
});

test("Abort during execution return result to first", async () => {
  const { cancel, token } = createTokens();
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

  const result1 = await cancel[0](undefined);
  const result2 = await cancel[1](undefined);

  expect(result1).toStrictEqual([1]);
  expect(result2).toStrictEqual([]);
});

test("Abort during execution return result to both", async () => {
  const { cancel, token } = createTokens();
  const abortController = new AbortController();
  const [action2Start, action2] = createVoidDeferred();
  const [action2pause, unpauseAction2] = createVoidDeferred();
  const { dispose, register } = ensureScope(token);
  register(
    async function action() {
      action2();
      await action2pause;
      abortController.abort();
      return 1;
    },
    { signal: abortController.signal },
  );
  dispose();

  const result1 = cancel[0](undefined);
  const result2 = cancel[1](undefined);
  await action2Start;
  unpauseAction2();

  expect(await result1).toStrictEqual([1]);
  expect(await result2).toStrictEqual([1]);
});

tests("Canceled token scope", async (i) => {
  const { cancel, token } = createTokens();
  await cancel[i](undefined);

  const scope = beginCancellationTokenScope(token);

  expect(scope.isCancelled).toBe(true);
});

test("Canceled token scope both", async () => {
  const { cancel, token } = createTokens();
  await cancel[0](undefined);
  await cancel[1](undefined);

  const scope = beginCancellationTokenScope(token);

  expect(scope.isCancelled).toBe(true);
});

test("Canceled token scope by aborted signal", async () => {
  const { token } = createTokens();

  const scope = token.beginScope(AbortSignal.abort());

  expect(scope.isCancelled).toBe(true);
});

test("Not canceled token scope", async () => {
  const { token } = createTokens();

  const scope = beginCancellationTokenScope(token);

  expect(scope.isCancelled).toBe(false);
});

tests("Simultaneous same tcs cancel return same array", async (i) => {
  const { cancel, token } = createTokens();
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

  const result1 = cancel[i](undefined);
  await action2Start;
  unpauseAction2();
  const result2 = await cancel[i](undefined);

  expect(await result1).toStrictEqual([3, 2, 1]);
  expect(result2).toStrictEqual([3, 2, 1]);
});

test("Simultaneous different tcs cancel return only not already canceled elements", async () => {
  const { cancel, token } = createTokens();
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

  const result0 = cancel[0](undefined);
  await action2Start;
  const result1 = cancel[1](undefined);
  unpauseAction2();

  expect(await result0).toStrictEqual([3, 2, 1]);
  expect(await result1).toStrictEqual([2, 1]);
});

test("Simultaneous different tcs cancel return includes newly registered elements and captures currently executing action", async () => {
  const { cancel, token } = createTokens();
  const { dispose, register } = ensureScope(token);
  const [action2Start, action2] = createVoidDeferred();
  const [action2pause, unpauseAction2] = createVoidDeferred();

  register(createAction(1));
  register(async () => {
    action2();
    await action2pause;
    registerSingleAction(token, 42);
    return 2;
  });
  register(createAction(3));
  dispose();

  const result0 = cancel[0](undefined);
  await action2Start;
  const result1 = cancel[1](undefined);
  await new Promise((r) => setTimeout(r, 0));
  unpauseAction2();

  expect(await result0).toStrictEqual([3, 2, 42, 1]);
  expect(await result1).toStrictEqual([2, 42, 1]);
});

test("Simultaneous different tcs cancel return includes newly registered elements and not captures currently executing action", async () => {
  const { cancel, token } = createTokens();
  const { dispose, register } = ensureScope(token);
  const [action2Start, action2] = createVoidDeferred();
  const [action2pause, unpauseAction2] = createVoidDeferred();

  register(createAction(1));
  register(async () => {
    registerSingleAction(token, 42);
    action2();
    await action2pause;
    return 2;
  });
  register(createAction(3));
  dispose();

  const result0 = cancel[0](undefined);
  await action2Start;
  const result1 = cancel[1](undefined);
  unpauseAction2();

  expect(await result0).toStrictEqual([3, 2, 42, 1]);
  expect(await result1).toStrictEqual([42, 1]);
});
tests("Register during cancellation", async (i) => {
  const { cancel, token } = createTokens();
  const { dispose, register } = ensureScope(token);

  register(createAction(1));
  register(async () => {
    registerSingleAction(token, 42);
    return 2;
  });
  register(createAction(3));
  dispose();

  const result = await cancel[i](undefined);

  expect(result).toStrictEqual([3, 2, 42, 1]);
});

test("Register during cancellation both", async () => {
  const { cancel, token } = createTokens();
  const { dispose, register } = ensureScope(token);

  register(createAction(1));
  register(async () => {
    registerSingleAction(token, 42);
    return 2;
  });
  register(createAction(3));
  dispose();

  const result0 = cancel[0](undefined);
  const result1 = cancel[1](undefined);

  expect(await result0).toStrictEqual([3, 2, 42, 1]);
  expect(await result1).toStrictEqual([3, 2, 42, 1]);
});

test.for([0, 1, 2] as const)("Nested tokens", async (i) => {
  const { cancel, token } = createTokens();
  const { cancel: cancel3, token: token3 } = createAsyncCancellationTokenSource();
  const linkedToken = createLinkedAsyncCancellationToken([token3, token]);

  registerSingleAction(linkedToken, 1);
  registerSingleAction(linkedToken, 2);

  const result = await ([...cancel, cancel3] as const)[i](undefined);

  expect(result).toStrictEqual([2, 1]);
});

test("Can link same token twice", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();
  const linkedToken = createLinkedAsyncCancellationToken([token, token]);

  registerSingleAction(linkedToken, 1);
  registerSingleAction(linkedToken, 2);

  const result = await cancel(undefined);
  expect(result).toStrictEqual([2, 1]);
});

describe("timers", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test(
    "Cancellation order is correct including child registrations (from last to first). " +
      "Cancelling one of the parent ts should cancel child tokens. " +
      "Child cancellation result should be empty array. " +
      "Cancellation another parent ts shouldn't invoke child actions again." +
      "All cancelled tokens should have property isCancelled === true.",
    async () => {
      const { token: token1, cancel: cancel1 } = createAsyncCancellationTokenSource();
      const { token: token2, cancel: cancel2 } = createAsyncCancellationTokenSource();

      const { token: token3, cancel: cancel3 } = createAsyncCancellationTokenSource();
      const token3Linked = createLinkedAsyncCancellationToken([token1, token2, token3]);

      const { token: token4 } = createAsyncCancellationTokenSource();
      const token4Linked = createLinkedAsyncCancellationToken([token1, token2, token4]);

      registerAsyncAction(token1, 1);
      registerAsyncAction(token2, 2);
      registerAsyncAction(token2, 2.1);
      registerAsyncAction(token3Linked, 3);
      registerAsyncAction(token1, 1.1);
      registerAsyncAction(token4Linked, 4);

      const cancellationResultTS1 = cancel1(undefined);
      let cancellationResultTS2: Promise<ReadonlyArray<unknown>>;
      let cancellationResultTS3: Promise<ReadonlyArray<unknown>>;

      setTimeout(() => {
        cancellationResultTS2 = cancel2(undefined);
        cancellationResultTS3 = cancel3(undefined);
      }, 200);

      await vi.runAllTimersAsync();

      const finalResultTS1 = await cancellationResultTS1;
      let finalResultTS2;
      let finalResultTS3;

      setTimeout(async () => {
        finalResultTS2 = await cancellationResultTS2;
        finalResultTS3 = await cancellationResultTS3;
      }, 500);

      await vi.runAllTimersAsync();

      expect(finalResultTS1).toStrictEqual([4, 1.1, 3, 1]);
      expect(finalResultTS2).toStrictEqual([2.1, 2]);
      expect(finalResultTS3).toStrictEqual([]);
      expect(token1.isCancelled).toBe(true);
      expect(token2.isCancelled).toBe(true);
      expect(token3Linked.isCancelled).toBe(true);
      expect(token4Linked.isCancelled).toBe(true);
    },
  );

  test("Cancellation of child token should only cancel itself", async () => {
    const { token: parentToken } = createAsyncCancellationTokenSource();

    const { token, cancel } = createAsyncCancellationTokenSource();
    const linkedToken = createLinkedAsyncCancellationToken([parentToken, token]);

    registerAsyncAction(parentToken, 1);
    registerAsyncAction(linkedToken, 3);

    const cancellationResultTS3 = cancel("reason");

    await vi.runAllTimersAsync();

    const finalResultTS3 = await cancellationResultTS3;

    expect(finalResultTS3).toStrictEqual([3]);
    expect(parentToken.isCancelled).toBe(false);
    expect(token.isCancelled).toBe(true);
    expect(linkedToken.isCancelled).toBe(true);
  });
});
