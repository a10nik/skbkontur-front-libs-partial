import { createFailure, createSuccess, type OperationResult } from "@skbkontur/operation-result";
import type { AsyncCancellationTokenScope } from "../../cancellationTokens/createAsyncCancellationTokenSource.js";

type Args = {
  readonly parent: HTMLElement;
  readonly element: HTMLElement;
  readonly scope: AsyncCancellationTokenScope<never, unknown>;
};

export function appendLoadableChild({ parent, element, scope }: Args): Promise<OperationResult<ErrorEvent, void>> {
  const controller = new AbortController();
  const signal = controller.signal;
  signal.addEventListener("abort", () => parent.removeChild(element), { once: true });

  return new Promise((resolve) => {
    const loadListener = () => {
      element.removeEventListener("error", errorListener);
      scope.register(async () => {
        controller.abort();
        return createSuccess({});
      });

      resolve(createSuccess(undefined));
    };
    const errorListener = (error: ErrorEvent) => {
      element.removeEventListener("load", loadListener);
      controller.abort();
      resolve(createFailure(error));
    };

    element.addEventListener("load", loadListener, { once: true });
    element.addEventListener("error", errorListener, { once: true });

    parent.appendChild(element);
  });
}
