import { wrapMCPClientWithPayment } from "@x402/mcp";
import { catalog, matchesQuote, origin } from "./bridge.mjs";

export function createBuyer(mcpClient, paymentClient, { approve, maxCallMicroUSDC, maxSessionMicroUSDC }) {
  const validLimit = (value) => Number.isSafeInteger(value) && value >= 0;
  if (typeof approve !== "function" || !validLimit(maxCallMicroUSDC) || !validLimit(maxSessionMicroUSDC)) {
    throw new Error("Buyer configuration requires an approval callback and integer spending caps in micro-USDC.");
  }

  let reserved = 0;
  return wrapMCPClientWithPayment(mcpClient, paymentClient, {
    async onPaymentRequested({ toolName, arguments: input, paymentRequired }) {
      const route = catalog.find(({ name }) => name === toolName);
      if (!route || !matchesQuote(paymentRequired, route)) return false;
      const { amount } = paymentRequired.accepts[0];
      const cost = Number(amount);
      if (cost > maxCallMicroUSDC || cost > maxSessionMicroUSDC - reserved) return false;
      const authorized = await approve({
        toolName,
        input: Object.fromEntries(Object.entries(input ?? {}).filter(([key]) => key !== "lrsRecoveryTicket")),
        resource: origin + route.path,
        amountMicroUSDC: cost,
      });
      if (authorized !== true || cost > maxSessionMicroUSDC - reserved) return false;
      // Keep the reservation on uncertain settlement or signing failures.
      reserved += cost;
      return true;
    },
  });
}
