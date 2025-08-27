import { createFailure, createSuccess } from "@skbkontur/operation-result";
import { describe, expect, test } from "vitest";
import { createAsyncCancellationTokenSource } from "../cancellationTokens/createAsyncCancellationTokenSource.js";
import { withCancellationToken } from "./withCancellationToken.js";

// works same as expect.toBe, but with type narrowing of value
function expectToBe<T>(value: unknown, expectValue: T): asserts value is T {
  expect(value).toBe(expectValue);
}

const createResource = () => {
  const resource = {
    isAcquired: false,
    acquire: () => {
      resource.isAcquired = true;
    },
    release: () => {
      resource.isAcquired = false;
    },
  };
  return resource;
};

describe("withCancellationToken", () => {
  test("can create successful render", async () => {
    const parentTokenSource = createAsyncCancellationTokenSource();
    const render = withCancellationToken({
      token: parentTokenSource.token,
      handler: async () => {
        return createSuccess(undefined);
      },
    });
    const renderTokenSource = createAsyncCancellationTokenSource();

    const result = await render({ token: renderTokenSource.token });

    expect(result.success).toBe(true);
  });

  test("disposes resources if render token was cancelled", async () => {
    const parentTokenSource = createAsyncCancellationTokenSource();
    const resource = createResource();
    const render = withCancellationToken({
      token: parentTokenSource.token,
      handler: async ({ token }) => {
        resource.acquire();

        token.register(async () => {
          resource.release();
          return createSuccess({});
        });

        return createSuccess(undefined);
      },
    });

    const renderTokenSource = createAsyncCancellationTokenSource();
    const renderResult = await render({ token: renderTokenSource.token });

    expect(renderResult.success).toBe(true);
    expect(resource.isAcquired).toBe(true);

    await renderTokenSource.cancel(undefined);

    expect(resource.isAcquired).toBe(false);
  });

  test("disposes resources if parent token was cancelled", async () => {
    const parentTokenSource = createAsyncCancellationTokenSource();
    const resource = createResource();
    const render = withCancellationToken({
      token: parentTokenSource.token,
      handler: async ({ token }) => {
        resource.acquire();

        token.register(async () => {
          resource.release();
          return createSuccess({});
        });

        return createSuccess(undefined);
      },
    });

    const renderTokenSource = createAsyncCancellationTokenSource();
    const renderResult = await render({ token: renderTokenSource.token });

    expect(renderResult.success).toBe(true);
    expect(resource.isAcquired).toBe(true);

    await parentTokenSource.cancel(undefined);

    expect(resource.isAcquired).toBe(false);
  });

  test("can handle render failure", async () => {
    const parentTokenSource = createAsyncCancellationTokenSource();
    const resource = createResource();
    const render = withCancellationToken({
      token: parentTokenSource.token,
      handler: async ({ token }) => {
        resource.acquire();

        token.register(async () => {
          resource.release();
          return createSuccess({});
        });

        return createFailure({ type: "test", message: "test" });
      },
    });

    const renderTokenSource = createAsyncCancellationTokenSource();
    const renderResult = await render({ token: renderTokenSource.token });

    expectToBe(renderResult.success, false);
    expect(renderResult.fault.type).toBe("test");
    expect(renderTokenSource.token.isCancelled).toBe(false);
  });

  test("returns aggragate error if render and token's cancel are failed", async () => {
    const parentTokenSource = createAsyncCancellationTokenSource();
    const resource = createResource();
    const render = withCancellationToken({
      token: parentTokenSource.token,
      handler: async ({ token }) => {
        resource.acquire();

        token.register(async () => {
          resource.release();
          return createFailure({ type: "tokenfailure", message: "tokenfailure" });
        });

        return createFailure({ type: "unexpected", message: "renderfailure" });
      },
    });

    const renderTokenSource = createAsyncCancellationTokenSource();
    const renderResult = await render({ token: renderTokenSource.token });

    expect(renderResult.success).toBe(false);
    if (renderResult.success) {
      throw Error(`renderResult shouldn't be successful`);
    }
    expect(renderResult.fault).toStrictEqual({
      type: "aggregate",
      faults: [
        { type: "unexpected", message: "renderfailure" },
        { type: "tokenfailure", message: "tokenfailure" },
      ],
      message: "renderfailure",
    });
  });
});
