import { randomBytes } from "node:crypto";
import { catalog } from "./bridge.mjs";

const definitions = {
  availability: ["lrs_url_verify", "url"],
  homepage: ["lrs_domain_site_change", "domain"],
  suppliers: ["lrs_domain_report", "domain"],
  filings: ["lrs_company_filings", "cik"],
  financialTables: ["lrs_document_tables", "url"],
  batchResearch: ["lrs_web_batch", "urls"],
  brokenLinks: ["lrs_url_batch", "urls"],
  portfolio: ["lrs_crypto_portfolio", "wallet_address"],
  risk: ["lrs_crypto_risk", "token_address"],
};

export function planRun({ workflow, targets, fingerprints = {}, maxRunMicroUSDC }) {
  const definition = definitions[workflow];
  if (!Array.isArray(definition) || !Array.isArray(targets) || targets.length < 1 || targets.length > 10 ||
      targets.some((target) => typeof target !== "string" || !target || target.length > 2048) ||
      new Set(targets).size !== targets.length || !Number.isSafeInteger(maxRunMicroUSDC) || maxRunMicroUSDC < 0) {
    throw new Error("Specify a supported workflow, 1–10 unique targets and an integer run budget in micro-USDC.");
  }
  const [name, field] = definition;
  const route = catalog.find((entry) => entry.name === name);
  const units = Math.round(Number(route.price) * 1_000_000);
  const inputs = [];
  if (field === "urls") {
    const size = route.inputSchema.properties.urls.maxItems;
    for (let index = 0; index < targets.length; index += size) inputs.push({ urls: targets.slice(index, index + size) });
  } else {
    for (const target of targets) inputs.push({
      [field]: target,
      ...(workflow === "homepage" && fingerprints[target] ? { previous_fingerprint: fingerprints[target] } : {}),
    });
  }
  const estimatedMicroUSDC = inputs.length * units;
  if (estimatedMicroUSDC > maxRunMicroUSDC) throw new Error("Workflow exceeds the run budget.");
  return { estimatedMicroUSDC, steps: inputs.map((args) => ({ name, args, units })) };
}

// A durable caller-owned reservation must atomically account for all workers and prior runs.
// The wallet client separately validates live quote, network, recipient and its own spend policy.
export async function runAuthorized(configuration, { buyer, reserve, recordAttempt, signal }) {
  if (!signal || typeof reserve !== "function" || typeof recordAttempt !== "function") {
    throw new Error("Recurring execution requires a cancellation signal, budget reservation and private journal.");
  }
  const plan = planRun(configuration);
  signal.throwIfAborted();
  await reserve(plan.estimatedMicroUSDC);
  const outputs = [];
  for (const step of plan.steps) {
    signal.throwIfAborted();
    const recoveryTicket = randomBytes(32).toString("hex");
    await recordAttempt({ name: step.name, recoveryTicket });
    signal.throwIfAborted();
    const response = await buyer.callTool(step.name, { ...step.args, lrsRecoveryTicket: recoveryTicket });
    if (response.isError || !response.paymentResponse?.success) {
      throw new Error("Workflow paused. Check the recorded attempt before retrying or releasing its budget.");
    }
    outputs.push(response.structuredContent?.data);
  }
  return outputs;
}
