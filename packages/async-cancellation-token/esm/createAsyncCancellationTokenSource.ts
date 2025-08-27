export type Action<TResult, TReason> = (params: { readonly reason: TReason }) => Promise<TResult>;

export type AsyncCancellationTokenScope<TResult, TReason> = {
  readonly register: (action: Action<TResult, TReason>, options?: { readonly signal: AbortSignal }) => void;
};

type CreateScopeResult<TResult, TReason> =
  | (AsyncCancellationTokenScope<TResult, TReason> & {
      readonly isCancelled: false;
    })
  | {
      readonly isCancelled: true;
    };

export type AsyncCancellationToken<TResult, TReason> = {
  readonly isCancelled: boolean;
  readonly beginScope: (signal: AbortSignal) => CreateScopeResult<TResult, TReason>;
};

export type AsyncCancellationTokenSource<TResult, TReason> = {
  readonly token: AsyncCancellationToken<TResult, TReason>;
  readonly cancel: (reason: TReason) => Promise<TResult[]>;
};

const tokenPending = "Pending";
const tokenCancellationRequested = "CancellationRequested";
const tokenCancelled = "Cancelled";

type Actions<TResult, TReason> = ReadonlyArray<{
  readonly action: Action<TResult, TReason>;
  readonly removeListener: () => void;
}>[];

type Scopes = ReadonlyArray<AbortSignal>[];

type Pending<TResult, TReason> = {
  readonly type: typeof tokenPending;
  readonly actions: Actions<TResult, TReason>;
  readonly scopes: Scopes;
};

type CancellationRequested<TResult, TReason> = {
  readonly type: typeof tokenCancellationRequested;
  readonly actions: Actions<TResult, TReason>;
  readonly scopes: Scopes;
  readonly cancelPromise: Promise<ReadonlyArray<TResult>>;
};

type Cancelled<TReason> = {
  readonly type: typeof tokenCancelled;
  readonly reason: TReason;
};

type TokenSourceData<TResult, TReason> =
  | Pending<TResult, TReason>
  | CancellationRequested<TResult, TReason>
  | Cancelled<TReason>;

function isCancelled<TResult, TReason>(tokenData: TokenSourceData<TResult, TReason>): tokenData is Cancelled<TReason> {
  return tokenData.type === tokenCancelled;
}

function isCancellationRequested<TResult, TReason>(
  tokenData: TokenSourceData<TResult, TReason>,
): tokenData is CancellationRequested<TResult, TReason> {
  return tokenData.type === tokenCancellationRequested;
}

function createUnregisterAction(list: unknown[]) {
  return () => (list.length = 0);
}

export function createAsyncCancellationTokenSource<TResult, TReason>(): AsyncCancellationTokenSource<TResult, TReason> {
  const defaultRegisterSignal = new AbortController().signal;
  let state: TokenSourceData<TResult, TReason> = { type: tokenPending, actions: [], scopes: [] };

  return {
    cancel(reason) {
      if (isCancelled(state)) {
        return Promise.resolve([]);
      }

      if (!isCancellationRequested(state)) {
        const { actions, scopes } = state;

        async function runCancel() {
          const cancelResults: TResult[] = [];

          while (true) {
            while (scopes.length) {
              const maybeScope = scopes.pop()!;
              for (const scope of maybeScope) {
                if (!scope.aborted) {
                  await new Promise((resolve) => scope.addEventListener("abort", resolve, { once: true }));
                }
              }
            }

            if (actions.length === 0) {
              state = {
                type: tokenCancelled,
                reason,
              };

              return cancelResults;
            }

            const actionUnit = actions.pop()!;
            for (const { action, removeListener } of actionUnit) {
              try {
                const actionResult = await action({ reason });
                cancelResults.push(actionResult);
              } finally {
                removeListener();
              }
            }
          }
        }

        state = {
          type: tokenCancellationRequested,
          actions,
          scopes,
          cancelPromise: Promise.resolve().then(runCancel),
        };
      }

      return state.cancelPromise.then(([...result]) => [...result]);
    },
    token: {
      beginScope(signal) {
        if (isCancelled(state) || signal.aborted) {
          return { isCancelled: true };
        }

        const scopesUnit = [signal];
        signal.addEventListener("abort", createUnregisterAction(scopesUnit), { once: true });
        state.scopes.push(scopesUnit);

        return {
          register(action, { signal } = { signal: defaultRegisterSignal }): void {
            if (signal.aborted) {
              return;
            }

            if (isCancelled(state)) {
              const { reason } = state;
              setTimeout(() => action({ reason }), 0);
              throw Error(`Can't register ${action} in canceled token.`);
            }

            const actionUnit = [
              { action, removeListener: () => signal.removeEventListener("abort", unregisterAction) },
            ];
            const unregisterAction = createUnregisterAction(actionUnit);
            signal.addEventListener("abort", unregisterAction, { once: true });
            state.actions.push(actionUnit);
          },
          get isCancelled() {
            return signal.aborted;
          },
        };
      },
      get isCancelled() {
        return isCancelled(state) || isCancellationRequested(state);
      },
    },
  };
}
