import type { AsyncCancellationToken, AsyncCancellationTokenScope } from "./createAsyncCancellationTokenSource.js";

type CreateScopeResult<TResult, TReason> =
  | (AsyncCancellationTokenScope<TResult, TReason> & {
      readonly isCancelled: false;
      readonly dispose: () => void;
    })
  | {
      readonly isCancelled: true;
    };

export function beginCancellationTokenScope<TResult, TReason>({
  beginScope,
}: AsyncCancellationToken<TResult, TReason>): CreateScopeResult<TResult, TReason> {
  const abortController = new AbortController();
  const scope = beginScope(abortController.signal);
  if (scope.isCancelled) {
    abortController.abort();
    return {
      isCancelled: true,
    };
  }

  return {
    get isCancelled() {
      return scope.isCancelled;
    },
    register: scope.register,
    dispose: () => abortController.abort(),
  };
}
