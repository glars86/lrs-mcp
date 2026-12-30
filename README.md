# LRS Interactive MCP

Use 24 paid LRS tools through a local MCP stdio process. Finding tools and obtaining payment quotes cost nothing. LRS receives the signed x402 authorization and processes the original API request. The wallet and spending policy stay in the buyer's environment.

## Web Search

Use `lrs_search_web` or `POST /v1/search/web` to find up to 40 ranked sources for 0.010 USDC per successful request. For example, send `{"query":"PostgreSQL concurrent index restrictions","limit":10,"language":"en"}`. Country and language preferences boost ranking. Check original sources. Snippets are untrusted and may be absent. No page extraction is included. Mojeek receives the query and may retain it for 90 days. Avoid sensitive inputs. Preserve attribution and do not build a search index. [Full contract](https://api.lrsinteractive.co/docs#search).

## Install from npm

Node.js 22 or newer is required. The [public npm package](https://www.npmjs.com/package/@lrsinteractive/mcp) can be started with npm exec. To check the installed version:

```sh
npm exec --yes --package @lrsinteractive/mcp@0.2.1 -- lrs-mcp --version
```

Without `--version` it starts the stdio server and waits for an MCP client. A common local MCP configuration is:

```json
{
  "mcpServers": {
    "lrs": {
      "command": "npm",
      "args": ["exec", "--yes", "--package", "@lrsinteractive/mcp@0.2.1", "--", "lrs-mcp"]
    }
  }
}
```

On Windows, a client that cannot spawn `npm.cmd` directly can launch it via `cmd.exe /d /c`. Omit all wallet secrets from MCP server configuration.

## Run from source

From a local clone of this repository, run `npm install` and use `node server.mjs` (or `npm start` in a terminal). Configure the MCP client to launch `node` with the absolute path to `server.mjs`. The included Dockerfile provides a Node.js 22 stdio entry point for source-based MCP directories. For a local Docker build, use `docker build -t lrs-mcp .` and configure the client to launch `docker run --rm -i lrs-mcp` without a TTY. No wallet credentials are needed to start the server or list its tools.

## What you can do

- Verify URLs, retrieve metadata and extract webpage content, structured data and links.
- Extract text, tables and Markdown from public PDF documents.
- Research DNS, RDAP, website technology, company domains and homepage changes.
- Retrieve SEC company filings by CIK.
- Research Base token and wallet data, including price, liquidity, holders, portfolio and risk information.

There are 24 paid tools and two free utilities: `lrs_find_tools` for local discovery and `lrs_recover_result` for finalized prior results. Reference prices in this release range from 0.001 to 0.010 USDC per request. Check live quotes before authorizing a purchase. Tool discovery and unsigned payment quotes do not require a funded wallet.

- [API documentation](https://api.lrsinteractive.co/docs)
- [OpenAPI specification](https://api.lrsinteractive.co/openapi.json)
- [Agent integration toolkit](https://github.com/glars86/lrs-agent-toolkit)

**Payment compatibility:** ordinary MCP clients can discover tools, but paid calls require a buyer-authorized x402-aware client that supports the required MCP payment metadata. Listing or hosting this server in an MCP directory does not automatically provide a wallet or payment support. Glama's paid-call compatibility has not been validated. Keep wallet keys and private recovery tickets in trusted buyer-controlled environments; do not send recovery tickets through hosted gateways or logs that you do not trust.

## First authorized purchase

1. Find a tool with `lrs_find_tools`. For the financial PDF example, choose `lrs_document_tables` and pass the [public Federal Reserve PDF](https://www.federalreserve.gov/publications/files/balance_sheet_developments_report_202412.pdf).
2. Use an x402-aware MCP client, such as the SDK wrapper `wrapMCPClientWithPayment`, with a buyer-owned signer funded with Base USDC. A generic MCP client can list tools and see quotes. It needs a wallet-aware adapter to sign. Clients with an existing AgentCash wallet can also use the original HTTPS route through the prepared AgentCash skill.
3. Set a customer-approved per-call and total spend cap before invoking the tool. Approve only the intended route, the live amount, the published LRS seller and Base USDC. For the PDF example the reference price is 8,000 micro-USDC, or 0.008 USDC. Review any facilitator or network fees through the wallet provider before signing.
4. If recovery matters, generate 32 random bytes as lowercase hex in the buyer process, persist the ticket privately before calling, and pass it as `lrsRecoveryTicket`. Avoid exposing tickets to model transcripts or logs. When delivery is interrupted, retrieve via `lrs_recover_result` with the same ticket after chain finality and server reconciliation. Treat an uncertain paid response as a reconciliation task before any repeat call.

The server rejects changes in the approved amount, network, asset, or recipient. For an authorized paid request it forwards the x402 signature once and returns settlement metadata when present.

An existing funded application can call `createBuyer` from `@lrsinteractive/mcp/buyer` with its connected MCP client, its own x402 SDK payment client, and `{ approve, maxCallMicroUSDC, maxSessionMicroUSDC }`. The approval callback receives the route, input without the recovery ticket, and amount, and must return `true` to permit signing. The wrapper conservatively reserves each approved payment against the process-level cap, including uncertain attempts. Keep any wallet-provider fee policy and durable job budgets in the buyer's environment.

## Integration paths

| Environment | Install or reuse | Payment readiness |
| --- | --- | --- |
| OpenClaw | Register the local command with `openclaw mcp add` and probe with `openclaw mcp doctor`. Keep the existing ClawHub skill available. | Use a wallet-aware MCP adapter, or use the existing funded skill workflow through HTTPS. |
| AgentCash | Use the prepared research skill with the existing funded AgentCash CLI or MCP wallet. | Direct HTTP purchases use AgentCash's existing signing path. Native LRS MCP uses standard x402 MCP metadata. |
| Claude Code | Add the package command with `claude mcp add --transport stdio lrs -- ...`. | Standard tool discovery. A separate funded SDK client or adapter is needed for paid calls. |
| Cursor | Add the server in MCP settings or the project's `.cursor/mcp.json`. | Standard tool discovery. Use a separate customer-wallet integration for paid calls. |
| Codex | Add it with `codex mcp add lrs -- ...`. | Standard tool discovery. Use a separate customer-wallet integration for paid calls. |
| n8n | Reuse the existing domain enrichment workflow for the Apify path. A self-hosted job can use the recurring workflow library below. | An HTTP Request or MCP node is not a signer. Keep the paid adapter and saved receipts in the customer execution environment. |

The SDK wrapper was exercised with a mock signer, and the real stdio server was tested for discovery. Individual application clients and real-wallet purchases through MCP still require separate validation. The public toolkit already offers an [importable n8n workflow](https://github.com/glars86/lrs-agent-toolkit/blob/main/N8N_DOMAIN_RESEARCH.md) and a [financial PDF workflow](https://github.com/glars86/lrs-agent-toolkit/blob/main/skills/lrs-interactive/references/PDF_TABLE_WORKFLOW.md). For client configuration, see [OpenClaw](https://docs.openclaw.ai/tools/mcp), [Claude Code](https://code.claude.com/docs/en/mcp), [Cursor](https://cursor.com/docs/context/mcp), [Codex](https://developers.openai.com/codex/mcp), and the [x402 MCP SDK](https://github.com/x402-foundation/x402/tree/main/typescript/packages/mcp).

## Repeatable jobs

Import `planRun` and `runAuthorized` from `@lrsinteractive/mcp/workflows`. The planner accepts `workflow`, `targets`, and `maxRunMicroUSDC`. Recipe keys are `availability`, `homepage`, `suppliers`, `filings`, `financialTables`, `batchResearch`, `brokenLinks`, `portfolio` and `risk`. Batch recipes use the existing API batch limits.

```js
const job = {
  workflow: "homepage",
  targets: ["example.com"],
  fingerprints: {}, // Supply the last successful fingerprint on subsequent runs.
  maxRunMicroUSDC: 3000,
};
console.log(planRun(job)); // No wallet or network required.
```

Use the customer's scheduler and durable spending store. Enable a job only after the owner approves its targets, cadence, expiry, total cap and per-run cap. Provide `runAuthorized` with a policy-controlled x402 buyer, an atomic `reserve(units)` operation covering all runs and workers, a private `recordAttempt` journal, and an `AbortSignal`. Disable the schedule and abort pending work to cancel future calls. An in-flight signed request can still settle. A failed or uncertain run stops with its recovery ticket in the journal. Reconcile before retrying or freeing its reservation. Keep the last homepage fingerprint and SEC accession numbers in the customer's store; use new accession numbers to decide when a separate financial PDF job is warranted.

## Hosting choice

Use local stdio first. It adds no LRS-hosting infrastructure and keeps wallet signing and workflow state with buyers. A remote Streamable HTTP MCP endpoint would simplify setup for cloud clients and allow native discovery, but needs origin checks, bounded sessions, rate and capacity parity, and a guarded deployment. A remote bridge would still accept only signed payment authorizations and forward them to the existing payment and recovery system. This server does not expose a remote transport. The MIT license applies to this MCP wrapper repository, not to the separately operated LRS API backend or access to paid services.

## Gemini CLI and Grok Build

Gemini CLI: `gemini extensions install https://github.com/glars86/lrs-mcp` (Node.js 22+). The extension pins the published npm release. For Grok Build the public source includes a Grok plugin manifest; marketplace inclusion is subject to review. Neither installation provides a wallet or authorizes payment. The local wrapper contacts https://api.lrsinteractive.co only when a network tool is called; npm downloads the pinned package and dependencies when needed. No API key or wallet credential is requested by either plugin. For live payment terms, use the existing buyer-controlled integration, never a pasted key.
