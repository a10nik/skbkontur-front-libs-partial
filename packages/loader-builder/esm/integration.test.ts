import type {
  CreateWidgetApi,
  CreateWithCancelTokenTypes,
  UnexpectedFault,
  WidgetGenericParams,
} from "@skbkontur/loader-builder";
import { createAsyncCancellationTokenSource, withCancellationToken } from "@skbkontur/loader-builder";
import { createSuccess, ensureSuccess, getValueOrThrow } from "@skbkontur/operation-result";
import { describe, expect, test } from "vitest";
import {
  createWidgetApiExportName,
  importWidgetModuleFromNamespace,
  type WidgetModuleNamespace,
} from "./importers/importWidgetModuleFromNamespace.js";

type Params = WidgetGenericParams<{ readonly expectedDependencyMessage: string }>;
type ImportFault = never;

type RenderTypes = CreateWithCancelTokenTypes<{
  readonly CancelReason: object;
  readonly CancelFault: never;
  readonly Fault: never;
  readonly Params: { readonly text: string };
  readonly Result: string;
}>;

type WidgetApi = {
  readonly render: RenderTypes["RenderFunction"];
};

describe("integration", () => {
  test("dependency and params should be passed and init called", async () => {
    let dependencyPassResult: string | null = null;
    let renderParamPassResult: string | null = null;

    const createWidgetApi: CreateWidgetApi<Params, ImportFault, WidgetApi> = async ({ dependencies }) => {
      dependencyPassResult = dependencies.expectedDependencyMessage;
      const { token: widgetApiToken } = createAsyncCancellationTokenSource<UnexpectedFault, never>();
      return createSuccess({
        render: withCancellationToken({
          token: widgetApiToken,
          async handler(params) {
            renderParamPassResult = params.text;
            return createSuccess("return result");
          },
        }),
      });
    };
    const expectedInitMessage = "hi, michael";
    const expectedDependencyMessage = "vasya";

    const value: WidgetModuleNamespace<Params, ImportFault, WidgetApi> = {
      [createWidgetApiExportName]: createWidgetApi,
    };
    const importResult = await importWidgetModuleFromNamespace<Params, ImportFault, WidgetApi>(
      value,
      new URL("https://missing.dddd.ru/widget.js"),
      { dependencies: { expectedDependencyMessage } },
    );

    const { token: renderToken } = createAsyncCancellationTokenSource<UnexpectedFault, never>();
    const initResult = await getValueOrThrow(importResult).render({ text: expectedInitMessage, token: renderToken });
    ensureSuccess(initResult);

    expect(initResult.value).toBe("return result");
    expect(dependencyPassResult).toBe(expectedDependencyMessage);
    expect(renderParamPassResult).toBe(expectedInitMessage);
  });
});
