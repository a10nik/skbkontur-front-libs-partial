export * from "./tryExecute/tryExecute.ts";
export { AggregateFaultType, type AggregateFaultsResult } from "./aggregate/aggregateOperationResults.ts";

export type * from "./public-types.ts";

export * from "./importers/importWidgetModule.ts";
export * from "./importers/iframe/importWidgetModuleViaIframe.ts";
export { sendModule } from "./importers/iframe/sendModule.ts";

export * from "./importers/iframe/appendLoadableChild.ts";

export * from "./decorators/withCancellationToken.js";
export * from "./cancellationTokens/mergeTokenWithScope.ts";

export type {
  AsyncCancellationTokenScope,
  AsyncCancellationToken,
  AsyncCancellationTokenSource,
} from "./cancellationTokens/createAsyncCancellationTokenSource.ts";
export {
  createAsyncCancellationTokenSource,
  aggregateCancellationFaults,
} from "./cancellationTokens/createAsyncCancellationTokenSource.ts";
export { convertToAbortSignal } from "./cancellationTokens/convertToAbortSignal.ts";

export { beginCancellationTokenScope, createLinkedAsyncCancellationToken } from "@skbkontur/async-cancellation-token";
