# aiwarroom-mcp

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-meridianmindx-aiwarroom-mcp-e1fb94f3/badge.svg)](https://www.tensorblock.co/mcp/servers/github-meridianmindx-aiwarroom-mcp-e1fb94f3)

A small, read-only [MCP](https://modelcontextprotocol.io) server for AI model API prices. It answers questions like "what does Claude Sonnet cost per million tokens?", "which models with a 1M context are under $1 input?" and "what would a 30-turn coding agent session cost on these three models?".

Data comes from [AI War Room](https://aiwarroom.online), which tracks API prices for over 300 models, including cache and batch rates, and refreshes them every six hours. The price data is CC BY 4.0.

## Tools

| Tool | What it does |
|---|---|
| `get_model_price` | Prices for one model: input, output, cache read and write, batch, context window. Takes an id like `anthropic/claude-sonnet-5.5` or a name like `gpt-6.2`. |
| `search_models` | Filter by name, provider, maximum input or output price, minimum context, batch support. Sort by price or release date. |
| `estimate_cost` | Cost of a job on up to 10 models: either token counts for one request (with cached input and batch options) or a preset task (`website`, `game`, `bugfix`, `contract`, `meeting`, `blog`, `support`). |

The preset tasks use the same token assumptions as the [agent cost calculator](https://aiwarroom.online/calculators/agent-session-cost/) on the site.

## Install

Claude Code:

```sh
claude mcp add aiwarroom -- npx -y aiwarroom-mcp
```

Other clients, such as Claude Desktop or Cursor:

```json
{
  "mcpServers": {
    "aiwarroom": { "command": "npx", "args": ["-y", "aiwarroom-mcp"] }
  }
}
```

Node 20 or newer.

## What it can reach

Nothing but one URL. The server makes a single kind of network request, a GET of `https://aiwarroom.online/data/prices.json`, cached in memory for an hour. It has no authentication and never touches the filesystem. It takes no URLs or paths as input.

## Prices this server does not cover

It returns one list price per model. Three things can change what you pay, and the site shows each:

- [Time of day](https://aiwarroom.online/off-peak-pricing/). Some models cost about half at certain hours.
- [Prompt length](https://aiwarroom.online/long-context-pricing/). Many models charge more above a token limit.
- [The host](https://aiwarroom.online/host-prices/). Companies charge different prices for the same open-weight model.

Every price change since December 2026 is in [ai-api-price-history](https://github.com/meridianmindx/ai-api-price-history) as CSV.

## Limits

Prices come from the OpenRouter catalogue, which passes through each provider's list price. Providers change prices without notice, so check the provider's own pricing page before you commit budget.

## Development

```sh
npm install
npm test            # unit tests plus a live stdio round trip
OFFLINE=1 npm test  # skip the live test
```

## Glama listing

[![meridianmindx/aiwarroom-mcp MCP server](https://glama.ai/mcp/servers/meridianmindx/aiwarroom-mcp/badges/score.svg)](https://glama.ai/mcp/servers/meridianmindx/aiwarroom-mcp)

The server is listed on [Glama](https://glama.ai/mcp/servers/meridianmindx/aiwarroom-mcp). There you can browse its tools, check its quality score and try it online with the [MCP Inspector](https://glama.ai/mcp/inspector) before installing.

## License

Code: MIT. Price data: CC BY 4.0, [aiwarroom.online](https://aiwarroom.online).

## Privacy policy

The server reads one public file, https://aiwarroom.online/data/prices.json, and nothing else. It sends no data about you or your prompts, keeps no logs, needs no account or API key, and does not touch your files. The request to aiwarroom.online carries only a standard User-Agent header. Full policy: https://aiwarroom.online/privacy/

## Claude Code plugin

This repo is also a Claude Code plugin. It bundles the MCP server and a short skill that tells Claude when to use it:

```
/plugin install aiwarroom --marketplace meridianmindx/aiwarroom-mcp
```

Or add the server directly: `claude mcp add aiwarroom -- npx -y aiwarroom-mcp`.
