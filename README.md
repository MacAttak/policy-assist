# NSW DoE Policy Chatbot

An AI-powered policy assistant demonstrating **Agentic RAG patterns** for querying NSW Department of Education policies. Built with Next.js 16, OpenAI Agent SDK, and modern observability tooling.

## Live Demo

**[policy-assist-gamma.vercel.app](https://policy-assist-gamma.vercel.app)**

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        MULTI-AGENT ORCHESTRATOR                             │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│   User Query                                                                │
│       │                                                                     │
│       ▼                                                                     │
│   ┌───────────────────────────────────────────────────────────────────┐    │
│   │  ORCHESTRATOR AGENT (GPT-5.1, low reasoning)                      │    │
│   │  • Routes to specialized agents via tools                         │    │
│   │  • Maintains conversation context                                 │    │
│   │  • Coordinates multi-step workflow                                │    │
│   └───────────────────────────────┬───────────────────────────────────┘    │
│                                   │                                         │
│       ┌───────────────────────────┼───────────────────────────┐            │
│       │                           │                           │            │
│       ▼                           ▼                           ▼            │
│   ┌─────────────┐         ┌─────────────┐         ┌─────────────────┐     │
│   │  RETRIEVER  │         │   GRADER    │         │   TRANSFORMER   │     │
│   │  AGENT      │         │   AGENT     │         │   AGENT         │     │
│   │             │         │             │         │                 │     │
│   │ Mini + low  │         │ Mini + low  │         │ Mini + low      │     │
│   │ file_search │         │ LLM-judge   │         │ Query rewrite   │     │
│   └─────────────┘         └─────────────┘         └─────────────────┘     │
│                                   │                                         │
│                                   ▼                                         │
│                           ┌─────────────┐                                  │
│                           │  GENERATOR  │                                  │
│                           │  AGENT      │                                  │
│                           │             │                                  │
│                           │ 5.1 + medium│                                  │
│                           │ Response +  │                                  │
│                           │ citations   │                                  │
│                           └──────┬──────┘                                  │
│                                  │                                         │
│                                  ▼                                         │
│                           ┌─────────────┐                                  │
│                           │  VERIFIER   │                                  │
│                           │  AGENT      │                                  │
│                           │             │                                  │
│                           │ 5.1 + high  │                                  │
│                           │ Grounding   │                                  │
│                           │ check       │                                  │
│                           └──────┬──────┘                                  │
│                                  │                                         │
│                                  ▼                                         │
│                           ┌─────────────┐                                  │
│                           │  FORMATTER  │                                  │
│                           │  AGENT      │                                  │
│                           │             │                                  │
│                           │ Mini + low  │                                  │
│                           │ Citation    │                                  │
│                           │ links       │                                  │
│                           └─────────────┘                                  │
│                                  │                                         │
│                                  ▼                                         │
│                        Final Response with                                 │
│                        Verified, Clickable Citations                       │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Agentic RAG Patterns

This project implements a **multi-agent orchestration pattern** with 7 specialized agents:

### 1. Corrective RAG (Self-Correction)

When initial retrieval yields low-relevance results:

- **Grader Agent** (LLM-as-judge) evaluates document relevance semantically
- **Transformer Agent** rewrites queries with policy-specific terminology
- Automatic retry with transformed query (max 2 retries)

### 2. Grounding Verification (Anti-Hallucination)

Before delivering responses:

- **Verifier Agent** (GPT-5.1 + high reasoning) checks every claim against sources
- Flags unsupported statements with confidence scores
- Adds warning banner if verification fails

### 3. Reliable Citations

Citations are processed within the agent workflow (not post-processing):

- **Generator Agent** creates responses with inline markers [1], [2]
- **Formatter Agent** adds clickable markdown links to policy URLs
- Policy URLs extracted from vector store metadata

### Model Selection Strategy

| Agent        | Model   | Reasoning | Purpose                  |
| ------------ | ------- | --------- | ------------------------ |
| Orchestrator | GPT-5.1 | low       | Workflow coordination    |
| Retriever    | Mini    | low       | file_search execution    |
| Grader       | Mini    | low       | Relevance evaluation     |
| Transformer  | Mini    | low       | Query rewriting          |
| Generator    | GPT-5.1 | medium    | Response generation      |
| Verifier     | GPT-5.1 | high      | Grounding verification   |
| Formatter    | Mini    | low       | Citation link formatting |

## Features

- **Vector Search**: 208 NSW DoE policies indexed in OpenAI Vector Store
- **Real-time Streaming**: Token-by-token response streaming
- **Rate Limiting**: Per-user quotas via Vercel KV (10/min, 100/day)
- **Observability**: Full trace logging with HoneyHive
- **Authentication**: Clerk-based user authentication
- **Dark Mode**: System-aware theme switching

## Tech Stack

| Layer         | Technology                               |
| ------------- | ---------------------------------------- |
| Framework     | Next.js 16 (App Router, Turbopack)       |
| AI Agent      | OpenAI Agent SDK + GPT-5.1 + File Search |
| Auth          | Clerk                                    |
| Rate Limiting | Vercel KV (Redis)                        |
| Observability | HoneyHive                                |
| Styling       | Tailwind CSS + shadcn/ui                 |
| Deployment    | Vercel                                   |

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

| Variable                            | Description                                    |
| ----------------------------------- | ---------------------------------------------- |
| `OPENAI_API_KEY`                    | OpenAI API key                                 |
| `OPENAI_VECTOR_STORE_ID`            | Vector Store with policy documents             |
| `FORCE_MODEL`                       | Set to `fast` to use GPT-5 Nano (testing only) |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk public key                               |
| `CLERK_SECRET_KEY`                  | Clerk secret key                               |
| `KV_REST_API_URL`                   | Vercel KV URL                                  |
| `KV_REST_API_TOKEN`                 | Vercel KV token                                |
| `HONEYHIVE_API_KEY`                 | HoneyHive observability key                    |
| `HONEYHIVE_PROJECT`                 | HoneyHive project name                         |
| `HONEYHIVE_ENABLED`                 | Set to `false` to disable HoneyHive exporter   |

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
│   ├── agents/                     # Multi-agent workflow
│   │   ├── orchestrator.ts         # Main coordinator agent
│   │   ├── retriever.ts            # file_search agent
│   │   ├── grader.ts               # LLM-as-judge relevance
│   │   ├── transformer.ts          # Query transformation
│   │   ├── generator.ts            # Response generation
│   │   ├── verifier.ts             # Grounding verification
│   │   ├── formatter.ts            # Citation formatting
│   │   └── schemas.ts              # Zod schemas
│   ├── agent-stream.ts             # Streaming orchestration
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
