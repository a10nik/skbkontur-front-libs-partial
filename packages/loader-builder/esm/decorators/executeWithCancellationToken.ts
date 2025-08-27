import { beginCancellationTokenScope, createLinkedAsyncCancellationToken } from "@skbkontur/async-cancellation-token";
import { createFailure, isFailure } from "@skbkontur/operation-result";
import type { OperationResult } from "@skbkontur/operation-result";
import type { AggregateFaultsResult } from "../aggregate/aggregateOperationResults.js";
import { aggregateOperationFaults } from "../aggregate/aggregateOperationResults.js";
import type { AsyncCancellationToken } from "../cancellationTokens/createAsyncCancellationTokenSource.js";
import {
  addTryExecuteToAsyncCancellationToken,
  createAsyncCancellationTokenSource,
} from "../cancellationTokens/createAsyncCancellationTokenSource.js";
import { mergeTokenWithScope } from "../cancellationTokens/mergeTokenWithScope.js";
import type { TokenWithScope } from "../cancellationTokens/mergeTokenWithScope.js";
import type { WidgetFaultConstraint } from "../public-types.js";
import { tryExecute } from "../tryExecute/tryExecute.js";
import type { UnexpectedFault } from "../tryExecute/tryExecute.js";

export type AddCancelFault<TCancelFault extends WidgetFaultConstraint> = TCancelFault | UnexpectedFault;

export type AddExecuteWithCancelTokenFault<
  TCanceledFault extends WidgetFaultConstraint,
  TCancelFault extends WidgetFaultConstraint,
  TFault extends WidgetFaultConstraint,
> =
  | TCanceledFault
  | AggregateFaultsResult<
      TFault | UnexpectedFault,
      AddCancelFault<TCancelFault> | UnexpectedFault,
      AddCancelFault<TCancelFault> | UnexpectedFault
    >;

export async function executeWithCancellationToken<
  TCanceledFault extends WidgetFaultConstraint,
  TFailedCancelReason,
  TCancelFault extends WidgetFaultConstraint,
  TOuterCancelReason,
  TFault extends WidgetFaultConstraint,
  TResult,
>(
  parentToken: AsyncCancellationToken<AddCancelFault<NoInfer<TCancelFault>>, TOuterCancelReason>,
  getCanceledFault: (message: string) => TCanceledFault,
  failureCancelReason: TFailedCancelReason,
  handler: (
    token: TokenWithScope<TCancelFault, TOuterCancelReason | TFailedCancelReason>,
  ) => Promise<OperationResult<TFault, TResult>>,
): Promise<OperationResult<AddExecuteWithCancelTokenFault<TCanceledFault, TCancelFault, TFault>, TResult>> {
  if (parentToken.isCancelled) {
    return createFailure(getCanceledFault("Token is cancelled"));
  }

  const { token, cancel } = createAsyncCancellationTokenSource<TCancelFault, TFailedCancelReason>();
  const linkedToken = createLinkedAsyncCancellationToken([addTryExecuteToAsyncCancellationToken(parentToken), token]);

  const scope = beginCancellationTokenScope(linkedToken);
  if (scope.isCancelled) {
    return createFailure(getCanceledFault("Canceled scope returned for not canceled token"));
  }

  const tokenWithScope = mergeTokenWithScope(linkedToken, scope);

  const importResult = await tryExecute(() => handler(tokenWithScope));

  scope.dispose();

  if (isFailure(importResult)) {
    const cancelResults = await cancel(failureCancelReason);
    return aggregateOperationFaults([importResult, ...cancelResults.filter(isFailure)], ({ message }) => message);
  }

  if (parentToken.isCancelled) {
    return createFailure(getCanceledFault("Token was canceled during run to completion"));
  }

  return importResult;
}
