import { createSuccess } from "@skbkontur/operation-result";
import type { AsyncCancellationTokenScope } from "./createAsyncCancellationTokenSource.js";

export function convertToAbortSignal({ register }: AsyncCancellationTokenScope<never, unknown>): AbortSignal {
  const abortController = new AbortController();
  register(async () => {
    abortController.abort();
    return createSuccess({});
  });

  return abortController.signal;
}
