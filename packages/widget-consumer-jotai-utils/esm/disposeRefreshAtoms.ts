import { createFailure, createSuccess, type OperationResult } from "@skbkontur/operation-result";
import { atom, type Atom, type Getter, type WritableAtom } from "jotai";
import type { Setter } from "jotai";
import { atomWithLazy, loadable } from "jotai/utils";
import {
  type AsyncCancellationToken,
  type AsyncCancellationTokenScope,
  createAsyncCancellationTokenSource,
  createLinkedAsyncCancellationToken,
  mergeTokenWithScope,
  TokenWithScope,
  type WidgetFaultConstraint,
} from "@skbkontur/loader-builder";
import { convertToken } from "./convertToken.js";
import { type ReactRefFn } from "./ReactRefFn.js";
import { tokenCancelledFault, TokenCancelledFault } from "./TokenCancelledFault.js";

type Reason = typeof REASON;
const REASON = {};
export type SuccessfulToken = AsyncCancellationToken<never, Reason>;

export type DisposableInitResult<T> = {
  value: T;
  token: SuccessfulToken;
};

type DisposableAtoms<T> = {
  asyncValueAtom: Atom<Promise<DisposableInitResult<T>>>;
  mountAtom: Atom<void>;
};

type DisposableValues<X extends Record<string, DisposeRefreshAtoms<unknown>>> = {
  readonly [K in keyof X]: X[K] extends DisposableAtoms<infer T> ? T : never;
};

function createLinkedSuccessfulToken(tokens: [SuccessfulToken, ...SuccessfulToken[]]) {
  const [token1, token2, ...rest] = tokens;
  if (!token2) return token1;
  return createLinkedAsyncCancellationToken([token1, token2, ...rest]);
}
const createSuccessfulTcs = createAsyncCancellationTokenSource<never, Reason>;

const disposableAtoms = <
  T,
  P extends Record<string, DisposeRefreshAtoms<unknown>>,
  CF extends WidgetFaultConstraint,
  R extends object,
>(
  handleCancelFault: (f: CF, get: Getter) => void,
  parentAtoms: P,
  fn: (t: AsyncCancellationToken<CF, R>, get: Getter, values: DisposableValues<P>) => Promise<T>,
  cancelReason: R,
): DisposableAtoms<T> => {
  const lastTcsMutRefAtom = atomWithLazy(() => {
    return {
      async cancel() {},
    };
  });

  const refresherCount = atom(0);
  const refresher = atom(
    (get) => get(refresherCount),
    (_get, set) => {
      set(refresherCount, (x) => x + 1);
    },
  );

  const asyncValueAtom = atom(async (get) => {
    const controller = new AbortController();
    try {
      get(refresher);
      get(mountAtom);
      const box = get(lastTcsMutRefAtom);
      const parentValuesPromise = getAll(
        get,
        mapValues(parentAtoms, (p) => p.asyncValueAtom),
      );

      const ts = createSuccessfulTcs();
      ts.token.beginScope(controller.signal);
      const oldTsCancel = box.cancel;
      box.cancel = async () => {
        await ts.cancel(REASON);
      };

      await oldTsCancel();

      const parentResults = (await parentValuesPromise) as Record<string, DisposableInitResult<unknown>>;

      const parentTokens = Object.values(parentResults).map((p) => p.token);
      const parentValues = mapValues(parentResults, (p) => p.value) as DisposableValues<P>;
      const newToken = createLinkedSuccessfulToken([ts.token, ...parentTokens]);

      const value = await fn(
        convertToken(
          newToken,
          (f) => {
            if (!f.success) handleCancelFault(f.fault, get);

            return createSuccess({});
          },
          () => cancelReason,
        ),
        get,
        parentValues,
      );

      return {
        value: value,
        token: newToken,
      };
    } finally {
      controller.abort();
    }
  });

  const mountAtom = atom(
    (get) => {
      for (const p of Object.values(parentAtoms)) get(p.mountAtom);
    },
    (get, set) => () => {
      const box = get(lastTcsMutRefAtom);
      box.cancel();
      set(refresher);
    },
  );

  mountAtom.onMount = (setSelf) => setSelf();

  return {
    mountAtom,
    asyncValueAtom,
  };
};

export const divRef = (
  scope: AsyncCancellationTokenScope<never, object>,
  document: Document,
): {
  container: HTMLElement;
  ref: ReactRefFn;
} => {
  const div: HTMLElement = document.createElement("div");
  div.style.display = "none";
  document.body.appendChild(div);

  scope.register(async () => {
    if (!div.parentNode) throw new Error("div disposed");
    div.remove();
    return createSuccess({});
  });
  function hide() {
    if (!div.parentNode) {
      // баг в реакт 18: ref(null) зовется 2 раза в компонентах с use(promise) https://7g3c42.csb.app/
      return;
    }
    if (div.parentNode === document.body) {
      // бывает при hot reload
      return;
    }
    div.style.display = "none";
    document.body.appendChild(div);
  }

  function show(container: HTMLElement) {
    if (!div.parentNode) throw new Error("unreachable(show): disposed");
    if (div.parentNode !== document.body) throw new Error("unreachable(show): already visible");
    document.body.removeChild(div);
    div.style.display = "block";
    container.appendChild(div);
  }

  const ref = (el: HTMLElement | null): void => {
    if (el) {
      show(el);
    } else {
      hide();
    }
  };

  return { container: div, ref };
};

type RefreshAtom = WritableAtom<void, [], void>;

function createRefreshAtom<T, D extends Record<string, RefreshAtom>>({
  deps,
  valueAtom,
  refreshSelf,
  needsRefresh,
}: {
  deps: D;
  valueAtom: Atom<Promise<T>>;
  refreshSelf: (get: Getter, set: Setter) => void;
  needsRefresh: (t: T) => boolean;
}) {
  const loadableAtom = loadable(valueAtom);

  const resultAtom = atom(
    (get) => {
      get(loadableAtom);
      return get(valueAtom);
    },
    (get, set) => {
      const loadableRes = get(loadableAtom);
      for (const dep of Object.values(deps)) set(dep);
      if ((loadableRes.state === "hasData" && needsRefresh(loadableRes.data)) || loadableRes.state === "hasError") {
        refreshSelf(get, set);
      }
    },
  );

  return resultAtom;
}

export type DisposeRefreshAtoms<T> = DisposableAtoms<T> & {
  refreshAtom: WritableAtom<void, [], void>;
};

export type CreateParams<
  DF extends WidgetFaultConstraint,
  R extends object,
  P extends Record<string, DisposeRefreshAtoms<unknown>>,
> = {
  token: TokenWithScope<DF, R>;
  get: Getter;
  values: DisposableValues<P>;
};

export type DisposeRefreshAtomParamsNoCreate<
  DF extends WidgetFaultConstraint,
  R extends object,
  P extends Record<string, DisposeRefreshAtoms<unknown>>,
> = {
  handleCancelFault: (f: DF, get: Getter) => void;
  cancelReason: R;
  parents: P;
};

export type DisposeRefreshAtomParams<
  DF extends WidgetFaultConstraint,
  F extends WidgetFaultConstraint,
  R extends object,
  P extends Record<string, DisposeRefreshAtoms<unknown>>,
  T,
> = DisposeRefreshAtomParamsNoCreate<DF, R, P> & {
  create: (p: CreateParams<DF, R, P>) => Promise<OperationResult<F, T>>;
};

export type ResultingDisposeRefreshAtoms<F, T> = DisposeRefreshAtoms<OperationResult<TokenCancelledFault | F, T>>;

export const disposeRefreshAtoms = <
  T,
  P extends Record<string, DisposeRefreshAtoms<unknown>>,
  DF extends WidgetFaultConstraint,
  R extends object,
  F extends WidgetFaultConstraint,
>({
  handleCancelFault,
  parents: parentAtoms,
  create,
  cancelReason,
}: DisposeRefreshAtomParams<DF, F, R, P, T>): ResultingDisposeRefreshAtoms<F, T> => {
  const countAtom = atom(0);
  const dAtoms = disposableAtoms(
    handleCancelFault,
    parentAtoms,
    async (t, get, v) => {
      get(countAtom);
      const c = new AbortController();
      try {
        const scope = t.beginScope(c.signal);
        if (scope.isCancelled) return createFailure(tokenCancelledFault);
        const res = create({ token: mergeTokenWithScope(t, scope), get, values: v });
        return res;
      } finally {
        c.abort();
      }
    },
    cancelReason,
  );
  const refresher = atom(null, (_get, set) => {
    return set(countAtom, (n) => n + 1);
  });

  const refreshValueAtom = createRefreshAtom({
    deps: mapValues(parentAtoms, (p) => p.refreshAtom),
    valueAtom: dAtoms.asyncValueAtom,
    refreshSelf: (_get, set) => set(refresher),
    needsRefresh: (x) => !x.value.success,
  });

  return {
    mountAtom: dAtoms.mountAtom,
    refreshAtom: refresher,
    asyncValueAtom: refreshValueAtom,
  };
};

export type ObjectConstraint = { [k: string]: unknown };
type UnwrapAtoms<T extends { [key: string]: Atom<Promise<unknown>> }> = {
  [K in keyof T]: T[K] extends Atom<Promise<infer X>> ? X : never;
};

function mapValues<T extends Record<string, any>, R>(
  obj: T,
  fn: (value: T[keyof T], key: keyof T) => R,
): { [K in keyof T]: R } {
  const result = {} as { [K in keyof T]: R };
  for (const key in obj) {
    result[key] = fn(obj[key], key);
  }
  return result;
}

async function getAll<T extends { [key: string]: Atom<Promise<unknown>> }>(
  get: Getter,
  atoms: T,
): Promise<UnwrapAtoms<T>> {
  const promises = Object.entries(atoms).map(([k, v]) => [k, get(v)] as const);
  const res: Record<string, unknown> = {};
  for (const [k, v] of promises) {
    res[k] = await v;
  }
  return res as UnwrapAtoms<T>;
}

export type TokenArgs<CF extends WidgetFaultConstraint, R extends object> = {
  handleCancelFault: (f: CF, get: Getter) => void;
  cancelReason: R;
};
