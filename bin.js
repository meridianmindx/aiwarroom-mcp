#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { createServer } from './index.js';

await createServer().connect(new StdioServerTransport());
