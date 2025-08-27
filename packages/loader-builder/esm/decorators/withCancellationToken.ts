import { createLinkedAsyncCancellationToken } from "@skbkontur/async-cancellation-token";
import type { OperationResult } from "@skbkontur/operation-result";
import type {
  AsyncCancellationToken,
  AsyncCancellationTokenSource,
} from "../cancellationTokens/createAsyncCancellationTokenSource.js";
import type { TokenWithScope } from "../cancellationTokens/mergeTokenWithScope.js";
import type { WidgetFaultConstraint, WidgetGenericFault } from "../public-types.js";
import type { AddCancelFault, AddExecuteWithCancelTokenFault } from "./executeWithCancellationToken.js";
import { executeWithCancellationToken } from "./executeWithCancellationToken.js";

export const HandlerTokenCancelled = "handler-token-cancelled";

export const handlerTokenCancelReason = {
  type: "handler-token-cancel-reason",
} as const;

export type HandlerTokenCancelReason = typeof handlerTokenCancelReason;

type AddParams<TCancelFault extends WidgetFaultConstraint, TCancelReason, TParams extends object> = Omit<
  TParams,
  "token"
> & {
  readonly token: AsyncCancellationToken<AddCancelFault<TCancelFault>, TCancelReason>;
};

type AddFault<
  TCancelFault extends WidgetFaultConstraint,
  TFault extends WidgetFaultConstraint,
> = AddExecuteWithCancelTokenFault<WidgetGenericFault<typeof HandlerTokenCancelled>, TCancelFault, TFault>;

type RenderFunction<
  TCancelFault extends WidgetFaultConstraint,
  TCancelReason,
  TParams extends object,
  TFault extends WidgetFaultConstraint,
  TResult,
> = (
  params: AddParams<TCancelFault, TCancelReason, TParams>,
) => Promise<OperationResult<AddFault<TCancelFault, TFault>, TResult>>;

type CancelReasonConstraint = object;

type CreateWithCancelTokenTypesConstraint = {
  readonly CancelFault: WidgetFaultConstraint;
  readonly CancelReason: CancelReasonConstraint;
  readonly Params: object;
  readonly Fault: WidgetFaultConstraint;
  readonly Result: unknown;
};

export type CreateWithCancelTokenTypes<T extends CreateWithCancelTokenTypesConstraint> = {
  readonly CancelFault: AddCancelFault<T["CancelFault"]>;
  readonly Params: AddParams<T["CancelFault"], T["CancelReason"], T["Params"]>;
  readonly Fault: AddFault<T["CancelFault"], T["Fault"]>;
  readonly AsyncCancellationTokenSource: () => AsyncCancellationTokenSource<
    AddCancelFault<T["CancelFault"]>,
    T["CancelReason"]
  >;
  readonly RenderFunction: RenderFunction<T["CancelFault"], T["CancelReason"], T["Params"], T["Fault"], T["Result"]>;
};

export const withCancellationToken =
  <
    TCancelFault extends WidgetFaultConstraint,
    TParentCancelReason extends CancelReasonConstraint,
    TCancelReason extends CancelReasonConstraint,
    TParams extends object,
    TFault extends WidgetFaultConstraint,
    TResult,
  >({
    token: parentToken,
    handler,
  }: {
    token: AsyncCancellationToken<AddCancelFault<NoInfer<TCancelFault>>, TParentCancelReason>;
    handler: (
      params: Omit<TParams, "token"> & {
        readonly token: TokenWithScope<TCancelFault, TParentCancelReason | TCancelReason | HandlerTokenCancelReason>;
      },
    ) => Promise<OperationResult<TFault, TResult>>;
  }): RenderFunction<TCancelFault, TCancelReason, TParams, TFault, TResult> =>
  (params) =>
    executeWithCancellationToken(
      createLinkedAsyncCancellationToken([parentToken, params.token]),
      (message) => ({ type: HandlerTokenCancelled, message }),
      handlerTokenCancelReason,
      (token) => handler({ ...params, token }),
    );
