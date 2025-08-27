import type {
  Action,
  AsyncCancellationToken,
  AsyncCancellationTokenScope,
} from "./createAsyncCancellationTokenSource.js";

class BinarySemaphore {
  private locked: boolean = false;
  private waiters: (() => void)[] = [];

  public async acquire(): Promise<() => void> {
    if (this.locked) {
      await new Promise<void>((resolve) => this.waiters.push(resolve));
    } else {
      this.locked = true;
    }

    return () => {
      if (this.waiters.length > 0) {
        this.waiters.shift()?.();
      } else {
        this.locked = false;
      }
    };
  }
}

function memo<TArgs, TResult>(
  fn: (...args: ReadonlyArray<TArgs>) => Promise<TResult>,
): (...args: ReadonlyArray<TArgs>) => Promise<TResult> {
  let cache: Promise<TResult> | null = null;

  return function (...args) {
    if (cache === null) {
      cache = fn(...args);
      (fn as any) = null;
    }

    return cache;
  };
}

function memoizeAction<TResult, TReason>(
  action: Action<TResult, TReason>,
  signal: AbortSignal,
  semaphore: BinarySemaphore,
) {
  const abortController = new AbortController();
  const listener = () => abortController.abort();

  signal.addEventListener("abort", listener, { once: true });

  const memoizedAction = memo(async ({ reason }: { readonly reason: TReason }) => {
    const releaser = await semaphore.acquire();
    try {
      return await action({ reason });
    } finally {
      releaser();
      signal.removeEventListener("abort", listener);
      abortController.abort();
    }
  });

  return [memoizedAction, abortController.signal] as const;
}

// Чем больше токенов с явными типами вне rest, тем лучше выводится тип итогового результата.
// Но больше двух токенов требовать нельзя, так как у пользователя может быть только два токена.
export function createLinkedAsyncCancellationToken<
  TResult1,
  TReason1,
  TResult2,
  TReason2,
  TResult = unknown,
  TReason = never,
>(
  tokens: readonly [
    AsyncCancellationToken<TResult1, TReason1>,
    AsyncCancellationToken<TResult2, TReason2>,
    ...ReadonlyArray<AsyncCancellationToken<TResult, TReason>>,
  ],
): AsyncCancellationToken<TResult1 & TResult2 & TResult, TReason1 | TReason2 | TReason> {
  const defaultRegisterSignal = new AbortController().signal;
  const semaphore = new BinarySemaphore();

  return {
    beginScope(signal: AbortSignal) {
      const tryScopes = tokens.map((token) => token.beginScope(signal));
      const scopes = tryScopes.filter(
        (
          s,
        ): s is AsyncCancellationTokenScope<TResult1 & TResult2 & TResult, TReason1 | TReason2 | TReason> & {
          readonly isCancelled: true;
        } => !s.isCancelled,
      );
      if (scopes.length != tryScopes.length) {
        return { isCancelled: true };
      }

      return {
        register(action, { signal } = { signal: defaultRegisterSignal }) {
          if (signal.aborted) {
            return;
          }

          const [memoizedAction, internalSignal] = memoizeAction(action, signal, semaphore);
          for (const { register } of scopes) {
            register(memoizedAction, { signal: internalSignal });
          }
        },
        get isCancelled() {
          return scopes.some(({ isCancelled }) => isCancelled);
        },
      };
    },
    get isCancelled() {
      return tokens.some(({ isCancelled }) => isCancelled);
    },
  };
}
