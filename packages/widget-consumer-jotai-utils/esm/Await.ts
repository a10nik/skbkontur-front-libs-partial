import type { ReactNode } from "react";
import { use } from "./use.js";

export function Await<T>(props: { resolve: Promise<T>; children: (t: T) => ReactNode }): ReactNode {
  const res = use(props.resolve);
  return props.children(res);
}
