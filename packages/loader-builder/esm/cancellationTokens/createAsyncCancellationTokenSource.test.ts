import { beginCancellationTokenScope } from "@skbkontur/async-cancellation-token";
import {
  createFailure as createFailureOriginal,
  createSuccess,
  type OperationResult,
} from "@skbkontur/operation-result";
import { expect, test } from "vitest";
import { aggregateOperationFaults } from "../aggregate/aggregateOperationResults.js";
import type { WidgetFaultConstraint } from "../public-types.js";
import { Unexpected } from "../tryExecute/tryExecuteFaultType.js";
import type { AsyncCancellationToken, SuccessfulCancel } from "./createAsyncCancellationTokenSource.js";
import {
  aggregateCancellationFaults,
  createAsyncCancellationTokenSource,
} from "./createAsyncCancellationTokenSource.js";

function ensureScope<TFault extends WidgetFaultConstraint>(token: AsyncCancellationToken<TFault, unknown>) {
  const scope = beginCancellationTokenScope(token);
  if (scope.isCancelled) {
    throw Error("Scope should not be canceled");
  }
  return { dispose: scope.dispose, register: scope.register };
}

function registerSingleAction(
  token: AsyncCancellationToken<WidgetFaultConstraint, unknown>,
  action: () => Promise<OperationResult<WidgetFaultConstraint, SuccessfulCancel>>,
) {
  const { dispose, register } = ensureScope(token);
  register(action);
  dispose();
}
const createFailure = (message: string) => createFailureOriginal({ type: "test", message } as const);

const createFailedAction = (message: string) => async () => createFailure(message);

const succeedAction = async () => createSuccess({});

test("return success", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();

  registerSingleAction(token, succeedAction);

  const result = await cancel(undefined);

  expect(result).toStrictEqual([createSuccess(undefined)]);
});

test("return failure", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();

  registerSingleAction(token, createFailedAction("abc"));

  const result = await cancel(undefined);

  expect(result).toStrictEqual([createFailure("abc")]);
});

test("catch failure", async () => {
  const { cancel, token } = createAsyncCancellationTokenSource();

  registerSingleAction(token, () => {
    throw 123;
  });

  const result = await cancel(undefined);

  expect(result).toStrictEqual([createFailureOriginal({ type: Unexpected, message: "123", error: 123 })]);
});

const aggregateFaults = (...[first, ...rest]: readonly [string, ...ReadonlyArray<string>]) =>
  aggregateOperationFaults([createFailure(first), ...rest.map(createFailure)], ({ message }) => message);

test("aggregate", async () => {
  const tcs = createAsyncCancellationTokenSource();

  registerSingleAction(tcs.token, createFailedAction("abc"));
  registerSingleAction(tcs.token, succeedAction);
  registerSingleAction(tcs.token, createFailedAction("123"));

  const result = await tcs.cancel(undefined);

  expect(aggregateCancellationFaults(result)).toStrictEqual(aggregateFaults("123", "abc"));
});
