import type { OperationResult } from "@skbkontur/operation-result";

export type WidgetGenericFault<TType extends string> = {
  readonly type: TType;
  readonly message: string;
};

export type WidgetFaultConstraint = WidgetGenericFault<string>;

export type WidgetDependenciesConstraint = object;

export type WidgetGenericParams<TDependencies extends WidgetDependenciesConstraint> = {
  readonly dependencies: TDependencies;
};

export type WidgetParamsConstraint = WidgetGenericParams<WidgetDependenciesConstraint>;

export type CreateWidgetApi<
  TParams extends WidgetParamsConstraint,
  TFault extends WidgetFaultConstraint,
  TWidgetApi,
> = (param: TParams) => Promise<OperationResult<TFault, TWidgetApi>>;
