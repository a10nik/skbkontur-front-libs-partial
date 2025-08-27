import { type AsyncCancellationToken, type WidgetFaultConstraint } from "@skbkontur/loader-builder";
import { OperationResult } from "@skbkontur/operation-result";

type SuccessfulCancel = Record<PropertyKey, never>;
type RegistrationResult<TFault extends WidgetFaultConstraint> = OperationResult<TFault, SuccessfulCancel>;

export function convertToken<
  F1 extends WidgetFaultConstraint,
  F2 extends WidgetFaultConstraint,
  R1 extends object,
  R2 extends object,
>(
  t: AsyncCancellationToken<F1, R1>,
  convertCancelRes: (f2: RegistrationResult<F2>) => RegistrationResult<F1>,
  convertReason: (r1: R1) => R2,
): AsyncCancellationToken<F2, R2> {
  return {
    get isCancelled() {
      return t.isCancelled;
    },
    beginScope: (sig) => {
      const scope = t.beginScope(sig);
      if (scope.isCancelled)
        return {
          get isCancelled() {
            return scope.isCancelled;
          },
        };
      return {
        get isCancelled() {
          return scope.isCancelled;
        },
        register: (action, opt) => {
          return scope.register(async (r) => {
            const cancelRes2 = await action({ reason: convertReason(r.reason) });
            return convertCancelRes(cancelRes2);
          }, opt);
        },
      };
    },
  };
}
