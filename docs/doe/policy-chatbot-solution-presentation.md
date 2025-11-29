# NSW Department of Education Policy Library Chatbot

## Solution Architecture & Implementation Strategy

---

# Executive Summary

This document presents a two-phase solution to address the NSW Department of Education's challenge: school staff struggle to navigate extensive policy documents, creating administrative burdens and delays in accessing vital information.

**Proposed Solution**: An AI-powered chatbot that provides accurate, cited responses to policy queries while requiring zero administrative overhead from the Policy Design and Governance team.

**Key Design Principles**:

- **Accuracy First**: Policies govern compliance and safety—zero tolerance for hallucination
- **Mandatory Citations**: Every response linked to source policy documents
- **Access Control**: Respect public vs. internal-only policy restrictions
- **Zero Admin Overhead**: Automated document sync, no manual curation required
- **Iterative Validation**: Rapid prototype → stakeholder feedback → enterprise deployment

---

# Table of Contents

1. [Understanding the Brief](#1-understanding-the-brief)
2. [Solution Overview](#2-solution-overview)
3. [Phase 1: Rapid Prototype](#3-phase-1-rapid-prototype)
4. [Phase 2: Enterprise Solution](#4-phase-2-enterprise-solution)
5. [Feature Comparison](#5-feature-comparison)
6. [Risk & Control Comparison](#6-risk--control-comparison)
7. [Quality Assurance Strategy](#7-quality-assurance-strategy)
8. [Managing Stakeholder Expectations](#8-managing-stakeholder-expectations)
9. [Implementation Roadmap](#9-implementation-roadmap)
10. [Appendix: Technical Deep Dive](#10-appendix-technical-deep-dive)

---

# 1. Understanding the Brief

## Business Challenge

| Aspect      | Detail                                                                       |
| ----------- | ---------------------------------------------------------------------------- |
| **Problem** | Policy documents are difficult to navigate and time-consuming to search      |
| **Impact**  | Administrative burden, delayed access to vital compliance/safety information |
| **Goal**    | Reduce workload for school staff finding policy information                  |

## Stakeholder Assumptions to Manage

The Policy team believes a chat interface will help. Key assumptions requiring validation:

| Assumption                                | Reality Check                                            | Our Approach                                       |
| ----------------------------------------- | -------------------------------------------------------- | -------------------------------------------------- |
| "Chat will solve navigation issues"       | Chat is one interface; must be accurate to add value     | Focus on accuracy metrics before usability         |
| "AI can reliably answer policy questions" | RAG systems can hallucinate; policies are high-stakes    | Multi-layer verification, mandatory citations      |
| "No extra admin work"                     | Initial setup required; ongoing sync needed              | Automated ingestion pipeline, zero manual curation |
| "Just use the policy library content"     | Need to respect access controls, handle document updates | Role-based filtering, change detection             |

## Critical Success Factors

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         SUCCESS CRITERIA                                 │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│   ACCURACY                    TRUST                      ADOPTION       │
│   ─────────                   ─────                      ────────       │
│   • ≥90% Faithfulness         • 100% Citation            • <5s Response │
│   • ≥85% Relevancy              Accuracy                 • Zero Admin   │
│   • Zero fabrication          • Source verification        Overhead     │
│                                 enabled                  • Intuitive UX │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

---

# 2. Solution Overview

## Two-Phase Approach

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        SOLUTION ARCHITECTURE OVERVIEW                        │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  PHASE 1: RAPID PROTOTYPE              PHASE 2: ENTERPRISE SOLUTION         │
│  ════════════════════════              ═════════════════════════════        │
│  Duration: 8 weeks                     Duration: 12 weeks                   │
│  Purpose: Validate & iterate           Purpose: Production deployment       │
│                                                                             │
│  ┌─────────────────────────┐           ┌─────────────────────────────────┐ │
│  │  • OpenAI Agent SDK     │           │  • LangGraph on AWS ECS         │ │
│  │  • OpenAI Vector Store  │           │  • Aurora PostgreSQL + pgvector │ │
│  │  • Vercel Deployment    │    ───▶   │  • Open WebUI Frontend          │ │
│  │  • Agentic RAG Patterns │           │  • Azure AD Integration         │ │
│  │  • DeepEval + HoneyHive │           │  • Deep Research Mode           │ │
│  │  • Inline Citations     │           │  • Full Access Control          │ │
│  └─────────────────────────┘           └─────────────────────────────────┘ │
│                                                                             │
│  Outcome: Stakeholder buy-in           Outcome: Production system          │
│           Validated accuracy                    Enterprise security        │
│           Refined prompts/RAG                   Data sovereignty           │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Why Two Phases?

| Rationale                        | Benefit                                                                  |
| -------------------------------- | ------------------------------------------------------------------------ |
| **De-risk before commitment**    | Validate AI accuracy on real policy queries before enterprise investment |
| **Fast feedback loops**          | Policy team can evaluate within weeks, not months                        |
| **Iterate on what matters**      | Refine prompts, chunking, retrieval strategies with real usage           |
| **Build stakeholder confidence** | Demonstrate value before requesting infrastructure budget                |
| **Manage expectations**          | Surface limitations early; set realistic success criteria                |

---

# 3. Phase 1: Rapid Prototype

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       PHASE 1: PROTOTYPE ARCHITECTURE                        │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│    USER                                                                     │
│      │                                                                      │
│      ▼                                                                      │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │                        FRONTEND (Next.js on Vercel)                   │  │
│  │   • Chat interface with streaming responses                          │  │
│  │   • Citation display with clickable policy links                     │  │
│  │   • Feedback collection (thumbs up/down)                             │  │
│  │   • Demo user authentication (Clerk)                                 │  │
│  └───────────────────────────────┬──────────────────────────────────────┘  │
│                                  │                                          │
│                                  ▼                                          │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │                      AGENTIC RAG PIPELINE                             │  │
│  │                                                                       │  │
│  │   ┌─────────────┐    ┌─────────────┐    ┌─────────────────────────┐  │  │
│  │   │   RETRIEVE  │───▶│    GRADE    │───▶│  GENERATE + CITE        │  │  │
│  │   │   Policies  │    │  Documents  │    │  Response with [n] refs │  │  │
│  │   └─────────────┘    └──────┬──────┘    └─────────────────────────┘  │  │
│  │          ▲                  │                        │               │  │
│  │          │            [If Poor]                      ▼               │  │
│  │          │                  │              ┌─────────────────────┐   │  │
│  │          │                  ▼              │  VERIFY GROUNDING   │   │  │
│  │   ┌──────┴──────┐    ┌─────────────┐      │  (Hallucination     │   │  │
│  │   │  TRANSFORM  │◀───│  Retry with │      │   Check)            │   │  │
│  │   │   Query     │    │  New Query  │      └──────────┬──────────┘   │  │
│  │   └─────────────┘    └─────────────┘                 │              │  │
│  │                                              [If Grounded]          │  │
│  │                                                      ▼              │  │
│  │                                          ┌───────────────────────┐  │  │
│  │                                          │  FORMAT CITATIONS     │  │  │
│  │                                          │  • Inline [1], [2]    │  │  │
│  │                                          │  • Reference section  │  │  │
│  │                                          │  • Clickable links    │  │  │
│  │                                          └───────────────────────┘  │  │
│  │                                                                      │  │
│  │   Powered by: OpenAI Agent SDK + OpenAI Vector Store                │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
│                                  │                                          │
│                                  ▼                                          │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │                   EVALUATION & OBSERVABILITY                          │  │
│  │   ┌────────────────┐    ┌────────────────┐    ┌────────────────┐    │  │
│  │   │    DeepEval    │    │   HoneyHive    │    │   Upstash KV   │    │  │
│  │   │  RAG Metrics   │    │   Tracing &    │    │  Conversation  │    │  │
│  │   │  • Faithfulness│    │   Monitoring   │    │    State       │    │  │
│  │   │  • Relevancy   │    │                │    │                │    │  │
│  │   │  • Precision   │    │                │    │                │    │  │
│  │   └────────────────┘    └────────────────┘    └────────────────┘    │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Core Agentic RAG Patterns

The prototype implements three key agentic patterns that go beyond basic RAG:

### Pattern 1: Adaptive Retrieval

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      ADAPTIVE RETRIEVAL PATTERN                          │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│   Basic RAG: Query → Retrieve → Generate (single pass, no adaptation)   │
│                                                                         │
│   Adaptive RAG:                                                         │
│                                                                         │
│   ┌────────────────┐                                                    │
│   │  User Query    │                                                    │
│   └───────┬────────┘                                                    │
│           │                                                             │
│           ▼                                                             │
│   ┌────────────────┐     ┌─────────────────────────────────────────┐   │
│   │ Query Analysis │────▶│ What type of query is this?             │   │
│   └───────┬────────┘     │ • Single policy lookup                  │   │
│           │              │ • Multi-policy comparison               │   │
│           │              │ • Procedural "how to" question          │   │
│           ▼              └─────────────────────────────────────────┘   │
│   ┌────────────────┐                                                    │
│   │Select Strategy │                                                    │
│   │ • Category     │                                                    │
│   │   filtering    │                                                    │
│   │ • Keyword      │                                                    │
│   │   expansion    │                                                    │
│   │ • Multi-query  │                                                    │
│   │   retrieval    │                                                    │
│   └────────────────┘                                                    │
│                                                                         │
│   WHY: Policy queries vary widely; one retrieval strategy doesn't fit   │
│         all. Adaptive routing improves retrieval precision.             │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

### Pattern 2: Corrective RAG (Self-Correction)

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      CORRECTIVE RAG PATTERN                              │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│   Basic RAG: Retrieves documents, uses them regardless of quality       │
│                                                                         │
│   Corrective RAG:                                                       │
│                                                                         │
│   ┌──────────────┐      ┌──────────────────┐      ┌───────────────┐    │
│   │   Retrieve   │─────▶│  Grade Documents │─────▶│   Relevant?   │    │
│   │   Documents  │      │  for Relevance   │      └───────┬───────┘    │
│   └──────────────┘      └──────────────────┘              │            │
│          ▲                                          ┌─────┴─────┐      │
│          │                                         YES          NO     │
│          │                                          │            │     │
│          │                                          ▼            ▼     │
│          │                                   ┌───────────┐ ┌─────────┐ │
│          │                                   │ Generate  │ │Transform│ │
│          │                                   │ Response  │ │ Query & │ │
│          │                                   └───────────┘ │  Retry  │ │
│          │                                                 └────┬────┘ │
│          │                                                      │      │
│          └──────────────────────────────────────────────────────┘      │
│                                                                         │
│   WHY: First retrieval may miss relevant policies due to terminology    │
│         mismatch. Self-correction improves recall without user effort.  │
│                                                                         │
│   EXAMPLE:                                                              │
│   Query: "Can students use phones at school?"                           │
│   First retrieval: Poor results (searched "phones")                     │
│   Transform: "mobile telecommunications devices student policy"          │
│   Retry: Finds "Mobile Telecommunications Facilities Policy"            │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

### Pattern 3: Grounding Verification (Anti-Hallucination)

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    GROUNDING VERIFICATION PATTERN                        │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│   Basic RAG: Generates response, assumes it's grounded in documents     │
│                                                                         │
│   Grounding Verification:                                               │
│                                                                         │
│   ┌──────────────┐      ┌──────────────────────────────────────────┐   │
│   │   Generate   │─────▶│  Check: Is every claim in the response   │   │
│   │   Response   │      │  supported by retrieved documents?       │   │
│   └──────────────┘      └─────────────────┬────────────────────────┘   │
│                                           │                             │
│                                     ┌─────┴─────┐                       │
│                                   YES           NO                      │
│                                    │             │                      │
│                                    ▼             ▼                      │
│                             ┌───────────┐ ┌─────────────────────┐      │
│                             │  Deliver  │ │  Regenerate with    │      │
│                             │  Response │ │  stricter grounding │      │
│                             │  + Cites  │ │  OR flag uncertainty│      │
│                             └───────────┘ └─────────────────────┘      │
│                                                                         │
│   WHY: LLMs can generate plausible-sounding but fabricated content.     │
│         For policy compliance, this is unacceptable. Verification       │
│         ensures every statement traces back to actual policy text.      │
│                                                                         │
│   CRITICAL FOR POLICIES BECAUSE:                                        │
│   • Policies govern compliance, safety, operational decisions           │
│   • Incorrect advice could have legal/safety implications               │
│   • Trust is essential for adoption                                     │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

## Citation System

Every response includes verifiable source attribution:

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         CITATION FORMAT                                  │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  RESPONSE:                                                              │
│  ─────────                                                              │
│  Students must be supervised during all lunch breaks [1]. The required  │
│  supervision ratio depends on the activity type:                        │
│                                                                         │
│  • Passive activities (eating, seated games): 1:30 ratio [1]            │
│  • Active play (sports, playground): 1:20 ratio [1][2]                  │
│  • High-risk activities (swimming): 1:10 ratio [2]                      │
│                                                                         │
│  Schools may adjust these ratios based on a documented risk             │
│  assessment [2]. Contact your principal for specific guidance.          │
│                                                                         │
│  ───────────────────────────────────────────────────────────────────    │
│                                                                         │
│  REFERENCES:                                                            │
│  ───────────                                                            │
│  [1] 🌐 Supervision Policy, Section 4.2                                 │
│      https://education.nsw.gov.au/policy-library/.../supervision        │
│      Last updated: 15 March 2024                                        │
│      > "All students must be supervised during lunch breaks..."         │
│                                                                         │
│  [2] 🌐 Risk Management Procedures, Section 6                           │
│      https://education.nsw.gov.au/policy-library/.../risk-management    │
│      Last updated: 22 January 2024                                      │
│      > "Principals may adjust supervision ratios following..."          │
│                                                                         │
│  ───────────────────────────────────────────────────────────────────    │
│                                                                         │
│  🌐 = Public policy    🔒 = Staff login required                        │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

## Technology Stack (Phase 1)

| Component         | Technology                | Rationale                                     |
| ----------------- | ------------------------- | --------------------------------------------- |
| **Frontend**      | Next.js 16 + React 19     | Modern streaming support, rapid iteration     |
| **UI**            | shadcn/ui + Tailwind      | Accessible components, fast prototyping       |
| **Auth**          | Clerk                     | Quick demo user setup                         |
| **AI Agent**      | OpenAI Agent SDK          | Built-in file search, tool calling, streaming |
| **Vector Store**  | OpenAI Vector Store       | Zero infrastructure, automatic chunking       |
| **State**         | Upstash Redis (Vercel KV) | Serverless conversation persistence           |
| **Evaluation**    | DeepEval                  | RAG-specific metrics, CI/CD integration       |
| **Observability** | HoneyHive                 | Production tracing, quality monitoring        |
| **Deployment**    | Vercel                    | Instant previews, edge functions              |

---

# 4. Phase 2: Enterprise Solution

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    PHASE 2: ENTERPRISE ARCHITECTURE                          │
│                         (AWS Sydney Region)                                  │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌───────────────────────────────────────────────────────────────────────┐ │
│  │                         EDGE LAYER                                     │ │
│  │   CloudFront CDN ──▶ WAF ──▶ Application Load Balancer               │ │
│  └───────────────────────────────────────────────────────────────────────┘ │
│                                       │                                     │
│                                       ▼                                     │
│  ┌───────────────────────────────────────────────────────────────────────┐ │
│  │                      FRONTEND LAYER                                    │ │
│  │                                                                        │ │
│  │   ┌────────────────────────────────────────────────────────────────┐  │ │
│  │   │                     OPEN WEBUI                                  │  │ │
│  │   │   • Enterprise chat interface                                   │  │ │
│  │   │   • Built-in RAG support with 9 vector DB options              │  │ │
│  │   │   • Azure AD SSO integration (OIDC)                            │  │ │
│  │   │   • Citation display with source preview                        │  │ │
│  │   │   • Quick Chat + Deep Research mode toggle                     │  │ │
│  │   │   • SCIM 2.0 user provisioning                                 │  │ │
│  │   └────────────────────────────────────────────────────────────────┘  │ │
│  │                              ECS Fargate                              │ │
│  └───────────────────────────────────────────────────────────────────────┘ │
│                                       │                                     │
│                                       ▼                                     │
│  ┌───────────────────────────────────────────────────────────────────────┐ │
│  │                    APPLICATION LAYER                                   │ │
│  │                                                                        │ │
│  │   ┌────────────────────────────────────────────────────────────────┐  │ │
│  │   │                  LANGGRAPH AGENT                                │  │ │
│  │   │                                                                 │  │ │
│  │   │   ┌─────────────────────────────────────────────────────────┐  │  │ │
│  │   │   │              MODE ROUTER                                 │  │  │ │
│  │   │   │   Quick Chat ◀──────────▶ Deep Research                 │  │  │ │
│  │   │   └────────────────────┬────────────────────────────────────┘  │  │ │
│  │   │                        │                                       │  │ │
│  │   │          ┌─────────────┴─────────────┐                        │  │ │
│  │   │          ▼                           ▼                        │  │ │
│  │   │   ┌─────────────────┐      ┌─────────────────────────────┐   │  │ │
│  │   │   │  QUICK CHAT     │      │      DEEP RESEARCH          │   │  │ │
│  │   │   │  SUBGRAPH       │      │      SUBGRAPH               │   │  │ │
│  │   │   │                 │      │                             │   │  │ │
│  │   │   │  • Retrieve     │      │  • Plan research questions  │   │  │ │
│  │   │   │  • Grade        │      │  • Iterative search loop    │   │  │ │
│  │   │   │  • Generate     │      │  • Knowledge gap analysis   │   │  │ │
│  │   │   │  • Verify       │      │  • Synthesize report        │   │  │ │
│  │   │   │                 │      │  • Progress streaming       │   │  │ │
│  │   │   │  ~5 seconds     │      │  ~2-10 minutes              │   │  │ │
│  │   │   └─────────────────┘      └─────────────────────────────┘   │  │ │
│  │   │                        │                                       │  │ │
│  │   │                        ▼                                       │  │ │
│  │   │   ┌─────────────────────────────────────────────────────────┐  │  │ │
│  │   │   │           CITATION FORMATTER                            │  │  │ │
│  │   │   │   Inline [n] references + clickable policy links        │  │  │ │
│  │   │   └─────────────────────────────────────────────────────────┘  │  │ │
│  │   │                                                                 │  │ │
│  │   └─────────────────────────────────────────────────────────────────┘  │ │
│  │                              ECS Fargate                              │ │
│  └───────────────────────────────────────────────────────────────────────┘ │
│                                       │                                     │
│                                       ▼                                     │
│  ┌───────────────────────────────────────────────────────────────────────┐ │
│  │                       DATA LAYER                                       │ │
│  │                                                                        │ │
│  │   ┌─────────────────────────────┐   ┌─────────────────────────────┐  │ │
│  │   │   AURORA POSTGRESQL         │   │   AMAZON BEDROCK            │  │ │
│  │   │   + pgvector                │   │                             │  │ │
│  │   │                             │   │   • Claude Sonnet (LLM)     │  │ │
│  │   │   • Policy chunks +         │   │   • Titan Embeddings        │  │ │
│  │   │     embeddings              │   │                             │  │ │
│  │   │   • Access control metadata │   │   Sydney region             │  │ │
│  │   │   • Conversation history    │   │   Data sovereignty ✓        │  │ │
│  │   │   • Audit logs              │   │                             │  │ │
│  │   │                             │   │                             │  │ │
│  │   │   Serverless v2 scaling     │   │                             │  │ │
│  │   └─────────────────────────────┘   └─────────────────────────────┘  │ │
│  │                                                                        │ │
│  └───────────────────────────────────────────────────────────────────────┘ │
│                                       │                                     │
│                                       ▼                                     │
│  ┌───────────────────────────────────────────────────────────────────────┐ │
│  │                    IDENTITY & ACCESS                                   │ │
│  │                                                                        │ │
│  │   ┌─────────────────────────────────────────────────────────────────┐ │ │
│  │   │                      AZURE AD                                    │ │ │
│  │   │   • DoE staff SSO (existing identity provider)                  │ │ │
│  │   │   • Role claims: doe.staff, doe.principal, doe.executive        │ │ │
│  │   │   • SCIM provisioning to Open WebUI                             │ │ │
│  │   └─────────────────────────────────────────────────────────────────┘ │ │
│  │                                                                        │ │
│  │   Policy Access Matrix:                                               │ │
│  │   ┌──────────────────┬────────┬────────────┬───────────┬───────────┐ │ │
│  │   │ Role             │ Public │ Staff Only │ Principal │ Executive │ │ │
│  │   ├──────────────────┼────────┼────────────┼───────────┼───────────┤ │ │
│  │   │ Public           │   ✓    │     ✗      │     ✗     │     ✗     │ │ │
│  │   │ doe.staff        │   ✓    │     ✓      │     ✗     │     ✗     │ │ │
│  │   │ doe.principal    │   ✓    │     ✓      │     ✓     │     ✗     │ │ │
│  │   │ doe.executive    │   ✓    │     ✓      │     ✓     │     ✓     │ │ │
│  │   └──────────────────┴────────┴────────────┴───────────┴───────────┘ │ │
│  │                                                                        │ │
│  └───────────────────────────────────────────────────────────────────────┘ │
│                                       │                                     │
│                                       ▼                                     │
│  ┌───────────────────────────────────────────────────────────────────────┐ │
│  │                    INGESTION PIPELINE                                  │ │
│  │                                                                        │ │
│  │   S3 (Policy     ──▶  Lambda      ──▶  Textract   ──▶  Embedding    │ │
│  │   Documents)          (Trigger)        (Extract)       Generation    │ │
│  │                                                              │        │ │
│  │   • Change detection via document hash                       │        │ │
│  │   • Incremental updates only                                 ▼        │ │
│  │   • Metadata extraction (owner, date, access level)    Aurora DB     │ │
│  │                                                                        │ │
│  └───────────────────────────────────────────────────────────────────────┘ │
│                                       │                                     │
│                                       ▼                                     │
│  ┌───────────────────────────────────────────────────────────────────────┐ │
│  │                    OBSERVABILITY                                       │ │
│  │                                                                        │ │
│  │   HoneyHive          CloudWatch           CloudTrail                  │ │
│  │   • LLM tracing      • Custom metrics     • Audit logging             │ │
│  │   • Quality scores   • Latency p95        • Access events             │ │
│  │   • Evaluations      • Error rates        • Compliance                │ │
│  │                                                                        │ │
│  └───────────────────────────────────────────────────────────────────────┘ │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Deep Research Mode (Enterprise Only)

Enabled in Phase 2 for complex policy investigations:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                      DEEP RESEARCH MODE                                      │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  USE CASES:                                                                 │
│  • "Compare our excursion policies with risk management requirements"       │
│  • "What are ALL requirements for hiring casual teaching staff?"            │
│  • "Prepare a compliance checklist for school camp approvals"               │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                      RESEARCH PIPELINE                               │   │
│  │                                                                      │   │
│  │   ┌─────────────┐                                                   │   │
│  │   │   Query     │  "What are all requirements for organising        │   │
│  │   │             │   a school excursion?"                            │   │
│  │   └──────┬──────┘                                                   │   │
│  │          │                                                          │   │
│  │          ▼                                                          │   │
│  │   ┌─────────────────────────────────────────────────────────────┐  │   │
│  │   │  PLAN: Decompose into research questions                     │  │   │
│  │   │  1. Approval process and authority levels                    │  │   │
│  │   │  2. Risk assessment requirements                             │  │   │
│  │   │  3. Supervision ratios for excursions                        │  │   │
│  │   │  4. Emergency procedures and contacts                        │  │   │
│  │   │  5. Transport and venue requirements                         │  │   │
│  │   └──────┬──────────────────────────────────────────────────────┘  │   │
│  │          │                                                          │   │
│  │          ▼                                                          │   │
│  │   ┌─────────────────────────────────────────────────────────────┐  │   │
│  │   │  ITERATE: For each question                                  │  │   │
│  │   │  ┌────────────────────────────────────────────────────────┐ │  │   │
│  │   │  │  Search ──▶ Analyse ──▶ Extract ──▶ Identify Gaps      │ │  │   │
│  │   │  │     ▲                                    │              │ │  │   │
│  │   │  │     └────────────────────────────────────┘              │ │  │   │
│  │   │  │           (repeat until sufficient)                     │ │  │   │
│  │   │  └────────────────────────────────────────────────────────┘ │  │   │
│  │   │                                                              │  │   │
│  │   │  Progress streamed to user:                                  │  │   │
│  │   │  ✅ Researching approval process...                         │  │   │
│  │   │  ✅ Researching risk assessment...                          │  │   │
│  │   │  🔄 Researching supervision ratios...                       │  │   │
│  │   └──────┬──────────────────────────────────────────────────────┘  │   │
│  │          │                                                          │   │
│  │          ▼                                                          │   │
│  │   ┌─────────────────────────────────────────────────────────────┐  │   │
│  │   │  SYNTHESIZE: Comprehensive report                            │  │   │
│  │   │  • Executive summary                                         │  │   │
│  │   │  • Section for each research question                        │  │   │
│  │   │  • Inline citations throughout                               │  │   │
│  │   │  • Policy conflicts/ambiguities noted                        │  │   │
│  │   │  • Next steps and policy owner contacts                      │  │   │
│  │   │  • Full reference list with links                            │  │   │
│  │   └─────────────────────────────────────────────────────────────┘  │   │
│  │                                                                      │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                             │
│  TIMING: 2-10 minutes (vs ~5 seconds for Quick Chat)                       │
│  OUTPUT: Comprehensive report, typically 1000-3000 words                    │
│  CITATIONS: Exhaustive, often 10-20+ policy references                     │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

# 5. Feature Comparison

## Phase 1 vs Phase 2 Features

| Feature                | Phase 1: Prototype      | Phase 2: Enterprise                  |
| ---------------------- | ----------------------- | ------------------------------------ |
| **Deployment**         | Vercel (managed)        | AWS Sydney (self-hosted)             |
| **Data Sovereignty**   | ⚠️ OpenAI US servers    | ✅ All data in Australia             |
| **LLM Provider**       | OpenAI GPT-4            | Amazon Bedrock (Claude)              |
| **Vector Storage**     | OpenAI Vector Store     | Aurora PostgreSQL + pgvector         |
| **Authentication**     | Clerk (demo users)      | Azure AD SSO                         |
| **Access Control**     | ❌ Public policies only | ✅ Role-based filtering              |
| **Frontend**           | Custom Next.js          | Open WebUI                           |
| **Quick Chat Mode**    | ✅ Agentic RAG          | ✅ Agentic RAG                       |
| **Deep Research Mode** | ❌ Not included         | ✅ Multi-step iterative              |
| **Inline Citations**   | ✅ [n] with links       | ✅ [n] with links + preview          |
| **Document Sync**      | Manual upload           | Automated S3 pipeline                |
| **Evaluation**         | DeepEval + HoneyHive    | DeepEval + HoneyHive + CloudWatch    |
| **Audit Logging**      | Basic                   | Comprehensive (CloudTrail)           |
| **Scalability**        | Limited                 | Auto-scaling ECS + Aurora Serverless |
| **Cost Model**         | Pay-per-use (low)       | Fixed + variable (higher)            |

## Agentic Pattern Comparison

| Pattern                    | Phase 1                                | Phase 2                           |
| -------------------------- | -------------------------------------- | --------------------------------- |
| **Adaptive Retrieval**     | ✅ Query analysis + strategy selection | ✅ Enhanced with category routing |
| **Corrective RAG**         | ✅ Grade → Transform → Retry           | ✅ + Web search fallback          |
| **Grounding Verification** | ✅ Hallucination check                 | ✅ + Citation accuracy validation |
| **Self-RAG Reflection**    | ✅ Answer quality check                | ✅ + Completeness verification    |
| **Multi-Step Research**    | ❌                                     | ✅ Plan → Iterate → Synthesize    |
| **Knowledge Gap Analysis** | ❌                                     | ✅ Dynamic follow-up questions    |
| **Progress Streaming**     | ❌                                     | ✅ Real-time status updates       |

---

# 6. Risk & Control Comparison

## Risk Matrix

| Risk                                             | Phase 1 Impact | Phase 1 Controls                                          | Phase 2 Impact | Phase 2 Controls                                          |
| ------------------------------------------------ | -------------- | --------------------------------------------------------- | -------------- | --------------------------------------------------------- |
| **Hallucination** (AI fabricates policy content) | 🔴 Critical    | Grounding verification, mandatory citations, human review | 🔴 Critical    | + Faithfulness metrics in CI/CD, production quality gates |
| **Data Residency** (policy data leaves AU)       | 🟡 Medium      | OpenAI DPA, public policies only                          | 🟢 Low         | AWS Sydney region, all processing in AU                   |
| **Incorrect Access** (internal policies exposed) | 🟡 Medium      | Public policies only, no internal docs                    | 🟢 Low         | Azure AD role claims, query-time filtering                |
| **Policy Staleness** (outdated advice)           | 🟡 Medium      | Manual re-upload, last-updated display                    | 🟢 Low         | Automated sync, change detection                          |
| **Over-reliance** (users skip reading policies)  | 🟡 Medium      | Citation links encourage source review                    | 🟡 Medium      | + "Consult policy owner" prompts                          |
| **Scope Creep** (feature requests)               | 🟡 Medium      | Defined MVP scope                                         | 🟡 Medium      | + Change control process                                  |
| **Cost Overrun**                                 | 🟢 Low         | Pay-per-use, usage monitoring                             | 🟡 Medium      | Budgets, rate limiting, cost alerts                       |
| **Provider Dependency**                          | 🟡 Medium      | Single LLM vendor (OpenAI)                                | 🟢 Low         | Bedrock multi-model fallback                              |
| **Performance**                                  | 🟡 Medium      | Vercel edge, streaming                                    | 🟢 Low         | Auto-scaling, CloudFront CDN                              |

## Control Comparison Summary

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      CONTROL MATURITY COMPARISON                         │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│                    PHASE 1                      PHASE 2                 │
│                    ═══════                      ═══════                 │
│                                                                         │
│  ACCURACY          ████████░░ 80%              █████████░ 95%          │
│  Controls:         Grounding check,            + CI/CD gates,          │
│                    citations                    production monitoring  │
│                                                                         │
│  DATA SECURITY     ████░░░░░░ 40%              █████████░ 95%          │
│  Controls:         Public docs only,           AU data residency,      │
│                    DPA in place                 encryption, VPC        │
│                                                                         │
│  ACCESS CONTROL    ███░░░░░░░ 30%              █████████░ 95%          │
│  Controls:         Demo auth,                  Azure AD SSO,           │
│                    no role filtering            role-based access      │
│                                                                         │
│  OBSERVABILITY     ██████░░░░ 60%              █████████░ 95%          │
│  Controls:         HoneyHive tracing           + CloudWatch, CloudTrail│
│                                                                         │
│  SCALABILITY       ████░░░░░░ 40%              █████████░ 95%          │
│  Controls:         Vercel limits               Auto-scaling ECS        │
│                                                                         │
│  AUDIT             ███░░░░░░░ 30%              █████████░ 95%          │
│  Controls:         Basic logging               CloudTrail, DB logs     │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

## What the Solution CANNOT Do

| Limitation                       | Explanation                                                                 | Mitigation                               |
| -------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------- |
| **Replace policy expertise**     | Retrieves/summarises existing policy; cannot interpret ambiguous situations | Direct to policy owner for complex cases |
| **Guarantee 100% accuracy**      | Target >90% faithfulness; edge cases require human verification             | Mandatory citations enable verification  |
| **Create new policy**            | Read-only access to policy library                                          | Clear messaging in UI                    |
| **Handle grievances/complaints** | Requires human judgment and process                                         | Redirect to appropriate channels         |
| **Provide legal advice**         | Policy guidance ≠ legal advice                                              | Disclaimer in responses                  |
| **Access external information**  | Only uses policy library content (as per brief)                             | Web search disabled by design            |

---

# 7. Quality Assurance Strategy

## Evaluation Framework

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      QUALITY ASSURANCE PYRAMID                           │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│                            ┌─────────────────┐                          │
│                            │   PRODUCTION    │                          │
│                            │   MONITORING    │                          │
│                            │                 │                          │
│                            │ • HoneyHive     │                          │
│                            │   live traces   │                          │
│                            │ • User feedback │                          │
│                            │ • Quality alerts│                          │
│                            └────────┬────────┘                          │
│                                     │                                   │
│                     ┌───────────────┴───────────────┐                   │
│                     │      INTEGRATION TESTS        │                   │
│                     │                               │                   │
│                     │  • DeepEval RAG metrics       │                   │
│                     │  • Golden dataset (50+ cases) │                   │
│                     │  • CI/CD quality gates        │                   │
│                     └───────────────┬───────────────┘                   │
│                                     │                                   │
│          ┌──────────────────────────┴──────────────────────────┐        │
│          │                  UNIT TESTS                          │        │
│          │                                                      │        │
│          │  • Citation extraction                               │        │
│          │  • Query transformation                              │        │
│          │  • Access control filtering                          │        │
│          │  • Document grading logic                            │        │
│          └──────────────────────────────────────────────────────┘        │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

## RAG Evaluation Metrics (DeepEval)

| Metric                   | Target   | What It Measures                                 |
| ------------------------ | -------- | ------------------------------------------------ |
| **Faithfulness**         | ≥ 90%    | Is every claim supported by retrieved documents? |
| **Answer Relevancy**     | ≥ 85%    | Does the answer address the question asked?      |
| **Contextual Precision** | ≥ 85%    | Are the most relevant documents ranked first?    |
| **Contextual Recall**    | ≥ 80%    | Were all relevant documents retrieved?           |
| **Citation Accuracy**    | 100%     | Do citations match the actual source content?    |
| **Response Latency**     | < 5s p95 | End-to-end response time                         |

## Golden Test Dataset Structure

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      GOLDEN TEST DATASET                                 │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  Each test case includes:                                               │
│                                                                         │
│  {                                                                      │
│    "id": "TC-001",                                                      │
│    "category": "student-wellbeing",                                     │
│    "query": "What are the requirements for reporting a                  │
│              suspected case of child abuse?",                           │
│    "expected_policies": [                                               │
│      "Child Protection Policy",                                         │
│      "Mandatory Reporting Procedures"                                   │
│    ],                                                                   │
│    "expected_sections": ["3.1", "4.2"],                                 │
│    "key_facts": [                                                       │
│      "Must report within 24 hours",                                     │
│      "Report to Child Protection Helpline",                             │
│      "Document observations in writing"                                 │
│    ],                                                                   │
│    "must_not_contain": [                                                │
│      "Handle internally",                                               │
│      "Investigate before reporting"                                     │
│    ]                                                                    │
│  }                                                                      │
│                                                                         │
│  Categories covered:                                                    │
│  • Student wellbeing (10+ cases)                                        │
│  • Staff management (10+ cases)                                         │
│  • Safety & compliance (10+ cases)                                      │
│  • Curriculum & assessment (10+ cases)                                  │
│  • Finance & procurement (10+ cases)                                    │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

## Continuous Improvement Loop

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    CONTINUOUS IMPROVEMENT LOOP                           │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│   ┌──────────────┐                                                      │
│   │    USER      │                                                      │
│   │   FEEDBACK   │                                                      │
│   │  (👍 / 👎)   │                                                      │
│   └──────┬───────┘                                                      │
│          │                                                              │
│          ▼                                                              │
│   ┌──────────────────────────────────────────────────────────────────┐ │
│   │                    FEEDBACK TRIAGE                                │ │
│   │                                                                   │ │
│   │   Negative feedback → Policy team review queue                   │ │
│   │                              │                                    │ │
│   │                              ▼                                    │ │
│   │                    ┌─────────────────┐                           │ │
│   │                    │ Root cause?     │                           │ │
│   │                    └────────┬────────┘                           │ │
│   │                             │                                    │ │
│   │   ┌──────────────┬──────────┼──────────┬──────────────┐         │ │
│   │   ▼              ▼          ▼          ▼              ▼         │ │
│   │ ┌──────┐    ┌─────────┐ ┌───────┐ ┌─────────┐    ┌───────┐     │ │
│   │ │Prompt│    │Chunking │ │Missing│ │Citation │    │Policy │     │ │
│   │ │Issue │    │Strategy │ │Policy │ │ Error   │    │Unclear│     │ │
│   │ └──┬───┘    └────┬────┘ └───┬───┘ └────┬────┘    └───┬───┘     │ │
│   │    │             │          │          │             │          │ │
│   │    ▼             ▼          ▼          ▼             ▼          │ │
│   │ ┌──────┐    ┌─────────┐ ┌───────┐ ┌─────────┐    ┌───────┐     │ │
│   │ │Refine│    │Adjust   │ │Request│ │Fix      │    │Notify │     │ │
│   │ │Prompt│    │Chunk    │ │Upload │ │Extractor│    │Policy │     │ │
│   │ │      │    │Size     │ │       │ │         │    │Owner  │     │ │
│   │ └──────┘    └─────────┘ └───────┘ └─────────┘    └───────┘     │ │
│   │                             │                                    │ │
│   │                             ▼                                    │ │
│   │                    ┌─────────────────┐                           │ │
│   │                    │ Update Golden   │                           │ │
│   │                    │ Test Dataset    │                           │ │
│   │                    └─────────────────┘                           │ │
│   │                                                                   │ │
│   └──────────────────────────────────────────────────────────────────┘ │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

---

# 8. Managing Stakeholder Expectations

## Key Messages for Policy Team

### What We're Building

> "An AI assistant that helps school staff quickly find accurate policy information, with every answer linked directly back to source documents."

### What It Can Do

✅ Answer factual questions about policies
✅ Cite specific policy documents and sections
✅ Handle multiple policies in one question
✅ Indicate when policies require staff login
✅ Direct users to policy owners for complex situations

### What It Cannot Do

❌ Interpret ambiguous policy situations
❌ Make judgment calls about compliance
❌ Create or modify policies
❌ Replace the need to read full policies for critical decisions
❌ Access information outside the policy library

### Setting Realistic Accuracy Expectations

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    ACCURACY EXPECTATION SETTING                          │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│   "The chatbot will be highly accurate, but not perfect."               │
│                                                                         │
│   Target: ≥90% Faithfulness (no fabricated information)                 │
│   Target: ≥85% Relevancy (answers the right question)                   │
│                                                                         │
│   What this means in practice:                                          │
│                                                                         │
│   Out of 100 queries:                                                   │
│   ┌─────────────────────────────────────────────────────────────────┐  │
│   │ ██████████████████████████████████████████████████████████████  │  │
│   │ 85-90 will be accurate and helpful                        ~88% │  │
│   │ ████████                                                        │  │
│   │ 5-10 will be accurate but could be more complete          ~8%  │  │
│   │ ████                                                            │  │
│   │ 2-5 may need correction or clarification                  ~4%  │  │
│   └─────────────────────────────────────────────────────────────────┘  │
│                                                                         │
│   CRITICAL: Every response includes citations so users can verify.      │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

### Zero Administrative Overhead - How We Achieve It

| Task               | Prototype              | Enterprise                   |
| ------------------ | ---------------------- | ---------------------------- |
| Document upload    | One-time manual upload | Automated S3 sync            |
| Document updates   | Re-upload when changed | Auto-detect changes          |
| User management    | Demo accounts          | Azure AD (existing)          |
| Access control     | N/A (public only)      | Azure AD roles (existing)    |
| Quality monitoring | Dev team reviews       | Automated alerts             |
| Feedback review    | Dev team triages       | Policy team queue (optional) |

### Phase-Appropriate Disclaimers

**Phase 1 (Prototype):**

> "This is an early prototype for evaluation purposes. Responses should be verified against source policies before making compliance decisions."

**Phase 2 (Production):**

> "This assistant provides policy information with source citations. For complex or ambiguous situations, please consult the policy owner listed in each policy document."

---

# 9. Implementation Roadmap

## Timeline Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        IMPLEMENTATION TIMELINE                               │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  PHASE 1: RAPID PROTOTYPE (8 weeks)                                         │
│  ════════════════════════════════════                                       │
│                                                                             │
│  Week   1    2    3    4    5    6    7    8                               │
│         │    │    │    │    │    │    │    │                               │
│         ├────┴────┤    │    │    │    │    │                               │
│         │ Setup & │    │    │    │    │    │                               │
│         │ Ingest  │    │    │    │    │    │                               │
│         └─────────┤────┴────┤    │    │    │                               │
│                   │ Agentic │    │    │    │                               │
│                   │   RAG   │    │    │    │                               │
│                   └─────────┤────┴────┤    │                               │
│                             │Citations│    │                               │
│                             │& Eval   │    │                               │
│                             └─────────┤────┴────┤                          │
│                                       │  UAT &  │                          │
│                                       │ Iterate │                          │
│                                       └─────────┘                          │
│         ▲                                       ▲                          │
│         │                                       │                          │
│    Dev starts                            Stakeholder                       │
│                                          evaluation                        │
│                                                                             │
│  ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─  │
│                                                                             │
│  PHASE 2: ENTERPRISE (12 weeks)                                             │
│  ══════════════════════════════                                             │
│                                                                             │
│  Week   1    2    3    4    5    6    7    8    9   10   11   12           │
│         │    │    │    │    │    │    │    │    │    │    │    │           │
│         ├────┴────┴────┤    │    │    │    │    │    │    │    │           │
│         │    AWS       │    │    │    │    │    │    │    │    │           │
│         │ Infrastructure    │    │    │    │    │    │    │    │           │
│         └──────────────┤────┴────┴────┤    │    │    │    │    │           │
│                        │  LangGraph   │    │    │    │    │    │           │
│                        │  + Bedrock   │    │    │    │    │    │           │
│                        └──────────────┤────┴────┤    │    │    │           │
│                                       │Open WebUI    │    │    │           │
│                                       │+ SSO    │    │    │    │           │
│                                       └─────────┤────┴────┤    │           │
│                                                 │ Access  │    │           │
│                                                 │ Control │    │           │
│                                                 └─────────┤────┴────┤      │
│                                                           │Security │      │
│                                                           │& Launch │      │
│                                                           └─────────┘      │
│         ▲                                                           ▲      │
│         │                                                           │      │
│   Enterprise                                                  Production   │
│   dev starts                                                     launch    │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Phase 1 Detailed Breakdown

| Week    | Focus                  | Deliverables                                                                                            |
| ------- | ---------------------- | ------------------------------------------------------------------------------------------------------- |
| **1-2** | Setup & Ingestion      | Repository setup, OpenAI Vector Store configuration, policy document ingestion, basic agent scaffolding |
| **3-4** | Agentic RAG Core       | Adaptive retrieval, corrective RAG loop, grounding verification, custom policy tools                    |
| **5-6** | Citations & Evaluation | Inline citation system, DeepEval integration, golden test dataset, HoneyHive tracing                    |
| **7-8** | UAT & Iteration        | Policy team evaluation, prompt refinement, feedback incorporation, success criteria validation          |

## Phase 2 Detailed Breakdown

| Week      | Focus                      | Deliverables                                                                                    |
| --------- | -------------------------- | ----------------------------------------------------------------------------------------------- |
| **1-3**   | AWS Infrastructure         | VPC, Aurora PostgreSQL + pgvector, ECS clusters, S3 buckets, IAM roles (Terraform)              |
| **4-6**   | Agent Migration            | LangGraph agent, Bedrock integration, Quick Chat subgraph, citation formatter                   |
| **7-8**   | Frontend & Auth            | Open WebUI deployment, Azure AD SSO, SCIM provisioning                                          |
| **9-10**  | Access Control & Ingestion | Role-based filtering, automated document sync pipeline, change detection                        |
| **11-12** | Security & Launch          | Penetration testing, performance testing, Deep Research mode, documentation, production cutover |

## Go/No-Go Criteria

### Phase 1 → Phase 2 Gate

| Criterion                    | Target    | Measurement                       |
| ---------------------------- | --------- | --------------------------------- |
| Faithfulness                 | ≥ 90%     | DeepEval on golden dataset        |
| Answer Relevancy             | ≥ 85%     | DeepEval on golden dataset        |
| Citation Accuracy            | 100%      | Manual review of 50 samples       |
| Policy Team Satisfaction     | ≥ 4/5     | Survey of evaluation participants |
| Response Time                | < 5s p95  | HoneyHive latency tracking        |
| Zero Critical Hallucinations | 0 in eval | Human review of flagged responses |

### Phase 2 Production Gate

| Criterion            | Target               | Measurement              |
| -------------------- | -------------------- | ------------------------ |
| All Phase 1 criteria | Maintained           | Same as above            |
| Access Control       | 100% correct         | Penetration test results |
| Availability         | > 99.5%              | CloudWatch uptime        |
| Security Review      | Passed               | Security team sign-off   |
| Load Test            | 100 concurrent users | Performance test results |

---

# 10. Appendix: Technical Deep Dive

## A. Agent System Prompt (Phase 1)

```
You are an expert assistant for NSW Department of Education policy enquiries.

## Core Responsibilities
1. Answer questions about NSW DoE policies accurately and completely
2. ALWAYS cite the specific policy document(s) that inform your answer
3. If information spans multiple policies, reference all relevant sources
4. If you cannot find relevant policy information, say so clearly

## Response Format
- Start with a direct answer to the question
- Follow with supporting details from the policy
- Include inline citations as [1], [2], etc.
- End with a REFERENCES section listing each citation:
  [n] Policy Name, Section X.X
      URL: https://education.nsw.gov.au/policy-library/...
      Last updated: DD Month YYYY
      > "Relevant quoted text from the policy"

## Critical Rules
- NEVER fabricate policy information
- NEVER provide advice that contradicts stated policy
- If policies conflict, explain the conflict and recommend consulting the policy owner
- For ambiguous situations, direct users to contact the policy owner
- Always indicate if a cited policy requires staff login to access

## Citation Requirements
- Every factual claim MUST have a citation
- Cite the specific section, not just the policy name
- Include direct quotes where helpful for clarity
```

## B. Database Schema (Phase 2)

```sql
-- Policy chunks with embeddings
CREATE TABLE policy_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    policy_id UUID REFERENCES policies(id),
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    embedding vector(1536),  -- Titan embeddings dimension

    -- Access control
    access_level VARCHAR(50) NOT NULL,  -- public, staff_only, principal_only, executive_only
    required_roles TEXT[],

    -- Location metadata
    section_number VARCHAR(50),
    section_title VARCHAR(255),
    page_number INTEGER,

    -- Audit
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- HNSW index for fast similarity search
CREATE INDEX policy_chunks_embedding_idx
ON policy_chunks
USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 64);

-- Partial index for public policies (faster public queries)
CREATE INDEX policy_chunks_public_idx
ON policy_chunks (embedding)
WHERE access_level = 'public';

-- Policy metadata
CREATE TABLE policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    policy_name VARCHAR(255) NOT NULL,
    policy_number VARCHAR(50),
    policy_owner VARCHAR(255),
    publication_date DATE,
    last_updated DATE,
    access_level VARCHAR(50) NOT NULL,
    source_url TEXT NOT NULL,
    document_hash VARCHAR(64),  -- SHA256 for change detection
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Conversation history
CREATE TABLE conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL,
    user_id VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL,  -- user, assistant
    content TEXT NOT NULL,
    retrieved_chunks UUID[],
    citations JSONB,
    created_at TIMESTAMP DEFAULT NOW()
);

-- User feedback
CREATE TABLE feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID REFERENCES conversations(id),
    rating INTEGER CHECK (rating BETWEEN 1 AND 5),
    feedback_text TEXT,
    flagged_as_incorrect BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT NOW()
);
```

## C. Access Control Query (Phase 2)

```python
def retrieve_with_access_control(
    query_embedding: list[float],
    user_roles: list[str],
    top_k: int = 10
) -> list[dict]:
    """Retrieve policy chunks filtered by user access level."""

    # Map roles to accessible levels
    role_to_access = {
        "public": ["public"],
        "doe.staff": ["public", "staff_only"],
        "doe.principal": ["public", "staff_only", "principal_only"],
        "doe.executive": ["public", "staff_only", "principal_only", "executive_only"]
    }

    # Get highest access level from user's roles
    accessible_levels = set()
    for role in user_roles:
        accessible_levels.update(role_to_access.get(role, ["public"]))

    # Query with access filter
    sql = """
        SELECT
            pc.id,
            pc.content,
            pc.section_number,
            pc.section_title,
            p.policy_name,
            p.source_url,
            p.last_updated,
            p.access_level,
            1 - (pc.embedding <=> %s::vector) as similarity
        FROM policy_chunks pc
        JOIN policies p ON pc.policy_id = p.id
        WHERE pc.access_level = ANY(%s)
        ORDER BY pc.embedding <=> %s::vector
        LIMIT %s
    """

    return db.execute(sql, [
        query_embedding,
        list(accessible_levels),
        query_embedding,
        top_k
    ])
```

## D. LangGraph State Machine (Phase 2)

```python
from typing import TypedDict, Literal
from langgraph.graph import StateGraph, START, END
from langgraph.types import Command

class PolicyState(TypedDict):
    messages: list
    mode: Literal["quick", "deep"]
    user_roles: list[str]
    retrieved_policies: list[dict]
    citations: list[dict]
    quality_score: float
    retrieval_attempts: int

def create_policy_agent():
    graph = StateGraph(PolicyState)

    # Entry: authenticate and route
    graph.add_node("authenticate", authenticate_user)
    graph.add_node("route_mode", route_by_mode)

    # Quick Chat subgraph
    graph.add_node("retrieve", retrieve_policies)
    graph.add_node("grade", grade_documents)
    graph.add_node("transform", transform_query)
    graph.add_node("generate", generate_response)
    graph.add_node("verify", verify_grounding)

    # Deep Research subgraph (Phase 2 only)
    graph.add_node("plan", create_research_plan)
    graph.add_node("research_loop", execute_research_iteration)
    graph.add_node("synthesize", synthesize_report)

    # Shared: citation formatting
    graph.add_node("format_citations", format_inline_citations)

    # Edges
    graph.add_edge(START, "authenticate")
    graph.add_edge("authenticate", "route_mode")

    graph.add_conditional_edges("route_mode", lambda s: s["mode"], {
        "quick": "retrieve",
        "deep": "plan"
    })

    # Quick chat flow
    graph.add_edge("retrieve", "grade")
    graph.add_conditional_edges("grade", grade_router, {
        "good": "generate",
        "poor": "transform"
    })
    graph.add_edge("transform", "retrieve")
    graph.add_edge("generate", "verify")
    graph.add_conditional_edges("verify", verify_router, {
        "grounded": "format_citations",
        "hallucinated": "generate"
    })

    # Deep research flow
    graph.add_edge("plan", "research_loop")
    graph.add_conditional_edges("research_loop", research_router, {
        "continue": "research_loop",
        "complete": "synthesize"
    })
    graph.add_edge("synthesize", "format_citations")

    # Exit
    graph.add_edge("format_citations", END)

    return graph.compile()
```

---

# Summary

This solution addresses the NSW Department of Education's policy navigation challenge through:

1. **Two-Phase Approach**: Rapid prototype for validation → enterprise deployment for scale
2. **Agentic RAG**: Self-correcting retrieval that adapts to query complexity
3. **Mandatory Citations**: Every response linked to source policies for verification
4. **Zero Admin Overhead**: Automated document sync, no manual curation required
5. **Enterprise-Ready**: Data sovereignty, access control, audit logging in Phase 2

**Key Stakeholder Message**:

> "We're building an AI assistant that provides accurate, verifiable policy information—not a replacement for policy expertise. The prototype phase lets us demonstrate value and refine accuracy before committing to enterprise infrastructure."

---

_Document prepared for NSW DoE Policy Chatbot presentation_
_Version: 1.0 | Date: November 2025_
