import { describe, expect, test } from "vitest";
import { ensureScope } from "./cancellationToken.test.js";
import { createAsyncCancellationTokenSource } from "./createAsyncCancellationTokenSource.js";

const createAction = (message: string) => async () => message;

describe("Pending token", () => {
  test("Correct order of actions", async () => {
    const result: number[] = [];
    const { cancel, token } = createAsyncCancellationTokenSource();

    const { dispose, register } = ensureScope(token);
    register(async () => {
      result.push(1);
      return undefined;
    });
    register(async () => {
      result.push(2);
      return undefined;
    });
    dispose();

    await cancel(undefined);

    expect(result).toStrictEqual([2, 1]);
  });

  test("Correct order of cancel result", async () => {
    const { cancel, token } = createAsyncCancellationTokenSource();
    const { dispose, register } = ensureScope(token);

    register(createAction("1"));
    register(createAction("2"));
    dispose();

    const result = await cancel(undefined);
    expect(result).toStrictEqual(["2", "1"]);
  });
});

describe("Overlapping scopes with canceling token", () => {
  async function createCancelingToken() {
    const { cancel, token } = createAsyncCancellationTokenSource();

    const { dispose } = ensureScope(token);

    const cancelPromise = cancel(undefined);

    return { token, unsuspend: dispose, cancelPromise };
  }

  test("Correct order of actions", async () => {
    const result: number[] = [];
    const { token, unsuspend, cancelPromise } = await createCancelingToken();

    const { dispose, register } = ensureScope(token);
    register(async () => {
      result.push(1);
      return undefined;
    });
    register(async () => {
      result.push(2);
      return undefined;
    });
    unsuspend();
    register(async () => {
      result.push(3);
      return undefined;
    });
    register(async () => {
      result.push(4);
      return undefined;
    });
    dispose();

    await cancelPromise;

    expect(result).toStrictEqual([4, 3, 2, 1]);
  });

  test("Correct order of cancel result", async () => {
    const { token, unsuspend, cancelPromise } = await createCancelingToken();

    const { dispose, register } = ensureScope(token);
    register(createAction("1"));
    register(createAction("2"));
    unsuspend();
    register(createAction("3"));
    register(createAction("4"));
    dispose();

    const result = await cancelPromise;
    expect(result).toStrictEqual(["4", "3", "2", "1"]);
  });
});

describe("Cancel token during scope with registrations", () => {
  test("Correct order of actions", async () => {
    const result: number[] = [];
    const { cancel, token } = createAsyncCancellationTokenSource();

    const { dispose, register } = ensureScope(token);
    register(async () => {
      result.push(1);
      return undefined;
    });
    register(async () => {
      result.push(2);
      return undefined;
    });
    const cancelPromise = cancel(undefined);
    register(async () => {
      result.push(3);
      return undefined;
    });
    register(async () => {
      result.push(4);
      return undefined;
    });
    dispose();

    await cancelPromise;

    expect(result).toStrictEqual([4, 3, 2, 1]);
  });

  test("Correct order of cancel result", async () => {
    const { cancel, token } = createAsyncCancellationTokenSource();

    const { dispose, register } = ensureScope(token);
    register(createAction("1"));
    register(createAction("2"));

    const cancelPromise = cancel(undefined);

    register(createAction("3"));
    register(createAction("4"));
    dispose();

    const result = await cancelPromise;
    expect(result).toStrictEqual(["4", "3", "2", "1"]);
  });
});
