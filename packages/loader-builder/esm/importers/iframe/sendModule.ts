import type { WidgetFaultConstraint, WidgetParamsConstraint } from "../../public-types.js";
import type { WidgetModuleNamespace } from "../importWidgetModuleFromNamespace.js";
import type { ImportWidgetModuleViaIframeWidgetParams } from "./importWidgetModuleViaIframe.js";

export const sendModuleEventName = "send-widget-module";

export function sendModule<
  TCancelFault extends WidgetFaultConstraint,
  TReason,
  TParams extends WidgetParamsConstraint & ImportWidgetModuleViaIframeWidgetParams<TCancelFault, TReason>,
  TFault extends WidgetFaultConstraint,
  TApi,
>(module: WidgetModuleNamespace<TParams, TFault, TApi>): void {
  const event = new CustomEvent(sendModuleEventName, { detail: module });
  dispatchEvent(event);
}
