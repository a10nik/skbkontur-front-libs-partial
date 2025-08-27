import React from "react";

type Usable<T> = PromiseLike<T> & {
  status?: "pending" | "fulfilled" | "rejected";
  value?: T;
  reason?: unknown;
};

type Use = <T>(usable: Usable<T>) => T;

const reactUse = (React as any)["use"] as Use;
export const use: Use = reactUse
  ? <T>(usable: Usable<T>): T => {
      return reactUse(usable);
    }
  : <T>(usable: Usable<T>): T => {
      if (usable.status === "pending") {
        throw usable;
      } else if (usable.status === "fulfilled") {
        return usable.value as T;
      } else if (usable.status === "rejected") {
        throw usable.reason;
      } else {
        usable.status = "pending";
        usable.then(
          (v) => {
            usable.status = "fulfilled";
            usable.value = v;
          },
          (e) => {
            usable.status = "rejected";
            usable.reason = e;
          },
        );
        throw usable;
      }
    };
