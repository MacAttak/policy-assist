# PolicyAssist - Architecture Design

## NSW DoE Policy Chatbot with Agentic RAG

**Version:** 2.0
**Date:** November 2024
**Author:** Daniel McCarthy

---

## Executive Summary

This document outlines the architecture for PolicyAssist, an AI-powered policy assistant demonstrating **Agentic RAG patterns** for querying NSW Department of Education policies. The system leverages OpenAI's Agent SDK with File Search to provide accurate, grounded responses with proper citations.

The architecture implements three key agentic patterns: **Corrective RAG**, **Grounding Verification**, and **Citation Formatting** to ensure reliable policy retrieval and response generation.

### Architectural Philosophy

Built on the principle of **intelligent retrieval**—using multiple feedback loops to ensure responses are grounded in source documents. Each pattern demonstrates production-grade decision-making focused on accuracy, reliability, and user trust.

---

## 1. System Purpose

PolicyAssist serves three core objectives:

**Functional Goal**: Answer questions about NSW Department of Education policies with high accuracy and proper citations to official documents.

**Technical Demonstration**: Showcase expertise in building production AI systems with Agentic RAG patterns (Corrective RAG, Grounding Verification, Citation Formatting).

**User Experience**: Provide an engaging, conversational interface with clickable policy references linking to official sources.

---

## 2. Design Principles

The architecture follows these principles:

- **Agentic RAG**: Multi-step retrieval with feedback loops for improved accuracy
- **Grounded Responses**: All claims verified against source documents
- **Citation Transparency**: Every response includes clickable policy references
- **Observable by Default**: Full trace logging with HoneyHive for debugging
- **Security in Depth**: Multi-layer security with authentication, rate limiting, and input validation
- **Cost Protected**: Authentication, rate limiting, and conversation state management

---

## 3. Technology Stack

| Component            | Technology                | Rationale                                                    |
| -------------------- | ------------------------- | ------------------------------------------------------------ |
| **Frontend**         | Next.js 16 + App Router   | Modern React framework, server components, streaming support |
| **UI Library**       | shadcn/ui + Tailwind CSS  | Beautiful, accessible components with full customization     |
| **Authentication**   | Clerk                     | Enterprise-grade auth, handles user management, JWT tokens   |
| **AI Agent**         | OpenAI Agent SDK          | Production agent framework with tool orchestration           |
| **LLM**              | GPT-4.1                   | Advanced model with strong instruction following             |
| **RAG**              | OpenAI File Search        | Managed vector search with 208 NSW DoE policies indexed      |
| **Observability**    | HoneyHive + OpenTelemetry | Full trace logging for debugging and optimization            |
| **State Management** | Vercel KV (Redis)         | Serverless Redis for conversation state and rate limiting    |
| **Deployment**       | Vercel                    | Edge deployment, zero-config, excellent DX                   |

---

## 4. Agentic RAG Architecture

### 4.1 High-Level Workflow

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

### 4.2 Agentic Pattern 1: Corrective RAG Loop

When initial retrieval yields low-relevance results, the agent employs a corrective feedback loop:

**Document Grading (LLM-as-Judge)**:

```typescript
// Grade retrieved documents for relevance
const gradeResult = await gradeDocuments(query, retrievedDocs);
if (gradeResult.averageScore < 0.7) {
  // Documents not relevant enough, transform query
  const improvedQuery = await transformQuery(query, gradeResult.feedback);
  // Retry retrieval with policy-specific terminology
}
```

**Query Transformation**:

- Original: "phone policy"
- Transformed: "NSW Department of Education mobile device policy procedure telecommunications"

### 4.3 Agentic Pattern 2: Grounding Verification

Before delivering responses, the agent verifies claims are grounded in source documents:

**Statement Extraction**: Parses response into individual factual claims
**Source Verification**: Checks each claim against retrieved policy content
**Hallucination Detection**: Flags unsupported claims for regeneration

```typescript
const statements = extractStatements(response);
for (const statement of statements) {
  const isGrounded = await verifyAgainstSources(statement, retrievedDocs);
  if (!isGrounded) {
    // Regenerate response with stricter grounding
  }
}
```

### 4.4 Agentic Pattern 3: Citation Formatting

Responses include properly formatted citations linking to official policy documents:

**Inline Markers**: `[1]`, `[2]` reference specific policies in the response
**References Section**: Markdown links to NSW DoE Policy Library
**URL Extraction**: Policy URLs embedded in document metadata during ingestion

```typescript
// Extract Policy URL from document metadata
const policyUrl = annotation.url_citation?.url;
// Format: [Policy Title](https://education.nsw.gov.au/policy-library/...)
```

---

## 5. System Architecture

### 5.1 Request Flow Sequence

```mermaid
sequenceDiagram
    participant U as User
    participant N as Next.js
    participant C as Clerk
    participant API as API Route
    participant R as Redis
    participant HH as HoneyHive
    participant A as Agent SDK
    participant O as OpenAI

    U->>N: Submit Query
    N->>C: Verify Auth
    C-->>N: User Token
    N->>API: POST /api/chat/stream

    API->>R: Check Rate Limit
    R-->>API: Usage OK

    API->>HH: Start Trace
    API->>A: Run Agent with Query
    A->>O: File Search (Vector Store)
    O-->>A: Retrieved Documents

    A->>A: Grade Documents
    alt Low Relevance
        A->>A: Transform Query
        A->>O: Retry File Search
        O-->>A: Better Documents
    end

    A->>O: Generate Response (GPT-4.1)
    O-->>A: Response
    A->>A: Verify Grounding
    A->>A: Format Citations
    A-->>API: Grounded Response

    API->>HH: End Trace
    API-->>N: Stream Response
    N-->>U: Display with Citations
```

### 5.2 Component Architecture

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
│   ├── message-list.tsx            # Message rendering with citations
│   └── ui/                         # shadcn/ui components
├── lib/
│   ├── agent-config.ts             # Agent instructions & persona
│   ├── policy-tools.ts             # Agentic RAG tools (grade, transform, verify)
│   ├── rate-limit.ts               # Per-user rate limiting
│   └── honeyhive-client.ts         # Observability integration
scripts/
└── load-policy-documents.ts        # Policy extraction & ingestion
```

---

## 6. Policy Document Ingestion

### 6.1 Extraction Pipeline

208 NSW DoE policies extracted from the official Policy Library:

```typescript
// Ethical scraping with rate limiting
const DELAY_BETWEEN_REQUESTS = 2500; // 2.5 seconds

// Embed Policy URL for citation linking
const fileWithMetadata = await openai.files.create({
  file: policyBuffer,
  purpose: 'assistants',
});

// Add to Vector Store with metadata
await openai.beta.vectorStores.files.createAndPoll(vectorStoreId, {
  file_id: fileWithMetadata.id,
});
```

### 6.2 Document Processing

**Chunking Strategy**:

- 800 tokens per chunk
- 400 token overlap (optimized for retrieval)
- Automatic by OpenAI File Search

**Embedding Model**: text-embedding-3-large at 256 dimensions

**Hybrid Search**: Semantic (vector) + keyword (BM25-like sparse matching)

---

## 7. Authentication & Rate Limiting

### 7.1 Usage Limits

| User Type           | Daily Messages | Requests/Min |
| ------------------- | -------------- | ------------ |
| **Unauthenticated** | 0              | 0            |
| **Authenticated**   | 100            | 10           |

### 7.2 Rate Limiting Implementation

```typescript
import { Ratelimit } from '@upstash/ratelimit';
import { kv } from '@vercel/kv';

// Sliding window rate limiting
export const ratelimitPerMinute = new Ratelimit({
  redis: kv,
  limiter: Ratelimit.slidingWindow(10, '1 m'),
  prefix: 'ratelimit:minute',
});

export const ratelimitPerDay = new Ratelimit({
  redis: kv,
  limiter: Ratelimit.slidingWindow(100, '1 d'),
  prefix: 'ratelimit:day',
});
```

---

## 8. Observability

### 8.1 HoneyHive Integration

Full trace logging for debugging and optimization:

```typescript
const tracer = new HoneyHiveTracer({
  apiKey: process.env.HONEYHIVE_API_KEY,
  project: process.env.HONEYHIVE_PROJECT,
});

// Trace each step of the agentic workflow
tracer.trace('file_search', { query, results: documents });
tracer.trace('grade_documents', { scores, feedback });
tracer.trace('generate_response', { model, tokens, latency });
```

### 8.2 Key Metrics

**Performance**:

- Response latency (target: <3 seconds)
- Time to first token (target: <500ms)
- Retrieval relevance scores

**Quality**:

- Document grading scores
- Grounding verification pass rate
- Citation accuracy

**Cost**:

- Tokens per query
- Cost per conversation
- Daily API usage

---

## 9. Security Architecture

### 9.1 Defense Layers

**Input Layer**:

- Message length limits (4000 characters)
- Type validation (string only)
- Clerk authentication required for all API routes

**Processing Layer**:

- JWT token verification on every request
- User isolation (conversation state per user)
- OpenAI's built-in content moderation

**Infrastructure**:

- HTTPS enforcement via Vercel
- Environment variables for secrets
- No API keys exposed to client

---

## 10. Deployment Architecture

### 10.1 Infrastructure

```mermaid
graph TB
    subgraph "Production (Vercel)"
        VF[Next.js App]
        VA[API Routes]
        VC[CDN]
    end

    subgraph "External Services"
        OA[OpenAI API]
        VS[Vector Store]
        KV[Vercel KV]
        CL[Clerk Auth]
        HH[HoneyHive]
    end

    VF --> VC
    VF --> VA
    VA --> OA
    VA --> VS
    VA --> KV
    VF --> CL
    VA --> HH
```

### 10.2 Environment Configuration

```bash
# Required Environment Variables
OPENAI_API_KEY=sk-...
OPENAI_PROJECT_ID=proj_...
UPSTASH_VECTOR_REST_URL=https://...
UPSTASH_VECTOR_REST_TOKEN=...
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_...
CLERK_SECRET_KEY=sk_...
KV_REST_API_URL=https://...
KV_REST_API_TOKEN=...
HONEYHIVE_API_KEY=...
HONEYHIVE_PROJECT=policy-assist
```

---

## 11. Success Metrics

### Technical Performance

✅ Response time < 3 seconds (p95)
✅ Streaming first chunk < 500ms
✅ Document grading accuracy > 90%
✅ Grounding verification pass rate > 95%

### User Experience

✅ Clickable policy citations
✅ Dark mode support
✅ Mobile responsive
✅ Clear usage quotas

### Cost Management

✅ Rate limiting prevents abuse
✅ Average cost per conversation < $0.05
✅ Clear usage quotas

---

## Conclusion

PolicyAssist demonstrates production-grade Agentic RAG patterns through:

- **Corrective RAG**: Query transformation for improved retrieval
- **Grounding Verification**: Anti-hallucination checks
- **Citation Formatting**: Clickable links to official policy documents

The architecture serves as both a functional policy assistant and a demonstration of modern AI engineering patterns for reliable, grounded information retrieval.

**Key Achievement**: Production-ready Agentic RAG system with enterprise-grade features, observability, and grounded responses.

---

**Document Version:** 2.0
**Last Updated:** November 2024
**Status:** Production Ready ✅
