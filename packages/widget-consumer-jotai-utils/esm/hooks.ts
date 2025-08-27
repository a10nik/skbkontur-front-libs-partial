import type { Atom } from "jotai";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { atomWithLazy } from "jotai/utils";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type CreateParams,
  type DisposeRefreshAtomParamsNoCreate,
  disposeRefreshAtoms,
  type DisposeRefreshAtoms,
} from "./disposeRefreshAtoms.js";
import { type WidgetFaultConstraint } from "@skbkontur/loader-builder";
import { type OperationResult } from "@skbkontur/operation-result";
import { type TokenCancelledFault } from "./TokenCancelledFault.js";
import { type ReactRefFn } from "./ReactRefFn.js";

function useSyncedAtom<T>(val: T): Atom<T> {
  const valAtom = useMemo(
    () =>
      atomWithLazy<T>(() => {
        throw "not set";
      }),
    [],
  );
  const setter = useSetAtom(valAtom);
  useEffect(() => setter(val), [val]);
  return valAtom;
}

const NOT_INITED = Symbol();
const eternalPromise: Promise<never> = {
  [Symbol.toStringTag]: "eternal promise from @skbkontur/widget-consumer-jotai-utils",
  then: () => eternalPromise,
  catch: () => eternalPromise,
  finally: () => eternalPromise,
};

function useAtomAfterMount<T, U>(atom: Atom<Promise<T>>, getValue: (x: T) => U): Promise<U> {
  const store = useStore();
  const [state, setState] = useState(NOT_INITED as typeof NOT_INITED | Promise<U>);
  const handle = useCallback(() => {
    setState(store.get(atom).then(getValue));
  }, [store, atom, getValue]);

  useEffect(() => {
    handle();
    const unsub = store.sub(atom, () => {
      handle();
    });
    return unsub;
  }, [atom, handle]);
  if (state === NOT_INITED) return eternalPromise;
  return state;
}

export function useDisposeRefreshAtoms<T>(a: DisposeRefreshAtoms<T>): {
  promise: Promise<T>;
  refresh: VoidFunction;
} {
  useAtomValue(a.mountAtom);
  const promise = useAtomAfterMount(
    a.asyncValueAtom,
    useCallback((res) => res.value, []),
  );
  const refresh = useSetAtom(a.refreshAtom);
  return { refresh, promise };
}

export type CreateParamsWithSyncParams<
  DF extends WidgetFaultConstraint,
  R extends object,
  P extends Record<string, DisposeRefreshAtoms<unknown>>,
  VD,
> = CreateParams<DF, R, P> & { syncParams: VD };

export function useMountDisposeRefreshAtoms<
  DF extends WidgetFaultConstraint,
  F extends WidgetFaultConstraint,
  R extends object,
  P extends Record<string, DisposeRefreshAtoms<unknown>>,
  VD,
  V,
>(
  p: DisposeRefreshAtomParamsNoCreate<DF, R, P> & {
    syncParams: VD;
    create: (p: CreateParamsWithSyncParams<DF, R, P, VD>) => Promise<OperationResult<F, V>>;
  },
): DisposeRefreshAtoms<OperationResult<F | TokenCancelledFault, V>> {
  const paramsAtom = useSyncedAtom(p.syncParams);
  const dra = useMemo(
    () =>
      disposeRefreshAtoms({
        parents: p.parents,
        cancelReason: p.cancelReason,
        handleCancelFault: p.handleCancelFault,
        create: (cp: CreateParams<DF, R, P>) => {
          return p.create({ ...cp, syncParams: cp.get(paramsAtom) });
        },
      }),
    [p.cancelReason, p.handleCancelFault, p.parents, p.create],
  );
  useAtomValue(dra.mountAtom);
  return dra;
}

export type CreateRenderParams<
  DF extends WidgetFaultConstraint,
  R extends object,
  P extends Record<string, DisposeRefreshAtoms<unknown>>,
  VD,
> = CreateParams<DF, R, P> & { syncParams: VD; document: HTMLDocument };

export function useRenderAtoms<
  DF extends WidgetFaultConstraint,
  F extends WidgetFaultConstraint,
  R extends object,
  P extends Record<string, DisposeRefreshAtoms<unknown>>,
  VD,
>(
  p: DisposeRefreshAtomParamsNoCreate<DF, R, P> & {
    syncParams: VD;
    create: (p: CreateRenderParams<DF, R, P, VD>) => Promise<OperationResult<F, ReactRefFn>>;
    getDocument: () => HTMLDocument;
  },
): {
  promise: Promise<OperationResult<F | TokenCancelledFault, ReactRefFn>>;
  refresh: VoidFunction;
} {
  const paramsAtom = useSyncedAtom(p.syncParams);
  const renderDra = useMemo(
    () =>
      disposeRefreshAtoms({
        parents: p.parents,
        cancelReason: p.cancelReason,
        handleCancelFault: p.handleCancelFault,
        create: (cp: CreateParams<DF, R, P>) => {
          return p.create({ ...cp, syncParams: cp.get(paramsAtom), document: p.getDocument() });
        },
      }),
    [p.cancelReason, p.handleCancelFault, p.parents, p.create, p.getDocument],
  );
  return useDisposeRefreshAtoms(renderDra);
}
