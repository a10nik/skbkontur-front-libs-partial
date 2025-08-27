import type { AsyncCancellationToken, UnexpectedFault } from "@skbkontur/loader-builder";
import { createFailure, createSuccess, type OperationFailed, type OperationResult } from "@skbkontur/operation-result";
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  type CreateParamsWithSyncParams,
  useMountDisposeRefreshAtoms,
  type TokenCancelledFault,
  tokenCancelledFault,
  divRef,
  type ReactRefFn,
  useRenderAtoms,
  type DisposeRefreshAtoms,
  type CreateRenderParams,
  NonSuspendingRenderComponent,
  type RenderErrorProps,
  SuspendingRenderComponent,
} from "../esm/index.js";
import { Suspense, useCallback, useMemo, useState } from "react";
import { ErrorBoundary } from "react-error-boundary";

const moduleFault = { type: "module-id-too-long" as const, message: "module id too long" };
const renderFault = { type: "render-id-too-long" as const, message: "render id too long" };
type ModuleFault = typeof moduleFault | typeof tokenCancelledFault;
type RenderFault = typeof renderFault | typeof tokenCancelledFault;
type Reason = {};

type ModuleToken = AsyncCancellationToken<never, Reason>;
type RenderToken = AsyncCancellationToken<never, Reason>;

let globalModuleCount = 0;
let globalRenderCount = 0;

function warnWithAlert(s: string): void {
  alert(s);
}

function delay(_tag: string) {
  return new Promise((res) => setTimeout(res, 200));
}

type RenderParams = { renderId: string; token: RenderToken; container: HTMLElement };

const importWidgetModule = async (mp: { moduleId: string; token: ModuleToken }) => {
  const debugDiv = document.getElementById("debug-ul")!;
  const controller = new AbortController();
  try {
    const child = document.createElement("li");
    child.innerText = `module ${mp.moduleId}`;
    debugDiv.appendChild(child);
    if (globalModuleCount >= 1) {
      warnWithAlert("trying to init 2 modules at once:\n" + debugDiv.innerText);
    }
    globalModuleCount++;
    await delay(`before init, module ${mp.moduleId}`);
    if (mp.moduleId.length > 20) {
      globalModuleCount--;
      child.remove();
      return createFailure(moduleFault) as OperationFailed<ModuleFault>;
    }
    const scope = mp.token.beginScope(controller.signal);
    await delay(`after scope, module ${mp.moduleId}`);
    let moduleDisposed = false;
    if (scope.isCancelled) {
      globalModuleCount--;
      moduleDisposed = true;
      child.remove();
      return createFailure(tokenCancelledFault);
    }
    scope.register(async () => {
      if (moduleDisposed) {
        warnWithAlert("trying to dispose module when module is over");
      }
      await delay(`before cancel, module ${mp.moduleId}`);
      if (moduleDisposed) {
        warnWithAlert("trying to dispose module when module is over");
      }
      globalModuleCount--;
      child.remove();
      return createSuccess({});
    });

    return createSuccess({
      render: async (rp: RenderParams) => {
        const controller = new AbortController();
        try {
          const child = document.createElement("li");
          child.innerText = `render ${rp.renderId}`;
          debugDiv.appendChild(child);
          if (globalRenderCount >= 1) {
            warnWithAlert("trying to init 2 renders at once");
          }
          if (globalModuleCount < 1) {
            warnWithAlert("trying to init render when module is over");
          }
          globalRenderCount++;

          if (rp.renderId.length > 20) {
            globalRenderCount--;
            child.remove();
            return createFailure(renderFault);
          }
          const scope = rp.token.beginScope(controller.signal);
          if (scope.isCancelled) {
            globalRenderCount--;
            child.remove();
            return createFailure(tokenCancelledFault);
          }
          rp.container.innerText = `${mp.moduleId}/${rp.renderId}`;
          scope.register(async () => {
            if (moduleDisposed) {
              warnWithAlert("trying to dispose module when module is over");
            }
            await delay(`before cancel, render ${rp.renderId}`);
            if (moduleDisposed) {
              warnWithAlert("trying to dispose module when module is over");
            }
            globalRenderCount--;
            child.remove();
            return createSuccess({});
          });

          return createSuccess(undefined);
        } finally {
          controller.abort();
        }
      },
    });
  } finally {
    controller.abort();
  }
};

type ImportWidgetModuleRes = Awaited<ReturnType<typeof importWidgetModule>>;

// minimal-sdk
const cancelReason = {};
const noParents = {};
type DomainModuleParams = { moduleId: string };
const createModule = async ({
  syncParams,
  token,
}: CreateParamsWithSyncParams<UnexpectedFault, {}, {}, DomainModuleParams>) => {
  return importWidgetModule({ moduleId: syncParams.moduleId, token });
};

const useModuleDra = (
  p: DomainModuleParams & { handleCancelFault: (f: UnexpectedFault) => void },
): DisposeRefreshAtoms<ImportWidgetModuleRes> => {
  const syncParams = useMemo(() => ({ moduleId: p.moduleId }), [p.moduleId]);
  return useMountDisposeRefreshAtoms({
    syncParams,
    handleCancelFault: p.handleCancelFault,
    parents: noParents,
    cancelReason,
    create: createModule,
  });
};

type DomainRenderParams = { renderId: string };
type CreateParams = CreateRenderParams<
  UnexpectedFault,
  {},
  {
    moduleRes: DisposeRefreshAtoms<ImportWidgetModuleRes>;
  },
  DomainRenderParams
>;

const createRender = async ({
  values: { moduleRes },
  document,
  syncParams,
  token,
}: CreateParams): Promise<OperationResult<ModuleFault | RenderFault, ReactRefFn>> => {
  if (!moduleRes.success) return moduleRes;
  const { container, ref } = divRef(token, document);
  const renderRes = await moduleRes.value.render({ ...syncParams, container, token });
  if (!renderRes.success) return renderRes;
  return createSuccess(ref);
};

type AllFaults = RenderFault | ModuleFault | TokenCancelledFault;
const createError = (e: AllFaults) => Error(JSON.stringify(e));
const renderError = ({ retryRender }: RenderErrorProps) => (
  <div>
    Error <button onClick={retryRender}>Retry</button>
  </div>
);
const fallback = "Loading";

const NonSuspendingRenderComponent1 = (
  p: DomainRenderParams & {
    handleCancelFault: (f: UnexpectedFault) => void;
    moduleDra: DisposeRefreshAtoms<ImportWidgetModuleRes>;
  },
) => {
  const parents = useMemo(() => ({ moduleRes: p.moduleDra }), [p.moduleDra]);
  const syncParams = useMemo(() => ({ renderId: p.renderId }), [p.renderId]);

  return (
    <NonSuspendingRenderComponent
      parents={parents}
      syncParams={syncParams}
      cancelReason={cancelReason}
      create={createRender}
      createError={createError}
      fallback={fallback}
      handleCancelFault={p.handleCancelFault}
      renderError={renderError}
    />
  );
};

// alternative render sdk

const useRenderDra = (
  p: DomainRenderParams & {
    handleCancelFault: (f: UnexpectedFault) => void;
    moduleDra: DisposeRefreshAtoms<ImportWidgetModuleRes>;
    document: HTMLDocument;
  },
) => {
  const parents = useMemo(() => ({ moduleRes: p.moduleDra }), [p.moduleDra]);
  const syncParams = useMemo(() => ({ renderId: p.renderId }), [p.renderId]);
  const getDocument = useCallback(() => p.document, [p.document]);

  return useRenderAtoms({
    cancelReason,
    parents,
    getDocument,
    handleCancelFault: p.handleCancelFault,
    syncParams: syncParams,
    create: createRender,
  });
};

// alternative consumer

function NonSuspendingRenderComponent2(props: {
  document: HTMLDocument;
  handleCancelFault: (f: UnexpectedFault) => void;
  renderId: string;
  moduleDra: DisposeRefreshAtoms<ImportWidgetModuleRes>;
}) {
  const { promise, refresh } = useRenderDra({ ...props });
  return (
    <ErrorBoundary
      fallbackRender={({ error, resetErrorBoundary }) =>
        renderError({
          error,
          retryRender: () => {
            refresh();
            resetErrorBoundary();
          },
        })
      }
      resetKeys={[promise]}
    >
      <Suspense fallback={fallback}>
        <SuspendingRenderComponent createError={createError} promise={promise} />
      </Suspense>
    </ErrorBoundary>
  );
}

// consumer
const WidgetModule = ({ type }: { type: "hooks" | "component" }) => {
  const [moduleId, setModuleId] = useState(1);
  const [renderId, setRenderId] = useState(1);
  const [renderOn, setRenderOn] = useState(true);

  const moduleDra = useModuleDra({
    moduleId: moduleId.toString(),
    handleCancelFault: console.warn,
  });

  return (
    <>
      <div>
        <button onClick={() => setModuleId((x) => x + 1)}>module++</button>
        <br />
        <input type="checkbox" checked={renderOn} onChange={() => setRenderOn((x) => !x)} />
        <button onClick={() => setRenderId((x) => x + 1)}>render++</button>
      </div>
      {renderOn && type === "component" && (
        <NonSuspendingRenderComponent1
          moduleDra={moduleDra}
          renderId={renderId.toString()}
          handleCancelFault={console.warn}
        />
      )}
      {renderOn && type === "hooks" && (
        <NonSuspendingRenderComponent2
          document={document}
          moduleDra={moduleDra}
          renderId={renderId.toString()}
          handleCancelFault={console.warn}
        />
      )}
      <ul id="debug-ul" />
    </>
  );
};

const Wrapper = ({ type }: { type: "hooks" | "component" }) => <WidgetModule type={type} />;

const meta: Meta = {
  component: Wrapper,
};

export default meta;

type Story = StoryObj;

export const HooksSdk: Story = {
  args: { type: "hooks" },
};

export const ComponentSdk: Story = {
  args: { type: "component" },
};
