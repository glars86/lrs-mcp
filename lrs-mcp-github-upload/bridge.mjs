import { readFileSync } from "node:fs";
import { MCP_PAYMENT_META_KEY, MCP_PAYMENT_RESPONSE_META_KEY } from "@x402/mcp";

export const origin = "https://api.lrsinteractive.co";
const { payment: identity, routes } = JSON.parse(readFileSync(new URL("./catalog.json", import.meta.url), "utf8"));
export const catalog = routes;
const ticketPattern = "^[0-9a-f]{64}$";
const ticket = new RegExp(ticketPattern);
const tools = new Map(catalog.map((route) => [route.name, route]));

function result(data, isError = false, meta) {
  return {
    content: [{ type: "text", text: JSON.stringify(data) }],
    structuredContent: data,
    isError,
    ...(meta ? { _meta: meta } : {}),
  };
}

function decode(value) {
  return JSON.parse(Buffer.from(value, "base64").toString("utf8"));
}

function units(price) {
  const [whole, fraction = ""] = price.split(".");
  return BigInt(whole + fraction.padEnd(6, "0"));
}

function allowed(terms, route) {
  return terms?.scheme === "exact" && terms.network === identity.network &&
    terms.asset?.toLowerCase() === identity.asset.toLowerCase() &&
    terms.payTo?.toLowerCase() === identity.payTo.toLowerCase() &&
    /^\d+$/.test(terms.amount ?? "") && BigInt(terms.amount) === units(route.price);
}

export function matchesQuote(quote, route) {
  return quote?.x402Version === 2 && quote.resource?.url === origin + route.path &&
    Array.isArray(quote.accepts) && quote.accepts.length === 1 && allowed(quote.accepts[0], route);
}

export function listTools() {
  return catalog.map(({ name, title, description, inputSchema, price }) => ({
      name, title, description: `${description} Base USDC reference price: ${price}. Requires buyer authorization.`,
      inputSchema: {
        ...inputSchema,
        properties: {
          ...inputSchema.properties,
          lrsRecoveryTicket: {
            type: "string", pattern: ticketPattern,
            description: "Optional customer-generated random 32-byte hex ticket. Keep private and reuse only to retrieve this result.",
          },
        },
      },
  }));
}

export function findTools(query) {
  const stopWords = new Set(["a", "an", "the", "and", "of", "in", "for", "to", "my", "with"]);
  const terms = [...new Set(query.toLowerCase().match(/[a-z0-9]+/g) ?? [])].filter((word) => !stopWords.has(word));
  return catalog.map((route) => {
    const words = new Set(`${route.title} ${route.description}`.toLowerCase().match(/[a-z0-9]+/g));
    return { route, score: terms.filter((term) => words.has(term)).length };
  }).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, 5)
    .map(({ route }) => ({ name: route.name, title: route.title, priceUSDC: route.price }));
}

export function utilityTools() {
  return [{
    name: "lrs_find_tools",
    description: "Find available LRS tools for a task and see their reference prices. Free, local and keyword-based.",
    inputSchema: { type: "object", properties: { query: { type: "string", minLength: 1, maxLength: 240 } }, required: ["query"] },
  }, {
    name: "lrs_recover_result",
    description: "Read a finalized prior result with its original private LRS recovery ticket. No payment.",
    inputSchema: { type: "object", properties: { ticket: { type: "string", pattern: ticketPattern } }, required: ["ticket"] },
  }];
}

export async function callTool({ name, arguments: args = {}, _meta }, request = fetch) {
  if (name === "lrs_find_tools") {
    return typeof args.query === "string" && args.query.length <= 240
      ? result({ matches: findTools(args.query) }) : result({ error: "Invalid search query" }, true);
  }
  const recovering = name === "lrs_recover_result";
  const route = tools.get(name);
  if (!recovering && !route) return result({ error: "Unknown tool" }, true);

  const { lrsRecoveryTicket, ...body } = args;
  const recoveryTicket = recovering ? args.ticket : lrsRecoveryTicket;
  const payment = _meta?.[MCP_PAYMENT_META_KEY];
  const url = origin + (recovering ? "/v1/recovery/result" : route.path);
  if ((recovering || recoveryTicket !== undefined) && !ticket.test(recoveryTicket ?? "")) {
    return result({ error: "Invalid recovery ticket" }, true);
  }
  if (payment !== undefined && (recovering || payment?.x402Version !== 2 ||
      payment.resource?.url !== url || !allowed(payment.accepted, route))) {
    return result({ error: "Payment metadata does not match this tool and its pinned quote." }, true);
  }
  const headers = { "content-type": "application/json" };
  if (recoveryTicket) headers["x-lrs-recovery-ticket"] = recoveryTicket;
  if (payment) headers["payment-signature"] = Buffer.from(JSON.stringify(payment)).toString("base64");

  try {
    const response = await request(url, {
      method: "POST", headers, redirect: "error", signal: AbortSignal.timeout(90_000),
      ...(recovering ? {} : { body: JSON.stringify(body) }),
    });
    if (response.status === 402 && !payment && !recovering) {
      const quote = decode(response.headers.get("payment-required"));
      const accepts = quote.accepts?.filter((terms) => allowed(terms, route));
      if (quote.x402Version === 2 && quote.resource?.url === url && accepts?.length) {
        return result({ ...quote, accepts }, true);
      }
      return result({ error: "Live quote differs from this package. Check current API pricing before proceeding." }, true);
    }
    const receipt = response.headers.get("payment-response");
    const meta = receipt && { [MCP_PAYMENT_RESPONSE_META_KEY]: decode(receipt) };
    if (!response.ok) {
      return result({
        status: response.status,
        error: payment ? "Paid request did not complete. Reconcile the receipt before any retry." :
          recovering && response.status === 404 ? "Finalized result is unavailable for this ticket." : "LRS request did not complete.",
      }, true, meta);
    }
    try {
      return result({ data: await response.json() }, false, meta);
    } catch {
      return result({ error: "LRS returned unreadable data. Reconcile before any paid retry." }, true, meta);
    }
  } catch {
    return result({
      error: payment ? "Payment or delivery status is uncertain. Reconcile before any retry." : "Unable to read the LRS response.",
    }, true);
  }
}
