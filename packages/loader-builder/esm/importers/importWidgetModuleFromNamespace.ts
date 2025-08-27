import type { OperationFailed, OperationResult } from "@skbkontur/operation-result";
import { createFailure, isSuccess } from "@skbkontur/operation-result";
import type { CreateWidgetApi, WidgetFaultConstraint, WidgetGenericFault } from "../public-types.js";
import type { WidgetParamsConstraint } from "../public-types.js";
import { tryExecute, type UnexpectedFault } from "../tryExecute/tryExecute.js";

export const createWidgetApiExportName = "createWidgetApi";

type NoExportFault = WidgetGenericFault<"namespace-no-export">;

const createNoExportFailure = (message: string): OperationFailed<NoExportFault> =>
  createFailure({
    type: "namespace-no-export",
    message,
  });

type ImportWidgetModuleFromNamespaceFault<TFault> =
  | NoExportFault
  | {
      readonly type: "passthrough";
      readonly inner: TFault | UnexpectedFault;
    };

export type WidgetModuleNamespace<
  TParams extends WidgetParamsConstraint,
  TImportFault extends WidgetFaultConstraint,
  TApi,
> = {
  readonly [createWidgetApiExportName]: CreateWidgetApi<TParams, TImportFault, TApi>;
};

export async function importWidgetModuleFromNamespace<
  TParams extends WidgetParamsConstraint,
  TImportFault extends WidgetFaultConstraint,
  TApi,
>(
  namespace: WidgetModuleNamespace<TParams, TImportFault, TApi>,
  widgetUrl: URL,
  params: TParams,
): Promise<OperationResult<ImportWidgetModuleFromNamespaceFault<TImportFault>, TApi>> {
  if (!namespace) {
    return createNoExportFailure(`Module '${widgetUrl}' has no namespace`);
  }

  const createWidgetApi = namespace[createWidgetApiExportName];
  if (!createWidgetApi) {
    return createNoExportFailure(
      `Namespace '${JSON.stringify(namespace)}' doesn't have '${createWidgetApiExportName}' export`,
    );
  }

  if (typeof createWidgetApi !== "function") {
    return createNoExportFailure(`Export '${createWidgetApiExportName}' is not a function: '${createWidgetApi}'`);
  }

  const createWidgetApiResult = await tryExecute(() => createWidgetApi(params));
  if (isSuccess(createWidgetApiResult)) {
    return createWidgetApiResult;
  }

  return createFailure({
    type: "passthrough",
    inner: createWidgetApiResult.fault,
  });
}
