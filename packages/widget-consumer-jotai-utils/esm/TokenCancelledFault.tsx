export type TokenCancelledFault = { type: "handler-token-cancelled"; message: string };
export const tokenCancelledFault: TokenCancelledFault = {
  type: "handler-token-cancelled" as const,
  message: "scope cancelled while render is called",
};

