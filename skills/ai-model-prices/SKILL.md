---
name: ai-model-prices
description: Look up current AI model API prices and estimate what a job costs on a given model. Use when the user asks what a model costs, which model is cheapest for a task, or how much prompt caching or batch pricing would save.
---

# AI model prices

Use the `aiwarroom` MCP tools. Prices come from aiwarroom.online, refreshed every six hours, in US dollars per million tokens.

- `get_model_price`: one model's token prices, including cache and batch rates. Pass a name such as "Claude Sonnet 5.5" or an id such as "openai/gpt-5.5".
- `search_models`: find models by name or provider, optionally sorted by price.
- `estimate_cost`: the cost of a preset task (website, game, bugfix, contract, meeting, blog, support) or of explicit token counts, with options for prompt caching, batch pricing and repeats.

When comparing models, run `estimate_cost` for each on the same task instead of comparing per-token prices alone, because caching and output length change the order. Say the price date if the user needs it for a decision, and link https://aiwarroom.online for the full tables.
