import type { OperationFailed, OperationResult } from "@skbkontur/operation-result";
import { createFailure, isFailure, isSuccess, tryExecute } from "@skbkontur/operation-result";
import type { WidgetFaultConstraint, WidgetGenericFault, WidgetParamsConstraint } from "../public-types.js";
import type { UnexpectedFault } from "../tryExecute/tryExecute.js";
import type { FetchMessage } from "./getFetchMessage.js";
import { getFetchMessage } from "./getFetchMessage.js";
import { InvalidArguments, ModuleLoadFailed, NoExport } from "./importWidgetModuleFaultType.js";
import { importWidgetModuleFromNamespace } from "./importWidgetModuleFromNamespace.js";

export * as ImportWidgetModuleFaultType from "./importWidgetModuleFaultType.js";

type InvalidArgumentsFault = WidgetGenericFault<typeof InvalidArguments>;

const createInvalidArgumentsFailure = (message: string): OperationFailed<InvalidArgumentsFault> =>
  createFailure({
    type: InvalidArguments,
    message,
  });

export type AddImportWidgetModuleFault<TImportFault extends WidgetFaultConstraint> =
  | TImportFault
  | UnexpectedFault
  | InvalidArgumentsFault
  | WidgetGenericFault<typeof NoExport>
  | {
      readonly type: typeof ModuleLoadFailed;
      readonly message: string;
      readonly error: unknown;
      readonly fetchMessage: FetchMessage;
    };

type Params<TParams extends WidgetParamsConstraint> = {
  readonly widgetUrl: URL;
  readonly params: TParams;
};

export async function importWidgetModule<
  TParams extends WidgetParamsConstraint,
  TFault extends WidgetFaultConstraint,
  TApi,
>({ widgetUrl, params }: Params<TParams>): Promise<OperationResult<AddImportWidgetModuleFault<TFault>, TApi>> {
  if (!widgetUrl) {
    return createInvalidArgumentsFailure(`Widget url '${widgetUrl}' is invalid`);
  }

  if (!params) {
    return createInvalidArgumentsFailure(`Params '${params}' is not an object`);
  }

  if (!params.dependencies) {
    return createInvalidArgumentsFailure(`Dependencies '${params.dependencies}' is not an object`);
  }

  const importNamespaceResult = await tryExecute(
    () => import(/* webpackIgnore: true */ /* @vite-ignore */ widgetUrl.href),
  );
  if (isFailure(importNamespaceResult)) {
    return createFailure({
      type: ModuleLoadFailed,
      message: `Failed to load module '${widgetUrl.href}'`,
      error: importNamespaceResult.fault,
      fetchMessage: await getFetchMessage(widgetUrl),
    });
  }

  const importModuleResult = await importWidgetModuleFromNamespace<TParams, TFault, TApi>(
    importNamespaceResult.value,
    widgetUrl,
    params,
  );
  if (isSuccess(importModuleResult)) {
    return importModuleResult;
  }

  const { fault } = importModuleResult;
  switch (fault.type) {
    case "namespace-no-export":
      return createFailure({ type: NoExport, message: fault.message });
    case "passthrough":
      return createFailure(fault.inner);
  }
}
