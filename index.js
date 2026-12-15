// AI War Room MCP server: read-only AI model API prices from https://aiwarroom.online.
// No auth, no filesystem access. The only network request is a GET of PRICES_URL.
import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

const PRICES_URL = 'https://aiwarroom.online/data/prices.json';
const CACHE_MS = 60 * 60 * 1000;
const VERSION = '0.1.1';

// Preset tasks, the same token assumptions as the calculators on aiwarroom.online.
// S: system/context tokens, u: new input per turn, o: output per turn, r: reasoning per turn, N: turns.
export const TASKS = {
    website: { label: 'Build a 5-page website (coding agent, 25 turns)', S: 18000, u: 2500, o: 1500, r: 1000, N: 25 },
    game: { label: 'Build a simple platformer game (coding agent, 45 turns)', S: 18000, u: 3000, o: 2500, r: 2000, N: 45 },
    bugfix: { label: 'Fix a bug in a big codebase (agent, 30 turns, 6,000 tokens read per turn)', S: 20000, u: 6000, o: 600, r: 2000, N: 30 },
    contract: { label: 'Review a 50-page contract (30,000-token document, 6 Q&A rounds)', S: 32000, u: 200, o: 900, r: 1500, N: 6 },
    meeting: { label: 'Summarise a 1-hour meeting (12,000-token transcript)', S: 13000, u: 100, o: 700, r: 500, N: 2 },
    blog: { label: 'Write a 2,000-word blog post (outline, draft, two edits)', S: 1500, u: 300, o: 3000, r: 1000, N: 4 },
    support: { label: 'Answer one support chat (8 messages, 4,000-token help prompt)', S: 4000, u: 150, o: 200, r: 0, N: 8 }
};

let cache = { at: 0, data: null };

async function prices() {
    if (cache.data && Date.now() - cache.at < CACHE_MS) return cache.data;
    const res = await fetch(PRICES_URL, { headers: { 'User-Agent': `aiwarroom-mcp/${VERSION}` } });
    if (!res.ok) throw new Error(`price feed returned HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data.models)) throw new Error('price feed has no models list');
    cache = { at: Date.now(), data };
    return data;
}

const norm = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

export function findModel(models, query) {
    const q = query.trim().toLowerCase();
    const exact = models.find(m => m.id.toLowerCase() === q);
    if (exact) return { model: exact, others: [] };
    const nq = norm(q);
    const words = q.split(/[^a-z0-9.]+/).filter(Boolean);
    const slug = m => m.id.toLowerCase().split('/').pop();
    const tokens = m => `${m.id} ${m.name}`.toLowerCase().split(/[^a-z0-9.]+/).filter(Boolean);
    // Rank: same slug or name, every query word is a whole word, the slug starts with the query, then a plain substring.
    const rank = m => {
        if (slug(m) === q || norm(slug(m)) === nq || norm(m.name) === nq) return 0;
        const t = tokens(m);
        if (words.length && words.every(w => t.includes(w))) return 1;
        if (norm(slug(m)).startsWith(nq)) return 2;
        if (words.length && words.every(w => t.some(x => x.startsWith(w)))) return 3;
        if (nq.length >= 4 && (norm(m.id).includes(nq) || norm(m.name).includes(nq))) return 4;
        return 9;
    };
    const hits = models.map(m => [rank(m), m]).filter(([r]) => r < 9)
        .sort((a, b) => a[0] - b[0] || b[1].created - a[1].created).map(([, m]) => m);
    return { model: hits[0] ?? null, others: hits.slice(1, 6) };
}

// Closest models when nothing matches, by shared words with the query.
export function suggest(models, query, n = 5) {
    const words = query.toLowerCase().split(/[^a-z0-9.]+/).filter(w => w.length > 1);
    const score = m => {
        const t = `${m.id} ${m.name}`.toLowerCase();
        return words.reduce((s, w) => s + (t.includes(w) ? w.length : 0), 0);
    };
    return models.map(m => [score(m), m]).filter(([s]) => s > 0)
        .sort((a, b) => b[0] - a[0] || b[1].created - a[1].created).slice(0, n).map(([, m]) => m);
}

// Same maths as aiwarroom.online's agent cost calculator (with prompt caching when priced).
export function agentCost(m, { S, u, o, r, N }, cache = true) {
    const pin = m.in / 1e6, pout = m.out / 1e6;
    const cr = m.cr != null ? m.cr / 1e6 : null;
    const cw = m.cw != null ? m.cw / 1e6 : pin;
    let total = 0;
    for (let k = 1; k <= N; k++) {
        const ctx = S + (k - 1) * (u + o) + u;
        if (cache && cr != null) total += k === 1 ? ctx * cw : (ctx - u - o) * cr + (u + o) * cw;
        else total += ctx * pin;
        total += (o + r) * pout;
    }
    return total;
}

export function requestCost(m, { input, output, cached = 0, batch = false }) {
    if (batch && (m.bin == null || m.bout == null)) return null;
    const pin = batch ? m.bin : m.in, pout = batch ? m.bout : m.out;
    const cr = m.cr ?? pin;
    const fresh = Math.max(0, input - cached);
    return (fresh * pin + cached * cr + output * pout) / 1e6;
}

const usd = v => (v == null ? 'n/a' : v >= 1 ? `$${v.toFixed(2)}` : v >= 0.01 ? `$${v.toFixed(3)}` : `$${v.toFixed(5)}`);
const per = v => (v == null ? 'not listed' : `$${v}`);

function describe(m) {
    return [
        `${m.name} (${m.id})`,
        `Input: ${per(m.in)} per 1M tokens`,
        `Output: ${per(m.out)} per 1M tokens`,
        `Cache read: ${per(m.cr)}, cache write: ${per(m.cw)}`,
        `Batch input/output: ${per(m.bin)} / ${per(m.bout)}`,
        `Context: ${m.ctx ? m.ctx.toLocaleString('en-US') : 'unknown'} tokens${m.maxout ? `, max output ${m.maxout.toLocaleString('en-US')}` : ''}`,
        `Open weights: ${m.open ? 'yes' : 'no'}, reasoning: ${m.reasoning ? 'yes' : 'no'}`
    ].join('\n');
}

const text = (t, extra = {}) => ({ content: [{ type: 'text', text: t }], ...extra });
const footer = d => `\n\nPrices as of ${d.updated}, from ${PRICES_URL} (CC BY 4.0, AI War Room). Check the provider's pricing page before committing budget.`;

export function createServer() {
    const server = new McpServer({ name: 'aiwarroom', version: VERSION });

    server.registerTool(
        'get_model_price',
        {
            title: 'Get model price',
            description: 'Look up the API price of one AI model (input, output, cache and batch prices per 1M tokens, context window). Accepts an OpenRouter-style id such as "anthropic/claude-sonnet-5.5" or a name such as "gpt-6.2".',
            inputSchema: z.object({ model: z.string().min(1).max(120).describe('Model id or name') }),
            annotations: { readOnlyHint: true, openWorldHint: true }
        },
        async ({ model }) => {
            const d = await prices();
            const { model: m, others } = findModel(d.models, model);
            if (!m) {
                const close = suggest(d.models, model);
                return text(close.length
                    ? `No model matches "${model}". It may be retired or renamed. Closest current models:\n${close.map(c => `- ${c.name} (${c.id}): input ${per(c.in)}, output ${per(c.out)} per 1M tokens`).join('\n')}${footer(d)}`
                    : `No model matches "${model}". Try search_models with a provider such as anthropic, openai or google.${footer(d)}`);
            }
            const also = others.length ? `\n\nOther matches: ${others.map(x => x.id).join(', ')}` : '';
            return text(describe(m) + also + footer(d), { structuredContent: { model: m, updated: d.updated } });
        }
    );

    server.registerTool(
        'search_models',
        {
            title: 'Search models',
            description: 'Search and filter AI models by name, provider, price and context window, sorted by price or release date. Prices are USD per 1M tokens.',
            inputSchema: z.object({
                query: z.string().max(120).optional().describe('Substring of the model id or name'),
                provider: z.string().max(60).optional().describe('Provider prefix, for example anthropic, openai, google, deepseek'),
                max_input_price: z.number().nonnegative().optional(),
                max_output_price: z.number().nonnegative().optional(),
                min_context: z.number().int().nonnegative().optional().describe('Minimum context window in tokens'),
                needs_batch: z.boolean().optional().describe('Only models with a batch price'),
                sort: z.enum(['input', 'output', 'newest']).optional().describe('Default: output price, cheapest first'),
                limit: z.number().int().min(1).max(50).optional()
            }),
            annotations: { readOnlyHint: true, openWorldHint: true }
        },
        async a => {
            const d = await prices();
            const q = a.query ? norm(a.query) : null;
            let ms = d.models.filter(m =>
                (!q || norm(m.id).includes(q) || norm(m.name).includes(q)) &&
                (!a.provider || m.provider === a.provider.toLowerCase()) &&
                (a.max_input_price == null || m.in <= a.max_input_price) &&
                (a.max_output_price == null || m.out <= a.max_output_price) &&
                (a.min_context == null || m.ctx >= a.min_context) &&
                (!a.needs_batch || m.bin != null));
            const key = { input: m => m.in, output: m => m.out, newest: m => -m.created }[a.sort ?? 'output'];
            ms.sort((x, y) => key(x) - key(y));
            const total = ms.length;
            ms = ms.slice(0, a.limit ?? 15);
            if (!ms.length) return text('No models match those filters.' + footer(d));
            const lines = ms.map(m => `${m.id}: in ${per(m.in)}, out ${per(m.out)}, cache read ${per(m.cr)}, context ${m.ctx || '?'}`);
            return text(`${total} models match; showing ${ms.length}.\n` + lines.join('\n') + footer(d),
                { structuredContent: { total, models: ms, updated: d.updated } });
        }
    );

    server.registerTool(
        'estimate_cost',
        {
            title: 'Estimate cost',
            description: 'Estimate what a job costs on one or more models. Either give token counts for a single request (input, output, optional cached input, optional batch), or a preset task: ' +
                Object.entries(TASKS).map(([k, t]) => `${k} = ${t.label}`).join('; ') + '. Preset tasks use prompt caching where the model has a cache price.',
            inputSchema: z.object({
                models: z.array(z.string().min(1).max(120)).min(1).max(10).describe('Model ids or names'),
                task: z.enum(Object.keys(TASKS)).optional(),
                input_tokens: z.number().int().nonnegative().optional(),
                output_tokens: z.number().int().nonnegative().optional(),
                cached_input_tokens: z.number().int().nonnegative().optional().describe('Part of input_tokens served from the prompt cache'),
                batch: z.boolean().optional().describe('Use batch prices (asynchronous jobs)'),
                repeat: z.number().int().min(1).max(100000000).optional().describe('Multiply by this many requests or tasks')
            }),
            annotations: { readOnlyHint: true, openWorldHint: true }
        },
        async a => {
            if (!a.task && (a.input_tokens == null || a.output_tokens == null))
                return text('Give either task, or both input_tokens and output_tokens.', { isError: true });
            const d = await prices();
            const n = a.repeat ?? 1;
            const rows = [];
            for (const q of a.models) {
                const { model: m } = findModel(d.models, q);
                if (!m) { rows.push({ query: q, error: 'no match' }); continue; }
                const c = a.task ? agentCost(m, TASKS[a.task]) :
                    requestCost(m, { input: a.input_tokens, output: a.output_tokens, cached: a.cached_input_tokens ?? 0, batch: !!a.batch });
                rows.push({ query: q, id: m.id, cost_usd: c == null ? null : c * n, note: c == null ? 'no batch price' : undefined });
            }
            const what = a.task ? TASKS[a.task].label : `${a.input_tokens} input${a.cached_input_tokens ? ` (${a.cached_input_tokens} cached)` : ''} + ${a.output_tokens} output tokens${a.batch ? ', batch' : ''}`;
            const lines = rows.map(r => r.error ? `${r.query}: no matching model` : `${r.id}: ${usd(r.cost_usd)}${r.note ? ` (${r.note})` : ''}`);
            return text(`${what}${n > 1 ? `, x${n}` : ''}\n` + lines.join('\n') + footer(d),
                { structuredContent: { what, repeat: n, results: rows, updated: d.updated } });
        }
    );

    return server;
}
