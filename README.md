# NSW DoE Policy Chatbot

An AI-powered policy assistant demonstrating **Agentic RAG patterns** for querying NSW Department of Education policies. Built with Next.js 16, OpenAI Agent SDK, and modern observability tooling.

## Live Demo

**[policy-assist-gamma.vercel.app](https://policy-assist-gamma.vercel.app)**

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         AGENTIC RAG WORKFLOW                                │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│   User Query                                                                │
│       │                                                                     │
│       ▼                                                                     │
│   ┌───────────────┐                                                         │
│   │  File Search  │ ──── OpenAI Vector Store (208 NSW DoE Policies)         │
│   └───────────────┘                                                         │
│           │                                                                 │
│           ▼                                                                 │
│   ┌───────────────┐        ┌───────────────────┐                           │
│   │ Grade Docs    │───No──▶│ Transform Query   │──┐                        │
│   │ (Relevance)   │        │ (Policy Terms)    │  │                        │
│   └───────────────┘        └───────────────────┘  │                        │
│           │                                       │                        │
│          Yes                                      │                        │
│           │◀──────────────────────────────────────┘                        │
│           ▼                        Retry with improved query               │
│   ┌───────────────┐                                                         │
│   │ Generate      │                                                         │
│   │ Response      │                                                         │
│   └───────────────┘                                                         │
│           │                                                                 │
│           ▼                                                                 │
│   ┌───────────────┐                                                         │
│   │ Verify        │ ──── Anti-hallucination check                          │
│   │ Grounding     │                                                         │
│   └───────────────┘                                                         │
│           │                                                                 │
│           ▼                                                                 │
│   ┌───────────────┐                                                         │
│   │ Format        │ ──── Clickable policy links [1], [2], etc.             │
│   │ Citations     │                                                         │
│   └───────────────┘                                                         │
│           │                                                                 │
│           ▼                                                                 │
│   Grounded Response with References                                         │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Agentic RAG Patterns

This project implements three key agentic patterns for reliable policy retrieval:

### 1. Corrective RAG Loop

When initial retrieval yields low-relevance results, the agent:

- **Grades** retrieved documents using LLM-as-Judge pattern
- **Transforms** the query with policy-specific terminology
- **Retries** retrieval with the improved query

```typescript
// Example: "phone policy" → "NSW Department of Education mobile device policy procedure telecommunications"
```

### 2. Grounding Verification

Before delivering responses, the agent verifies claims are grounded in source documents:

- Extracts factual statements from the response
- Checks each statement against retrieved policy content
- Flags unsupported claims for regeneration

### 3. Citation Formatting

Responses include clickable citations linking to official policy documents:

- Inline markers `[1]`, `[2]` reference specific policies
- References section with markdown links to NSW DoE Policy Library
- Policy URLs extracted from embedded document metadata

## Features

- **Vector Search**: 208 NSW DoE policies indexed in OpenAI Vector Store
- **Real-time Streaming**: Token-by-token response streaming
- **Rate Limiting**: Per-user quotas via Vercel KV (10/min, 100/day)
- **Observability**: Full trace logging with HoneyHive
- **Authentication**: Clerk-based user authentication
- **Dark Mode**: System-aware theme switching

## Tech Stack

| Layer         | Technology                         |
| ------------- | ---------------------------------- |
| Framework     | Next.js 16 (App Router, Turbopack) |
| AI Agent      | OpenAI Agent SDK + File Search     |
| Auth          | Clerk                              |
| Rate Limiting | Vercel KV (Redis)                  |
| Observability | HoneyHive + OpenTelemetry          |
| Styling       | Tailwind CSS + shadcn/ui           |
| Deployment    | Vercel                             |

## Quick Start

### Prerequisites

- Node.js >= 20.0.0
- npm >= 10.0.0
- Vercel CLI (`npm i -g vercel`)

### Setup

```bash
# Clone repository
git clone https://github.com/MacAttak/policy-assist.git
cd policy-assist

# Install dependencies
npm install

# Link to Vercel project and pull environment variables
vercel link
npm run env:pull

# Run development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

## Environment Variables

| Variable                            | Description                        |
| ----------------------------------- | ---------------------------------- |
| `OPENAI_API_KEY`                    | OpenAI API key                     |
| `OPENAI_VECTOR_STORE_ID`            | Vector Store with policy documents |
| `PRODUCTION_MODEL`                  | Model override (default: gpt-4.1)  |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk public key                   |
| `CLERK_SECRET_KEY`                  | Clerk secret key                   |
| `KV_REST_API_URL`                   | Vercel KV URL                      |
| `KV_REST_API_TOKEN`                 | Vercel KV token                    |
| `HONEYHIVE_API_KEY`                 | HoneyHive observability key        |
| `HONEYHIVE_PROJECT`                 | HoneyHive project name             |

## Policy Extraction

The repository includes a script to extract and load NSW DoE policies:

```bash
# Test with 5 policies
npm run load:policies:test

# Full extraction (208 policies, ~10 minutes)
npm run load:policies
```

Policies are extracted from [education.nsw.gov.au/policy-library](https://education.nsw.gov.au/policy-library) with:

- Ethical rate limiting (2.5s between requests)
- Embedded Policy URLs for citation linking
- Batch upload to OpenAI Vector Store

## Project Structure

```
src/
├── app/
│   ├── api/
│   │   ├── chat/stream/route.ts    # Streaming chat endpoint
│   │   ├── conversation/           # Conversation management
│   │   └── usage/route.ts          # Rate limit stats
│   ├── chat/page.tsx               # Protected chat page
│   └── page.tsx                    # Landing page
├── components/
│   ├── chat-interface.tsx          # Main chat component
│   ├── message-list.tsx            # Message rendering
│   └── ui/                         # shadcn/ui components
├── lib/
│   ├── agent-config.ts             # Agent instructions
│   ├── policy-tools.ts             # Agentic RAG tools
│   ├── rate-limit.ts               # Per-user rate limiting
│   └── honeyhive-client.ts         # Observability
scripts/
└── load-policy-documents.ts        # Policy extraction script
```

## Documentation

- [Architecture Design](docs/architecture.md)
- [Deployment Guide](docs/deployment.md)
- [Security Policy](SECURITY.md)
- [Contributing](CONTRIBUTING.md)

## License

MIT License - see [LICENSE](LICENSE)

## Author

**Daniel McCarthy** - [@MacAttak](https://github.com/MacAttak)
