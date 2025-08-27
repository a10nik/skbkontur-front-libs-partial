import type { WidgetFaultConstraint } from "@skbkontur/loader-builder";
import type { OperationResult } from "@skbkontur/operation-result";
import { atom, useSetAtom, useStore } from "jotai";
import { type ReactNode, Suspense, useCallback, useMemo } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { DisposeRefreshAtomParamsNoCreate, type DisposeRefreshAtoms } from "./disposeRefreshAtoms.js";
import { CreateRenderParams, useRenderAtoms } from "./hooks.js";
import { Await } from "./Await.js";
import type { ReactRefFn } from "./ReactRefFn.js";
import { TokenCancelledFault } from "./TokenCancelledFault.js";

export type RenderErrorProps = {
  readonly error: unknown;
  readonly retryRender: VoidFunction;
};

type ReactProps<TFault> = {
  readonly fallback: ReactNode;
  readonly renderError: (props: RenderErrorProps) => ReactNode;
  readonly createError: (f: TFault) => Error;
};

const ensureGetDoc = (getDoc: () => HTMLDocument | null) => {
  const doc = getDoc();
  if (!doc) throw Error("unreachable: no doc");
  return doc;
};

export function NonSuspendingRenderComponent<
  DF extends WidgetFaultConstraint,
  F extends WidgetFaultConstraint,
  R extends object,
  P extends Record<string, DisposeRefreshAtoms<unknown>>,
  VD,
>(
  p: DisposeRefreshAtomParamsNoCreate<DF, R, P> & {
    syncParams: VD;
    create: (p: CreateRenderParams<DF, R, P, VD>) => Promise<OperationResult<F, ReactRefFn>>;
  } & ReactProps<NoInfer<F> | TokenCancelledFault>,
): ReactNode {
  const docAtom = useMemo(() => atom<null | HTMLDocument>(null), []);
  const setLastDoc = useSetAtom(docAtom);
  const refCb = useCallback(
    (div: HTMLDivElement | null) => {
      if (div) setLastDoc(div.ownerDocument);
    },
    [setLastDoc],
  );
  const store = useStore();
  const getDocument = useCallback(() => ensureGetDoc(() => store.get(docAtom)), [store, docAtom]);
  const { promise, refresh } = useRenderAtoms({
    cancelReason: p.cancelReason,
    create: p.create,
    getDocument,
    handleCancelFault: p.handleCancelFault,
    parents: p.parents,
    syncParams: p.syncParams,
  });

  return (
    <>
      <div style={{ display: "none" }} ref={refCb} />
      <ErrorBoundary
        fallbackRender={({ error, resetErrorBoundary }) =>
          p.renderError({
            error,
            retryRender: () => {
              refresh();
              resetErrorBoundary();
            },
          })
        }
        resetKeys={[promise]}
      >
        <Suspense fallback={p.fallback}>
          <SuspendingRenderComponent promise={promise} createError={p.createError} />
        </Suspense>
      </ErrorBoundary>
    </>
  );
}

export function SuspendingRenderComponent<F>(props: {
  promise: Promise<OperationResult<F, ReactRefFn>>;
  createError: (f: F) => Error;
}): ReactNode {
  return (
    <Await resolve={props.promise}>
      {(refResult) => {
        if (!refResult.success) throw props.createError(refResult.fault);

        return <div ref={refResult.value} style={{ height: "100%" }} />;
      }}
    </Await>
  );
}
