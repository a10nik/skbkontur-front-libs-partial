import type { OperationFailed, OperationResult, OperationSuccess } from "@skbkontur/operation-result";
import { createFailure, createSuccess, isFailure, isSuccess } from "@skbkontur/operation-result";
import type { AsyncCancellationToken } from "../../cancellationTokens/createAsyncCancellationTokenSource.js";
import type { TokenWithScope } from "../../cancellationTokens/mergeTokenWithScope.js";
import { executeWithCancellationToken } from "../../decorators/executeWithCancellationToken.js";
import type { AddCancelFault, AddExecuteWithCancelTokenFault } from "../../decorators/executeWithCancellationToken.js";
import type { WidgetFaultConstraint, WidgetGenericFault, WidgetParamsConstraint } from "../../public-types.js";
import { tryExecute } from "../../tryExecute/tryExecute.js";
import type { UnexpectedFault } from "../../tryExecute/tryExecute.js";
import type { FetchMessage } from "../getFetchMessage.js";
import { getFetchMessage } from "../getFetchMessage.js";
import { importWidgetModuleFromNamespace } from "../importWidgetModuleFromNamespace.js";
import type { WidgetModuleNamespace } from "../importWidgetModuleFromNamespace.js";
import { appendLoadableChild } from "./appendLoadableChild.js";
import {
  IFrameInitialization,
  IFrameInvalidArguments,
  IFrameModuleLoad,
  IFrameNoExport,
  IFrameTimeout,
  IFrameTokenCancelled,
  IFrameUnhandledError,
} from "./IframeImportWidgetModuleFaultType.js";
import { sendModuleEventName } from "./sendModule.js";
import { subscribeToErrors } from "./subscribeToErrors.js";

const iframeCancelReason = {
  type: "iframe-initialization-frailed",
} as const;

export type IFrameCancelReason = typeof iframeCancelReason;

export type ImportWidgetModuleViaIframeWidgetParams<TCancelFault extends WidgetFaultConstraint, TReason> = {
  readonly token: TokenWithScope<TCancelFault, TReason | IFrameCancelReason>;
};

export * as IframeImportWidgetModuleFaultType from "./IframeImportWidgetModuleFaultType.js";

type ImportWidgetModuleViaIFrameFaultType =
  | typeof IFrameInitialization
  | typeof IFrameInvalidArguments
  | typeof IFrameNoExport
  | typeof IFrameTimeout;

type ImportWidgetModuleViaIFramePrivateFault = WidgetGenericFault<ImportWidgetModuleViaIFrameFaultType>;

const createImportFailure = (
  type: ImportWidgetModuleViaIFrameFaultType,
  message: string,
): OperationFailed<ImportWidgetModuleViaIFramePrivateFault> => createFailure({ type, message });

type AddImportWidgetModuleViaIFrameFaultPrivate<
  TConfigureContentWindowFault extends WidgetFaultConstraint,
  TImportModuleFault extends WidgetFaultConstraint,
> =
  | TImportModuleFault
  | TConfigureContentWindowFault
  | UnexpectedFault
  | ImportWidgetModuleViaIFramePrivateFault
  | {
      readonly type: typeof IFrameModuleLoad;
      readonly message: string;
      readonly error: unknown;
      readonly fetchMessage: FetchMessage;
    }
  | {
      readonly type: typeof IFrameUnhandledError;
      readonly message: string;
      readonly error: unknown;
    };

export type AddImportWidgetModuleViaIframeCancelFault<
  TConfigureContentWindowCancelFault extends WidgetFaultConstraint,
  TWidgetCancelFault extends WidgetFaultConstraint,
> = AddCancelFault<TConfigureContentWindowCancelFault | TWidgetCancelFault>;

export type AddImportWidgetModuleViaIFrameFault<
  TConfigureContentWindowCancelFault extends WidgetFaultConstraint,
  TConfigureContentWindowFault extends WidgetFaultConstraint,
  TWidgetCancelFault extends WidgetFaultConstraint,
  TWidgetFault extends WidgetFaultConstraint,
> = AddExecuteWithCancelTokenFault<
  WidgetGenericFault<typeof IFrameTokenCancelled>,
  AddImportWidgetModuleViaIframeCancelFault<TConfigureContentWindowCancelFault, TWidgetCancelFault>,
  AddImportWidgetModuleViaIFrameFaultPrivate<TConfigureContentWindowFault, TWidgetFault>
>;

export const importWidgetModuleViaIframe = <
  TConfigureContentWindowCancelFault extends WidgetFaultConstraint,
  TConfigureContentWindowFault extends WidgetFaultConstraint,
  TWidgetCancelFault extends WidgetFaultConstraint,
  TReason,
  TWidgetParams extends WidgetParamsConstraint,
  TWidgetFault extends WidgetFaultConstraint,
  TWidgetApi,
>({
  token,
  document,
  configureContentWindow,
}: {
  readonly document: Document;
  readonly token: AsyncCancellationToken<
    AddImportWidgetModuleViaIframeCancelFault<TConfigureContentWindowCancelFault, TWidgetCancelFault>,
    TReason
  >;
  readonly configureContentWindow: (params: {
    readonly contentWindow: Window;
    readonly token: TokenWithScope<TConfigureContentWindowCancelFault, TReason | IFrameCancelReason>;
  }) => Promise<
    OperationResult<
      TConfigureContentWindowFault,
      {
        readonly params: TWidgetParams;
        readonly widgetUrl: URL;
      }
    >
  >;
}): Promise<
  OperationResult<
    AddImportWidgetModuleViaIFrameFault<
      TConfigureContentWindowCancelFault,
      TConfigureContentWindowFault,
      TWidgetCancelFault,
      TWidgetFault
    >,
    TWidgetApi
  >
> =>
  executeWithCancellationToken(
    token,
    (message) => ({ type: IFrameTokenCancelled, message }),
    iframeCancelReason,
    async (token) => {
      if (!document) {
        return createImportFailure(IFrameInvalidArguments, `Document '${document}' to attach iframe is invalid`);
      }

      const iframe = document.createElement("iframe");
      await new Promise((resolve) => {
        iframe.addEventListener("load", resolve, { once: true });
        iframe.src = "about:blank";
        document.head.appendChild(iframe);
      });
      token.register(async () => {
        document.head.removeChild(iframe);
        return createSuccess({});
      });

      const { contentWindow } = iframe;
      if (!contentWindow) {
        return createImportFailure(IFrameInitialization, "Iframe has no contentWindow available");
      }

      const unhandledErrorAbortController = new AbortController();
      const unhandledErrorPromise = new Promise<
        OperationFailed<AddImportWidgetModuleViaIFrameFaultPrivate<TConfigureContentWindowFault, TWidgetFault>>
      >((resolve) =>
        subscribeToErrors(
          contentWindow,
          (message, error) => resolve(createFailure({ type: IFrameUnhandledError, message, error })),
          { once: true, passive: true, signal: unhandledErrorAbortController.signal },
        ),
      );

      const configureContentWindowResult = await Promise.race([
        unhandledErrorPromise,
        tryExecute(() => configureContentWindow({ contentWindow, token })),
      ]);
      if (isFailure(configureContentWindowResult)) {
        unhandledErrorAbortController.abort();
        return configureContentWindowResult;
      }

      const { widgetUrl, params } = configureContentWindowResult.value;
      if (!widgetUrl) {
        return createImportFailure(IFrameInvalidArguments, `Widget url '${widgetUrl}' is invalid`);
      }
      if (!params) {
        return createImportFailure(IFrameInvalidArguments, `Params '${params}' are invalid`);
      }

      const receiveNamespaceAbortController = new AbortController();
      type SendModuleInner = WidgetModuleNamespace<
        TWidgetParams & ImportWidgetModuleViaIframeWidgetParams<TWidgetCancelFault, TReason>,
        TWidgetFault,
        TWidgetApi
      >;
      const receiveNamespacePromise = new Promise<OperationSuccess<SendModuleInner>>((resolve) =>
        contentWindow.addEventListener(
          sendModuleEventName,
          (e) => resolve(createSuccess((e as CustomEvent<SendModuleInner>).detail)),
          { once: true, passive: true, signal: receiveNamespaceAbortController.signal },
        ),
      );

      const script = contentWindow.document.createElement("script");
      script.type = "module";
      script.src = widgetUrl.href;
      const appendResult = await appendLoadableChild({
        parent: contentWindow.document.head,
        element: script,
        scope: token,
      });
      if (isFailure(appendResult)) {
        receiveNamespaceAbortController.abort();
        unhandledErrorAbortController.abort();
        return createFailure({
          type: IFrameModuleLoad,
          message: `Failed to append script '${widgetUrl.href}': ${appendResult.fault.message}`,
          error: appendResult.fault,
          fetchMessage: await getFetchMessage(widgetUrl),
        });
      }

      const timeoutAbortController = new AbortController();
      const timeoutPromise = new Promise<OperationFailed<ImportWidgetModuleViaIFramePrivateFault>>((resolve) => {
        const timeout = setTimeout(
          () =>
            resolve(
              createImportFailure(IFrameTimeout, "Iframe inline script initialization timeout. No namespace received."),
            ),
          30 * 1000,
        );
        timeoutAbortController.signal.addEventListener("abort", () => clearTimeout(timeout), { once: true });
      });

      const receiveNamespaceResult = await Promise.race([
        receiveNamespacePromise,
        unhandledErrorPromise,
        timeoutPromise,
      ]);
      timeoutAbortController.abort();
      receiveNamespaceAbortController.abort();
      if (isFailure(receiveNamespaceResult)) {
        unhandledErrorAbortController.abort();
        return receiveNamespaceResult;
      }

      const importModuleResult = importWidgetModuleFromNamespace<
        TWidgetParams & ImportWidgetModuleViaIframeWidgetParams<TWidgetCancelFault, TReason>,
        TWidgetFault,
        TWidgetApi
      >(receiveNamespaceResult.value, widgetUrl, { token, ...params }).then((importModuleResult) => {
        if (isSuccess(importModuleResult)) {
          return importModuleResult;
        }

        const { fault } = importModuleResult;
        switch (fault.type) {
          case "namespace-no-export":
            return createImportFailure(IFrameNoExport, fault.message);
          case "passthrough":
            return createFailure(fault.inner);
        }
      });

      const result = await Promise.race([unhandledErrorPromise, importModuleResult]);
      unhandledErrorAbortController.abort();
      return result;
    },
  );
