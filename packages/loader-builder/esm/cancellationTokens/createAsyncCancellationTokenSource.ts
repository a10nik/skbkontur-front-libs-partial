import { createAsyncCancellationTokenSource as createPureAsyncCancellationTokenSource } from "@skbkontur/async-cancellation-token";
import type {
  AsyncCancellationToken as PureAsyncCancellationToken,
  AsyncCancellationTokenScope as PureAsyncCancellationTokenScope,
} from "@skbkontur/async-cancellation-token";
import type { OperationResult } from "@skbkontur/operation-result";
import { createSuccess, isSuccess } from "@skbkontur/operation-result";
import { type AggregateFaultsResult, aggregateOperationResults } from "../aggregate/aggregateOperationResults.js";
import type { WidgetFaultConstraint } from "../public-types.js";
import type { UnexpectedFault } from "../tryExecute/tryExecute.js";
import { tryExecute } from "../tryExecute/tryExecute.js";

export type SuccessfulCancel = Record<PropertyKey, never>;

type RegistrationResult<TFault extends WidgetFaultConstraint> = OperationResult<TFault, SuccessfulCancel>;

export type AsyncCancellationTokenScope<
  TFault extends WidgetFaultConstraint,
  TReason,
> = PureAsyncCancellationTokenScope<RegistrationResult<TFault>, TReason>;

export type AsyncCancellationToken<TFault extends WidgetFaultConstraint, TReason> = PureAsyncCancellationToken<
  RegistrationResult<TFault>,
  TReason
>;

export type AsyncCancellationTokenSource<TFault extends WidgetFaultConstraint, TReason> = {
  readonly token: AsyncCancellationToken<TFault, TReason>;
  readonly cancel: (reason: TReason) => Promise<ReadonlyArray<OperationResult<UnexpectedFault | TFault, void>>>;
};

export const aggregateCancellationFaults = <TFault extends WidgetFaultConstraint>(
  faults: ReadonlyArray<OperationResult<TFault, unknown>>,
): OperationResult<AggregateFaultsResult<TFault, TFault, TFault>, void> =>
  aggregateOperationResults(faults, ({ message }) => message);

export const addTryExecuteToAsyncCancellationToken = <TFault extends WidgetFaultConstraint, TReason>(
  token: AsyncCancellationToken<TFault | UnexpectedFault, TReason>,
): AsyncCancellationToken<TFault, TReason> => ({
  get isCancelled() {
    return token.isCancelled;
  },
  beginScope(signal) {
    const scope = token.beginScope(signal);
    if (scope.isCancelled) {
      return scope;
    }

    return {
      register: (action, options) => scope.register((params) => tryExecute(() => action(params)), options),
      get isCancelled() {
        return scope.isCancelled;
      },
    };
  },
});

export function createAsyncCancellationTokenSource<
  TFault extends WidgetFaultConstraint,
  TReason,
>(): AsyncCancellationTokenSource<TFault, TReason> {
  const { token, cancel } = createPureAsyncCancellationTokenSource<
    RegistrationResult<UnexpectedFault | TFault>,
    TReason
  >();

  return {
    token: addTryExecuteToAsyncCancellationToken(token),
    async cancel(reason) {
      const results = await cancel(reason);
      return results.map((result) => (isSuccess(result) ? createSuccess(undefined) : result));
    },
  };
}
