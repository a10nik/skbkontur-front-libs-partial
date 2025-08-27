import { createFailure, createSuccess, isFailure } from "@skbkontur/operation-result";
import type { OperationFailed, OperationResult } from "@skbkontur/operation-result";
import type { WidgetFaultConstraint } from "../public-types.js";
import { Aggregate } from "./aggregateFaultType.js";

export * as AggregateFaultType from "./aggregateFaultType.js";

export type AggregateFault<
  TFault1 extends WidgetFaultConstraint,
  TFault2 extends WidgetFaultConstraint,
  TFault extends WidgetFaultConstraint,
> = {
  readonly type: typeof Aggregate;
  readonly message: string;
  readonly faults: readonly [TFault1, TFault2, ...ReadonlyArray<TFault>];
};

export type AggregateFaultsResult<
  TFault1 extends WidgetFaultConstraint,
  TFault2 extends WidgetFaultConstraint,
  TFault extends WidgetFaultConstraint,
> = TFault1 | AggregateFault<TFault1, TFault2, TFault>;

function any<T>(arr: T[]): arr is [T, ...T[]] {
  return arr.length > 0;
}

export function aggregateOperationFaults<
  TFault1 extends WidgetFaultConstraint,
  TFault extends WidgetFaultConstraint = never,
>(
  [first, ...other]: readonly [OperationFailed<TFault1>, ...ReadonlyArray<OperationFailed<TFault>>],
  toString: (fault: TFault1 | TFault) => string,
): OperationFailed<AggregateFaultsResult<TFault1, TFault, TFault>> {
  if (!any(other)) {
    return first;
  }

  const [second, ...rest] = other;
  return createFailure({
    type: Aggregate,
    faults: [first.fault, second.fault, ...rest.map((result) => result.fault)],
    message: toString(first.fault),
  });
}

export function aggregateOperationResults<TFault extends WidgetFaultConstraint>(
  results: readonly OperationResult<TFault, unknown>[],
  toString: (fault: TFault) => string,
): OperationResult<AggregateFaultsResult<TFault, TFault, TFault>, void> {
  const faults = results.filter(isFailure);
  return any(faults) ? aggregateOperationFaults(faults, toString) : createSuccess(undefined);
}
