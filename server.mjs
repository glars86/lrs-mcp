#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { callTool, listTools, utilityTools } from "./bridge.mjs";

const version = "0.2.0";
if (process.argv.includes("--version")) {
  process.stdout.write(`${version}\n`);
  process.exit(0);
}

const server = new Server({ name: "lrs-mcp", version }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: [...listTools(), ...utilityTools()] }));
server.setRequestHandler(CallToolRequestSchema, ({ params }) => callTool(params));
await server.connect(new StdioServerTransport());
