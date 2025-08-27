import type { WidgetFaultConstraint } from "../public-types.js";
import type { AsyncCancellationToken, AsyncCancellationTokenScope } from "./createAsyncCancellationTokenSource.js";

export type TokenWithScope<TFault extends WidgetFaultConstraint, TReason> = AsyncCancellationToken<TFault, TReason> &
  AsyncCancellationTokenScope<TFault, TReason>;

export const mergeTokenWithScope = <TFault extends WidgetFaultConstraint, TReason>(
  token: AsyncCancellationToken<TFault, TReason>,
  scope: AsyncCancellationTokenScope<TFault, TReason>,
): TokenWithScope<TFault, TReason> => ({
  ...token,
  ...scope,
  get isCancelled() {
    return token.isCancelled;
  },
});
