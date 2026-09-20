# Canonical blueprint — Azmuth HLD

**Status:** canonical product authority. This is the amended blueprint and it supersedes
`../reference/ORIGINAL_BRIEF.md`, which is preserved as the source. Implementation is authorized; the
live scope and progress index is `PROJECT_STATE.yaml`.

## Current amendments (2026-09-20)

These amendments govern the inherited text below. The original is preserved in `docs/reference/ORIGINAL_BRIEF.md` as historical input, not policy.

- Rust is selected for backend, domain validation, and simulation. TypeScript is limited to browser UI and generated contracts.
- React + Vite + selected shadcn/ui components is the recommended shell, replacing the inherited Next.js recommendation; see ADR-0002. This remains proposed pending the first implementation plan review.
- Rust crates replace the inherited TypeScript domain/simulation packages. No microservices, standalone worker or WASM deployment is assumed initially.
- R0 preparation does not complete R0 or M0.1: runtime scaffolding, executable schemas, tests and prototypes remain unstarted.
- Pre-code and post-code Codex reviews are required by the user. Read `docs/09-engineering/REVIEW_POLICY.md`.
- Current explicit user directions take precedence; project state records progress and authorization, while accepted ADRs govern design. Neither state nor a historical conversation can silently override an accepted design.
- Chat citation markers were removed because they did not identify usable sources. Time-sensitive provider claims in the inherited vision are unverified proposals. Reverify at the relevant milestone.
- Pricing, providers, credits, quotas and performance targets in the inherited plan are planning hypotheses, not promises or measured results.
- The active preparation task is PREP-001. Future implementation needs explicit user resumption plus pre-code review; do not automatically implement a READY item while paused.

## Inherited full product vision

# Backend Intelligence Platform
## Master Product, Architecture, Execution, Documentation & Handoff Plan

**Document status:** Canonical  
**Version:** 0.1  
**Product stage:** Planning / pre-implementation  
**Last updated:** 2026-09-20

---

# 1. Product Definition

This product is an interactive **software-system intelligence platform**.

It combines:

- backend/system-design education
- interactive technology exploration
- HLD and LLD architecture design
- executable architecture models
- workload simulation
- scaling simulation
- caching simulation
- distributed-systems simulation
- failure and chaos simulation
- technology/library/framework comparison
- contextual best practices
- architecture case studies from major engineering organizations
- AI architecture review
- AI subject-matter experts
- optimization recommendations
- recommendation simulation
- repository intelligence
- architecture reconstruction
- incremental codebase analysis
- change-impact analysis
- eventually, real production telemetry and digital twins

The long-term goal is:

> Give the platform any software system and let an engineer understand how it works, why it was designed that way, where it is weak, what will fail first, how it scales, what alternatives exist, what should be changed, what should not be changed, how other major systems solve comparable problems, and what measurable effect a proposed change would have.

---

# 2. Product North Star

The complete user journey eventually becomes:

```text
LEARN
  ↓
DESIGN
  ↓
UNDERSTAND
  ↓
SIMULATE
  ↓
BREAK
  ↓
COMPARE
  ↓
REVIEW
  ↓
IMPROVE
  ↓
VERIFY
  ↓
IMPORT REAL SYSTEM
  ↓
ANALYZE
  ↓
CHANGE
  ↓
MEASURE IN PRODUCTION
  ↓
REPEAT
```

The product must never degrade into:

- another architecture drawing tool
- another generic AI chatbot
- another static system-design course
- another observability dashboard
- another code-quality scanner
- another benchmark-ranking website

Its differentiation comes from making all those layers operate on the **same underlying representation of a software system**.

---

# 3. Core Product Principles

## 3.1 Everything must be contextual

There is no universal:

- best database
- best language
- best framework
- best broker
- best architecture
- best caching strategy

The platform answers:

> What is appropriate under these constraints?

Recommendations must consider:

- workload
- scale
- latency requirements
- consistency requirements
- durability requirements
- team size
- team expertise
- operational maturity
- budget
- development velocity
- expected system lifetime
- infrastructure environment
- failure tolerance
- migration cost

---

## 3.2 Recommendations require tradeoffs

Every recommendation must expose:

```text
Recommendation
Why
Evidence
Benefits
Costs
New complexity introduced
New failure modes introduced
Alternatives
Migration effort
Confidence
When NOT to do it
How to validate it
```

Never:

> "Use Redis because Redis is fast."

---

## 3.3 The platform must also recommend doing nothing

Valid recommendations include:

```text
Keep PostgreSQL.
Do not add Kafka.
Do not introduce Kubernetes.
Do not split this service.
Do not rewrite this in Rust.
Do not add another cache.
Your current architecture is adequate.
```

Avoiding unnecessary engineering is a core feature.

---

## 3.4 Simulation must represent behavior, not fake animation

Animations should visualize model events.

They must not manufacture plausible-looking performance numbers.

The simulation engine should progressively become a proper discrete-event simulation system.

---

## 3.5 Real-world case studies must preserve context

Never:

> Uber uses X, therefore use X.

Instead:

```text
Problem they faced
Scale at the time
Organizational constraints
Technology available at the time
Decision
Why
Tradeoffs
Outcome
Current relevance
Applicability to your system
```

Architecture articles should carry publication dates and historical context.

---

## 3.6 Explanation depth must be recursive

Every important recommendation gets a:

```text
WHY?
 ↓
WHY?
 ↓
WHY?
 ↓
Evidence
 ↓
Mechanism
```

A beginner can stop after one explanation.

An expert can drill into:

```text
Redis
→ cluster
→ hash slots
→ consistent distribution
→ hot keys
→ CPU/network effects
```

---

# 4. Product Layers

| Layer | Capability |
|---|---|
| L1 | Engineering knowledge universe |
| L2 | Technology decision engine |
| L3 | Architecture studio |
| L4 | Best-practice/context overlays |
| L5 | Simulation engine |
| L6 | Failure/chaos lab |
| L7 | Architecture comparison |
| L8 | AI engineering advisor |
| L9 | Recommendation simulator |
| L10 | SaaS/account/team layer |
| L11 | Repository ingestion |
| L12 | Project intelligence |
| L13 | Incremental/change-impact analysis |
| L14 | Production telemetry |
| L15 | Production digital twin |

Repository analysis deliberately comes late.

---

# 5. Primary User Modes

The application's main navigation should eventually expose:

```text
Explore
Design
Simulate
Compare
Review
Cases
Projects
```

Within a project:

```text
SYSTEM
SIMULATION
REVIEW
COMPARE
HISTORY
CODE
LIVE
```

And visual lenses:

```text
Architecture
Performance
Reliability
Scalability
Security
Cost
Observability
Complexity
Best Practices
Technology
Case Studies
```

The same system should transform depending on the selected lens rather than opening disconnected dashboards.

---

# 6. The Two Core Graphs

Everything rests on two graph models.

## 6.1 System Graph

Represents a specific software system.

Example:

```text
System
 ├─ Region
 │   ├─ Cluster
 │   │   ├─ Service
 │   │   │   ├─ Endpoint
 │   │   │   ├─ Worker
 │   │   │   └─ Module
 │   │   ├─ Database
 │   │   ├─ Cache
 │   │   └─ Queue
 │   └─ CDN
 └─ External Services
```

A node should eventually support:

```text
identity
type
technology
version
configuration
capacity
runtime state
deployment metadata
cost metadata
source references
telemetry references
knowledge references
```

Edges represent meaningful relationships:

```text
calls
reads_from
writes_to
publishes_to
consumes_from
replicates_to
authenticates_with
depends_on
routes_to
stores_in
```

Edges also hold behavior:

```text
protocol
latency
timeout
retry strategy
connection limits
payload size
traffic
criticality
consistency expectations
```

---

## 6.2 Engineering Knowledge Graph

Represents general engineering knowledge.

Example:

```text
PostgreSQL
 ├─ category
 ├─ capabilities
 ├─ strengths
 ├─ weaknesses
 ├─ patterns
 ├─ anti-patterns
 ├─ scaling strategies
 ├─ operational properties
 ├─ failure modes
 ├─ alternatives
 ├─ compatibility
 ├─ best practices
 ├─ implementation guides
 ├─ case studies
 ├─ benchmarks
 └─ sources
```

Other knowledge-node types:

```text
Technology
Language
Framework
Library
Protocol
Pattern
Anti-pattern
Algorithm
Data structure
Architecture style
Failure mode
Engineering practice
Case study
Benchmark
Concept
Cloud service
```

The product's intelligence comes from:

```text
SYSTEM GRAPH
     ×
KNOWLEDGE GRAPH
```

---

# 7. First-Class Technology Domains

Eventually support structured knowledge covering:

```text
Languages
Frameworks
Databases
Distributed databases
Caches
Search engines
Message queues
Event streaming
RPC
HTTP
Serialization
API styles
Object storage
File systems
CDNs
Load balancers
API gateways
Reverse proxies
Service meshes
Containers
Orchestration
Cloud services
Serverless
Observability
Authentication
Authorization
Cryptography
CI/CD
Testing
Distributed systems
Consensus
Networking
Operating systems
Concurrency
Performance
Security
Reliability
Cost optimization
Data engineering
Stream processing
Analytics databases
```

Do not attempt broad coverage initially.

Depth beats catalog size.

---

# 8. Initial Technology Catalog

V1 should deeply support approximately:

### Languages

```text
Java
Go
Rust
TypeScript / Node.js
Python
```

### Infrastructure/components

```text
Generic Service
Generic Worker
Load Balancer
API Gateway
CDN
PostgreSQL
Redis
Kafka
RabbitMQ
S3-compatible object storage
```

### Concepts

```text
HTTP
REST
gRPC
WebSocket
connection pooling
caching
replication
partitioning
queues
backpressure
retries
timeouts
circuit breakers
rate limiting
load balancing
autoscaling
```

Make these excellent before expanding.

---

# 9. Engineering Knowledge Page Specification

Every major technology page should use a common schema:

```text
Overview
Mental Model
Interactive Visualization
How It Works Internally
Core Architecture
Primary Use Cases
Where It Excels
Where It Performs Poorly
Tradeoffs
Failure Modes
Scaling Behavior
Operational Characteristics
Cost Characteristics
Best Practices
Common Mistakes
Anti-patterns
Security Considerations
Observability
Alternatives
Comparisons
Migration Considerations
Real-World Case Studies
Implementation Examples
Related Concepts
Sources
```

---

# 10. Technology Decision Engine

Users should be able to ask:

> Which database should I use?

The platform gathers requirements such as:

```text
workload
traffic
data volume
read/write ratio
query patterns
transactions
consistency
availability
latency
regions
team size
ops experience
managed preference
cost sensitivity
```

Output should be a contextual comparison.

Never produce arbitrary universal scores.

Instead explain:

```text
Strong fit because...
Weak fit because...
Unknown because...
This assumption changes the recommendation...
```

The decision engine should expose uncertainty.

---

# 11. Architecture Studio

The architecture editor becomes the central workspace.

Recommended initial UI technology:

- Next.js/React for the application shell.
- React Flow as the initial graph-editor foundation because it provides node/edge interaction, panning, zooming, selection and customization out of the box.
- ELK/elkjs for automatic hierarchical/layered graph layout where appropriate. ELK specifically supports node-link layout and hierarchical graphs.
- PixiJS for high-volume animated traffic visualization after the normal DOM/SVG graph layer becomes insufficient; PixiJS currently provides GPU-backed WebGL/WebGPU rendering, with its own documentation still recommending WebGL for production reliability.

React Flow should own editing initially.

Pixi should not become the architecture editor in V1.

---

# 12. Architecture Zoom Levels

Support progressive detail:

```text
L0 Product / Internet
L1 High-Level Design
L2 Deployment
L3 Service
L4 Request / runtime
L5 Technology internals
```

Example:

```text
Internet
 ↓
Checkout platform
 ↓
checkout-service
 ↓
POST /checkout
 ↓
OrderRepository
 ↓
PostgreSQL
 ↓
orders table
 ↓
index
 ↓
B-tree operation
```

---

# 13. Canvas UI

Canonical desktop structure:

```text
┌───────────────────────────────────────────────────────────────┐
│ Project   Lens   Scenario   Run   Compare   Review            │
├──────────────┬─────────────────────────────┬──────────────────┤
│ SYSTEM TREE  │                             │ INSPECTOR        │
│              │                             │                  │
│ Architecture │                             │ Configuration    │
│ Services     │        SYSTEM CANVAS        │ Metrics          │
│ Databases    │                             │ Recommendations  │
│ Queues       │                             │ Best Practices   │
│ Infra        │                             │ Alternatives     │
│              │                             │ Source / Code    │
├──────────────┴─────────────────────────────┴──────────────────┤
│ Timeline | Events | Traces | Metrics | Simulation            │
└───────────────────────────────────────────────────────────────┘
```

Everything should be cross-linked.

Selecting a component changes all relevant panels.

---

# 14. Simulation Engine

The simulation engine eventually becomes discrete-event driven.

Core entities:

```text
Simulation
Scenario
Request
Event
Component
Resource
Queue
ConnectionPool
Cache
Database
Worker
NetworkLink
Failure
Autoscaler
MetricSeries
```

A simulation component has configurable properties such as:

```text
capacity
concurrency
service-time distribution
queue capacity
timeouts
retries
CPU characteristics
memory characteristics
connection limits
network latency
failure state
autoscaling behavior
```

---

# 15. Workload Generator

Allow configuration of:

```text
RPS
concurrency
payload size
read/write ratio
request distribution
geographical distribution
traffic duration
traffic shape
```

Traffic shapes:

```text
steady
ramp
burst
viral spike
flash sale
diurnal
random
custom timeline
```

---

# 16. Simulation Metrics

Initial:

```text
throughput
p50
p95
p99
errors
queue depth
utilization
connections
cache hit ratio
consumer lag
```

Later:

```text
CPU
memory
network bandwidth
disk IOPS
replication lag
cost
availability
resource saturation
```

---

# 17. Failure Lab

Supported failure scenarios should progressively include:

```text
service death
instance death
increased latency
packet loss
network partition
connection exhaustion
cache flush
cache stampede
hot key
hot partition
CPU throttling
memory pressure
OOM
disk throttling
database failover
replica lag
broker loss
DNS failure
certificate expiry
third-party slowdown
retry storm
region failure
```

Failure simulation must produce an event timeline explaining causality.

---

# 18. Time Travel

Every simulation should create an inspectable event timeline:

```text
00:00 Traffic begins
00:18 DB pool 80%
00:25 Queue starts growing
00:31 p99 > target
00:34 Timeout rate increases
00:37 Retry amplification begins
00:44 Database saturated
```

Users should be able to scrub backward and forward.

---

# 19. Architecture Comparison

Users should clone architectures.

```text
Baseline
Alternative A
Alternative B
```

Change:

```text
Postgres → DynamoDB
Kafka → RabbitMQ
Java → Go
REST → gRPC
monolith → services
cache strategy
replication strategy
deployment topology
```

Run identical workloads.

Compare measurable results and qualitative complexity.

No fake overall "winner."

---

# 20. Best-Practice Engine

Best practices should be rules with applicability conditions.

Example:

```text
Rule:
Bound retries.

Applicable when:
network call exists.

Check:
retry count configured?
backoff?
jitter?
retryable error classification?

Severity:
depends on criticality.

Evidence:
connection X.

Recommendation:
specific to system.
```

Rule result states:

```text
PASS
WARNING
FAIL
NOT_APPLICABLE
UNKNOWN
```

`NOT_APPLICABLE` must be a first-class result.

---

# 21. "How Major Systems Do It"

Create structured case studies.

Case-study schema:

```text
Company
System/subsystem
Period/date
Problem
Scale
Constraints
Previous architecture
New architecture
Technology choices
Why
Tradeoffs
Operational lessons
Outcome
Public sources
What remains relevant
What may now be outdated
Applicability conditions
```

Do not create vague pages such as:

```text
"Netflix Architecture"
```

Prefer:

```text
Netflix CDN
Netflix playback
Netflix observability
Netflix data infrastructure
```

---

# 22. AI Engineering Advisor

Do not make AI merely a chatbot.

AI operates over selected system context.

Expert lenses:

```text
Principal Engineer
Backend Engineer
Database Engineer
Distributed Systems Engineer
SRE
Security Engineer
Performance Engineer
Cloud Architect
Cost Engineer
```

These are perspectives over a shared reasoning system, not completely independent personas with inconsistent facts.

---

# 23. AI Response Contract

Architecture recommendations should ideally conform to:

```text
Finding
Severity
Affected Components
Evidence
Reasoning Summary
Impact
Recommendation
Alternatives
Tradeoffs
Implementation Outline
Validation Plan
Confidence
Sources
```

The underlying structured output should be machine-readable even when rendered beautifully.

---

# 24. Recommendation Simulation

This is a major differentiator.

AI recommendation:

```text
Introduce read-through/catalog caching.
```

User selects:

```text
SIMULATE
```

System creates an architecture branch and applies the change.

Then runs identical workload.

Display:

```text
                     CURRENT       PROPOSED
p99                    ...
DB utilization         ...
cache utilization      ...
error rate             ...
estimated cost         ...
new complexity         ...
new failure modes      ...
```

Recommendation becomes experimentally inspectable.

---

# 25. SaaS Architecture

Start simple.

Recommended initial shape:

```text
Browser
   ↓
Next.js application
   ↓
Application/domain layer
   ↓
Supabase
   ├─ Postgres
   ├─ Auth
   └─ Storage
   ↓
Background workers
   ↓
Simulation engine
```

Do not begin with microservices.

The platform exists partly to teach people not to create unnecessary distributed systems; its own architecture should follow that principle.

---

# 26. Authentication

Supabase is suitable for the initial auth/database foundation. Its current Auth supports Google, Apple and numerous other providers, as well as custom OAuth/OIDC providers.

Desired UX:

```text
Continue with Google
Continue with Apple
Continue with ChatGPT
Email / magic link
```

"Sign in with ChatGPT" exists but is currently a partner/participating-application capability rather than something the project should assume is universally self-service. Treat it as an optional provider integration instead of a foundational dependency.

Canonical identity:

```text
user
 ├─ identities
 │   ├─ google
 │   ├─ apple
 │   ├─ chatgpt
 │   └─ email
 └─ memberships
```

---

# 27. Authorization

Model authorization around:

```text
User
Workspace
Organization
Membership
Role
Project
```

Possible roles:

```text
owner
admin
editor
viewer
```

Supabase RLS should protect exposed multi-tenant data. Current Supabase guidance explicitly recommends RLS and corresponding grants/policies for exposed schemas.

Write tests for authorization rules.

---

# 28. Billing

Initial India-first payment provider:

```text
Razorpay
```

Razorpay currently provides subscription-plan APIs and recurring-plan concepts suitable for implementing subscriptions.

Keep billing behind a provider abstraction:

```text
BillingProvider
 createCustomer()
 createSubscription()
 cancelSubscription()
 verifyWebhook()
 createCheckout()
```

This allows adding another provider later.

---

# 29. Entitlements

Never determine product access directly from Razorpay state.

Maintain internal:

```text
subscriptions
entitlements
usage
credits
```

Example entitlement:

```text
advanced_simulations = true
private_projects = 10
ai_queries = 500
analysis_credits = 100
```

---

# 30. Pricing Concept

Suggested model:

### Free

```text
Knowledge universe
Technology comparisons
Basic architecture editor
Basic simulation
Public projects/templates
Limited AI
```

### Pro

```text
Private projects
Advanced simulations
AI reviews
Saved scenarios
Architecture comparison
Higher limits
```

### Team

```text
Shared workspaces
Comments
Permissions
Review workflows
Team history
Higher usage
```

### Analysis Credits

Consumed by expensive repository analysis.

### Enterprise

```text
SSO/SAML
Audit logs
Private ingestion
Custom retention
Private networking
Large repository support
Enterprise support
```

Do not offer unlimited repo analysis.

---

# 31. Analysis Credits

Internally meter:

```text
LLM input
LLM output
embeddings
retrieval
analysis compute
simulation compute
storage
```

Externally expose predictable units:

```text
Analysis Credits
```

Possible operations:

```text
Quick Scan
Standard Analysis
Deep Analysis
Security Review
Database Review
Performance Review
Incremental Re-analysis
```

Exact credit economics should be determined after measuring real cost.

---

# 32. Repository Analysis — Late Phase

Supported future inputs:

```text
GitHub
GitLab
ZIP
Local repository
Docker Compose
Kubernetes manifests
Terraform
OpenAPI
Database schema
Architecture definitions
```

Repository access should initially be read-only.

Write permissions are separate and only requested for explicit future features such as automatic PR creation.

---

# 33. Repository Ingestion Architecture

Never implement:

```text
repository
 ↓
send entire repository to LLM
```

Instead:

```text
Repository
   ↓
Language detection
   ↓
Parsers / AST
   ↓
Symbol index
   ↓
Dependency extraction
   ↓
Configuration extraction
   ↓
API detection
   ↓
Database interaction detection
   ↓
Messaging interaction detection
   ↓
Service inference
   ↓
System Graph
   ↓
Retrieval index
   ↓
Targeted LLM analysis
```

---

# 34. Incremental Analysis

First analysis:

```text
full parse/index
```

Future commits:

```text
diff
 ↓
changed symbols
 ↓
dependency impact
 ↓
affected graph
 ↓
targeted re-analysis
```

This reduces cost and enables architecture-diff functionality.

---

# 35. Architecture Diff

For any commit/PR:

```text
+ service
- dependency
+ database table
+ external API
+ Kafka producer
! new synchronous dependency
! changed critical path
! additional blast radius

✓ findings resolved
✕ findings introduced
```

This could eventually be one of the strongest commercial features.

---

# 36. Production Digital Twin

Last major platform layer.

Connect:

```text
OpenTelemetry
Prometheus
Kubernetes
AWS
GCP
Azure
Datadog
other telemetry
```

OpenTelemetry is particularly suitable as an eventual neutral ingestion layer because it standardizes traces, metrics and logs without binding the platform to one observability vendor.

Modes become:

```text
DESIGN
SIMULATED
LIVE
```

---

# 37. Recommended Repository Structure

```text
/
├── README.md
├── AGENTS.md
├── PROJECT_STATE.yaml
├── CHANGELOG.md
│
├── apps/
│   ├── web/
│   ├── worker/
│   └── simulator/
│
├── packages/
│   ├── domain/
│   ├── system-graph/
│   ├── knowledge/
│   ├── simulation/
│   ├── canvas/
│   ├── analysis/
│   ├── ai/
│   ├── billing/
│   ├── auth/
│   ├── telemetry/
│   ├── ui/
│   ├── config/
│   └── test-utils/
│
├── content/
│   ├── technologies/
│   ├── concepts/
│   ├── patterns/
│   ├── best-practices/
│   └── case-studies/
│
├── docs/
│   ├── 00-product/
│   ├── 01-architecture/
│   ├── 02-ui/
│   ├── 03-knowledge/
│   ├── 04-simulation/
│   ├── 05-ai/
│   ├── 06-saas/
│   ├── 07-analysis/
│   ├── 08-production/
│   ├── 09-engineering/
│   └── 10-project/
│
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── e2e/
│   ├── simulation/
│   └── evaluation/
│
├── scripts/
│
└── infra/
```

Use a monorepo initially.

Do not prematurely separate deployables.

---

# 38. Documentation Structure

## `/docs/00-product`

```text
PRD.md
PRODUCT_PRINCIPLES.md
PERSONAS.md
USER_JOURNEYS.md
FEATURE_MATRIX.md
SCOPE.md
GLOSSARY.md
MONETIZATION.md
```

## `/docs/01-architecture`

```text
SYSTEM_OVERVIEW.md
SYSTEM_GRAPH.md
KNOWLEDGE_GRAPH.md
DOMAIN_MODEL.md
DATA_MODEL.md
EVENT_MODEL.md
ARCHITECTURE_BOUNDARIES.md
SECURITY_MODEL.md
```

## `/docs/02-ui`

```text
UX_PRINCIPLES.md
INFORMATION_ARCHITECTURE.md
CANVAS.md
INSPECTOR.md
SIMULATION_UI.md
COMPARISON_UI.md
KNOWLEDGE_UI.md
DESIGN_SYSTEM.md
ACCESSIBILITY.md
```

## `/docs/03-knowledge`

```text
CONTENT_SCHEMA.md
SOURCE_POLICY.md
TECHNOLOGY_PAGES.md
COMPARISON_ENGINE.md
BEST_PRACTICES.md
CASE_STUDIES.md
FRESHNESS_POLICY.md
```

## `/docs/04-simulation`

```text
SIMULATION_ENGINE.md
EVENT_ENGINE.md
COMPONENT_MODELS.md
WORKLOADS.md
FAILURES.md
METRICS.md
VALIDATION.md
PERFORMANCE.md
```

## `/docs/05-ai`

```text
AI_ARCHITECTURE.md
ADVISOR.md
EXPERT_LENSES.md
CONTEXT_RETRIEVAL.md
STRUCTURED_OUTPUTS.md
PROMPT_POLICY.md
EVALUATION.md
COST_CONTROL.md
```

## `/docs/06-saas`

```text
AUTH.md
AUTHORIZATION.md
WORKSPACES.md
BILLING.md
ENTITLEMENTS.md
USAGE_METERING.md
PRIVACY.md
RETENTION.md
```

## `/docs/07-analysis`

```text
REPO_INGESTION.md
LANGUAGE_PARSING.md
STATIC_ANALYSIS.md
ARCHITECTURE_EXTRACTION.md
RETRIEVAL_INDEX.md
DEEP_ANALYSIS.md
INCREMENTAL_ANALYSIS.md
CHANGE_IMPACT.md
DATA_SECURITY.md
```

## `/docs/08-production`

```text
TELEMETRY_INGESTION.md
OPENTELEMETRY.md
DIGITAL_TWIN.md
LIVE_GRAPH.md
MODEL_CALIBRATION.md
```

## `/docs/09-engineering`

```text
LOCAL_DEVELOPMENT.md
CODING_STANDARDS.md
API_GUIDELINES.md
DATABASE_GUIDELINES.md
TESTING.md
OBSERVABILITY.md
DEPLOYMENT.md
SECURITY.md
PERFORMANCE_BUDGETS.md
```

## `/docs/10-project`

```text
ROADMAP.md
MILESTONES.md
BACKLOG.md
RISKS.md
DECISIONS.md
HANDOFF.md
RELEASES.md
```

---

# 39. Documentation Rule

The documentation hierarchy has clear authority.

When information conflicts:

```text
1. PROJECT_STATE.yaml
2. Accepted ADR
3. Architecture docs
4. Product docs
5. Roadmap/backlog
6. Code comments
7. Conversation history
```

Conversation history is never canonical project state.

---

# 40. `AGENTS.md`

Every coding model reads this first.

It should contain:

```text
What this product is
Current milestone
Where canonical documentation lives
Repository architecture
Commands
Testing requirements
Definition of done
Files/models must not casually change
How to update PROJECT_STATE.yaml
How to create ADRs
How to report incomplete work
Handoff procedure
```

Critical rule:

> Never claim a task is complete unless code, tests and documentation have been updated.

---

# 41. `PROJECT_STATE.yaml`

This is the most important handoff file.

Suggested structure:

```yaml
project:
  name: backend-intelligence-platform
  stage: planning
  current_release: R0
  current_milestone: M0

status:
  health: green
  last_updated: 2026-09-20
  updated_by: human

current_focus:
  - finalize domain model
  - bootstrap repository
  - prototype architecture canvas

completed: []

in_progress: []

blocked: []

next:
  - M0.1 repository bootstrap
  - M0.2 system graph schema
  - M0.3 canvas spike

deferred:
  - 3d_visualization
  - repository_ingestion
  - production_telemetry

decisions:
  - ADR-001
  - ADR-002

risks:
  - RISK-001
  - RISK-002

metrics:
  overall_percent: 0
  release_percent: 0
```

Models must edit this after meaningful work.

---

# 42. Progress Status Vocabulary

Use only:

```text
NOT_STARTED
READY
IN_PROGRESS
BLOCKED
IN_REVIEW
DONE
DEFERRED
CANCELLED
```

Do not use vague states like:

```text
mostly done
almost done
basically complete
```

---

# 43. Task Schema

Every substantial task gets:

```text
ID
Title
Status
Release
Milestone
Priority
Dependencies
Owner
Goal
Scope
Non-goals
Acceptance criteria
Tests required
Docs affected
Risks
Notes
```

Example:

```text
ID: CANVAS-003
Title: Connect architecture nodes
Status: READY
Release: R1
Milestone: M1.2
Priority: P0

Goal:
Allow typed edges between system nodes.

Acceptance:
- drag connection between nodes
- edge type selectable
- invalid relationships rejected
- persisted to system graph
- undo/redo works
- unit tests
- E2E test
- SYSTEM_GRAPH.md updated
```

---

# 44. Definition of Done

A task is `DONE` only when applicable requirements are satisfied:

```text
implementation complete
type checking passes
lint passes
unit tests pass
integration tests pass
E2E path passes
accessibility checked
error states handled
loading states handled
documentation updated
tracker updated
no hidden TODO required for feature correctness
```

If anything material is missing:

```text
IN_PROGRESS
```

not `DONE`.

---

# 45. Decision Records

Use:

```text
/docs/10-project/decisions/
ADR-0001-use-supabase.md
ADR-0002-canvas-rendering.md
ADR-0003-simulation-model.md
...
```

ADR schema:

```text
Title
Status
Date
Context
Decision
Alternatives considered
Why
Consequences
Revisit conditions
```

Never silently redesign major architecture.

Create or amend an ADR.

---

# 46. Initial ADRs

Create these before significant implementation:

```text
ADR-0001 Monorepo
ADR-0002 Next.js application shell
ADR-0003 Supabase initial persistence/auth
ADR-0004 React Flow architecture editor
ADR-0005 ELK graph layout
ADR-0006 Separate domain model from rendering
ADR-0007 Discrete-event simulation direction
ADR-0008 Knowledge content schema
ADR-0009 Razorpay billing abstraction
ADR-0010 Repository analysis deferred
ADR-0011 3D deferred
```

---

# 47. Risk Register

Initial risks:

### RISK-001 — Scope explosion

Mitigation:

Strict release gates.

### RISK-002 — Beautiful UI, fake simulation

Mitigation:

Simulation correctness tests and clear model assumptions.

### RISK-003 — AI recommendation hallucination

Mitigation:

Evidence contracts, structured retrieval, citations, confidence and simulation.

### RISK-004 — Knowledge freshness

Mitigation:

Source metadata, publication dates and refresh jobs.

### RISK-005 — Architecture editor performance

Mitigation:

Benchmark graph sizes early; separate editor graph from traffic animation rendering.

### RISK-006 — Repository-analysis cost

Mitigation:

Structural indexing and incremental analysis before LLM expansion.

### RISK-007 — Unbounded technology catalog

Mitigation:

Small initial catalog with depth requirements.

### RISK-008 — Product becomes overwhelming

Mitigation:

Progressive disclosure and zoom/lens system.

### RISK-009 — Simulations imply false precision

Mitigation:

Confidence ranges, assumptions and calibration labels.

### RISK-010 — Multi-tenant data leakage

Mitigation:

RLS, authorization tests and security reviews.

---

# 48. Release Roadmap

## R0 — Foundation

Goal:

Create a stable project foundation.

Deliverables:

```text
repository
documentation
domain model
system graph schema
knowledge schema
UI design foundations
canvas prototype
CI
testing infrastructure
```

Exit condition:

A simple architecture can be represented and persisted.

---

# 49. R1 — Explore

Goal:

Build an outstanding engineering knowledge experience.

Deliver:

```text
technology catalog
technology pages
interactive concepts
comparison engine
best-practice content schema
source system
search
```

Initial content:

```text
Java
Go
Rust
Node
Python

Postgres
Redis
Kafka
RabbitMQ

REST
gRPC
WebSocket

caching
queues
load balancing
retries
timeouts
connection pools
```

Exit condition:

The platform is useful without creating an architecture.

---

# 50. R2 — Design

Goal:

Make architecture creation excellent.

Deliver:

```text
architecture canvas
typed nodes
typed edges
grouping
hierarchy
inspector
auto-layout
undo/redo
save/load
templates
HLD/LLD navigation
knowledge integration
technology alternatives
```

Exit condition:

A meaningful backend can be designed entirely in the application.

---

# 51. R3 — Simulate

Goal:

Turn diagrams into executable systems.

Deliver:

```text
event engine
request flow
workloads
queues
latency
throughput
connection pools
cache behavior
basic database behavior
metrics
timeline
animation
```

Exit condition:

Two architectures can produce measurably different behavior under the same workload.

---

# 52. R4 — Break

Goal:

Teach reliability through failures.

Deliver:

```text
component failure
latency injection
connection exhaustion
cache failure
retry storms
broker failure
DB failure
network problems
timeline causality
```

Exit condition:

Users can identify why an architecture collapses.

---

# 53. R5 — Compare

Goal:

Turn architecture alternatives into experiments.

Deliver:

```text
architecture branching
A/B architectures
shared workloads
metric comparison
tradeoff visualization
technology replacement
cost/complexity annotations
```

Exit condition:

Users can experimentally compare architectural choices.

---

# 54. R6 — Advise

Goal:

Add high-quality engineering intelligence.

Deliver:

```text
architecture review
expert lenses
context retrieval
best-practice reasoning
recommendations
anti-overengineering recommendations
explanation chains
confidence
citations
```

Exit condition:

AI recommendations are grounded in system context and inspectable evidence.

---

# 55. R7 — Recommendation Simulation

Goal:

Close the reasoning loop.

Deliver:

```text
recommendation → architecture patch
branch creation
automatic simulation
before/after results
tradeoff explanation
accept/reject/save
```

Exit condition:

Important recommendations can be tested before adoption.

---

# 56. R8 — SaaS Commercial Foundation

Some account functionality may exist earlier.

Mature:

```text
Google auth
Apple auth
email auth
ChatGPT auth if available
workspaces
organizations
RBAC
billing
subscriptions
entitlements
usage metering
analysis credits
```

Exit condition:

The platform can safely support paying users.

---

# 57. R9 — Repository Ingestion

Goal:

Convert real code into structured system information.

Deliver:

```text
GitHub connection
repository indexing
language detection
AST parsing
dependency extraction
config parsing
API extraction
database usage extraction
message usage extraction
system graph generation
```

Exit condition:

Selected repositories generate a useful first-pass architecture.

---

# 58. R10 — Project Intelligence

Deliver:

```text
automatic architecture reconstruction
code ↔ architecture navigation
best-practice analysis
architecture findings
dependency analysis
specialist reviews
improvement roadmap
```

Exit condition:

A real project can receive a meaningful architectural review.

---

# 59. R11 — Incremental Intelligence

Deliver:

```text
commit diff
affected-symbol analysis
graph diff
PR architecture review
finding regression detection
incremental AI analysis
```

Exit condition:

Subsequent analysis is substantially cheaper and faster than first ingestion.

---

# 60. R12 — Live Systems

Deliver:

```text
OpenTelemetry ingestion
traces
metrics
logs where useful
Kubernetes metadata
cloud metadata
live topology
```

Exit condition:

Architecture can reflect observed production behavior.

---

# 61. R13 — Digital Twin

Deliver:

```text
simulation calibration
observed-vs-simulated comparison
production incidents
architecture history
capacity forecasting
change validation
```

This is the long-term system.

---

# 62. 3D Strategy

3D is explicitly deferred.

3D should be added only when:

```text
the 2D interaction model is proven
simulation semantics are stable
large architectures genuinely benefit
performance budgets allow it
```

3D must improve comprehension.

It must not exist merely because it looks impressive.

---

# 63. Milestone Breakdown — Immediate

## M0.1 Repository Foundation

```text
[ ] monorepo created
[ ] package manager configured
[ ] linting
[ ] formatting
[ ] type checking
[ ] unit test runner
[ ] E2E framework
[ ] CI
[ ] environment handling
[ ] docs skeleton
[ ] AGENTS.md
[ ] PROJECT_STATE.yaml
```

## M0.2 Domain Model

```text
[ ] node schema
[ ] edge schema
[ ] technology reference
[ ] hierarchical graph
[ ] serialization
[ ] schema versioning
[ ] validation
[ ] migrations
[ ] tests
```

## M0.3 Canvas Spike

```text
[ ] render nodes
[ ] render edges
[ ] create node
[ ] delete node
[ ] connect
[ ] pan
[ ] zoom
[ ] select
[ ] inspector
[ ] persistence
[ ] 500-node performance benchmark
```

## M0.4 Knowledge Spike

```text
[ ] technology schema
[ ] 3 technologies
[ ] comparison schema
[ ] source metadata
[ ] knowledge UI prototype
```

## M0.5 Simulation Spike

```text
[ ] minimal event scheduler
[ ] request entity
[ ] service node
[ ] queue
[ ] latency
[ ] throughput
[ ] basic metrics
[ ] deterministic seeded simulation
[ ] tests
```

---

# 64. Testing Strategy

## Unit tests

Use for:

```text
domain models
graph validation
rule evaluation
simulation components
billing logic
usage accounting
```

## Integration tests

Use for:

```text
database
auth
RLS
worker queues
simulation persistence
AI structured outputs
```

## E2E tests

Critical paths:

```text
create architecture
save architecture
reload architecture
simulate
compare
sign in
upgrade
```

## Simulation correctness tests

Examples:

```text
zero traffic → zero queue
capacity > traffic → bounded queue
traffic > capacity → queue grows
cache hit → backend request avoided
timeout → expected failure
bounded retries → bounded amplification
same seed → deterministic result
```

## AI evaluation

Create curated architecture fixtures with known issues.

Evaluate:

```text
finding precision
finding recall
evidence correctness
recommendation relevance
false-positive rate
overengineering rate
citation validity
```

---

# 65. Performance Budgets

Define budgets before problems emerge.

Initial targets should be treated as engineering goals, not promises.

Examples:

```text
canvas interaction: 60fps target
500-node graph: usable
1000-node graph: inspect degradation
simulation UI: no main-thread lockups
large simulation: worker execution
initial page JS: monitored
knowledge search: sub-second perceived response where cached
```

Record measured values rather than guessing.

---

# 66. UI Quality Bar

The UI is itself a major product differentiator.

Requirements:

```text
smooth zoom/pan
keyboard navigation
command palette
excellent empty states
no modal explosion
progressive disclosure
persistent selection
fast transitions
dark/light themes
accessible contrast
high information density without clutter
excellent inspector hierarchy
beautiful typography
consistent spacing
meaningful motion
```

Animation must communicate state.

Avoid decorative motion.

---

# 67. Design-System Components

Eventually define:

```text
SystemNode
SystemEdge
InspectorSection
Metric
Finding
Recommendation
TechnologyChip
ConfidenceIndicator
EvidenceReference
TimelineEvent
SimulationControl
ComparisonTable
TradeoffView
SourceBadge
ArchitectureBreadcrumb
LensSelector
```

---

# 68. Content Source Policy

Engineering knowledge must distinguish:

```text
official documentation
engineering blogs
academic papers
benchmarks
community experience
model-generated explanation
```

Every factual case study should retain source metadata.

Store:

```text
URL
publisher
author
published date
retrieved date
source type
technology versions
confidence
```

Never silently turn anecdotal claims into universal engineering facts.

---

# 69. Knowledge Freshness

Content states:

```text
CURRENT
AGING
REVIEW_REQUIRED
HISTORICAL
```

Examples:

```text
language API → frequent refresh
architecture principle → slow refresh
company engineering post → historical context
pricing → very frequent refresh
```

---

# 70. Security Baseline

Before accepting customer repositories:

```text
tenant isolation reviewed
RLS tests
encryption
secret scanning
access logs
repo permission scoping
deletion workflow
retention controls
provider token handling
secure webhook verification
dependency scanning
backups
restore tests
```

Repository ingestion must not launch before this gate passes.

---

# 71. Data Classes

Define:

```text
PUBLIC_KNOWLEDGE
USER_PROFILE
PROJECT_METADATA
SOURCE_CODE
DERIVED_ARCHITECTURE
TELEMETRY
BILLING
SECRETS
```

Each class gets:

```text
storage
encryption
retention
access rules
deletion process
logging rules
```

---

# 72. AI Cost Controls

Required before deep analysis:

```text
model routing
context budgets
caching
structured retrieval
incremental analysis
batching
token accounting
user quota
hard spending limits
job cancellation
analysis estimation
```

Never rely on "we'll optimize tokens later."

---

# 73. Progress Dashboard

`/docs/10-project/MILESTONES.md` should include a table like:

| Milestone | Status | Progress | Blockers | Exit Criteria |
|---|---|---:|---|---|
| M0 Foundation | NOT_STARTED | 0% | — | base project works |
| M1 Knowledge | NOT_STARTED | 0% | M0 | useful Explore product |
| M2 Design | NOT_STARTED | 0% | M0 | usable architecture studio |
| M3 Simulation | NOT_STARTED | 0% | M2 | executable architecture |
| M4 Failure | NOT_STARTED | 0% | M3 | chaos scenarios |
| M5 Compare | NOT_STARTED | 0% | M3 | experiment alternatives |
| M6 Advisor | NOT_STARTED | 0% | M1/M2 | grounded AI reviews |
| M7 SaaS | NOT_STARTED | 0% | M0 | paid accounts |
| M8 Repository | DEFERRED | 0% | M6/M7 | automatic graph extraction |
| M9 Project Analysis | DEFERRED | 0% | M8 | meaningful real-project review |
| M10 Live | DEFERRED | 0% | M9 | telemetry-derived topology |

Percentages must come from task completion, not subjective guesses.

---

# 74. Handoff Protocol

When handing the project to another model, provide only:

```text
1. AGENTS.md
2. PROJECT_STATE.yaml
3. relevant milestone document
4. relevant architecture docs
5. accepted ADRs touching the task
```

Do not require the model to read the entire documentation tree.

---

# 75. Handoff Prompt

Canonical handoff instruction:

```text
You are continuing development of this project.

Before changing code:

1. Read AGENTS.md.
2. Read PROJECT_STATE.yaml.
3. Read the current milestone.
4. Read architecture docs referenced by that milestone.
5. Read relevant accepted ADRs.
6. Inspect existing implementation and tests.

Do not assume roadmap items are implemented.

Do not redesign accepted architectural decisions without creating
or proposing an ADR.

Implement the highest-priority READY task unless the user gives
a different explicit instruction.

Before finishing:

1. Run relevant validation/tests.
2. Update documentation affected by the change.
3. Update task status.
4. Update PROJECT_STATE.yaml.
5. Record blockers honestly.
6. Provide a concise handoff summary.

Never mark unfinished work DONE.
```

---

# 76. Model Completion Report

Every model that works on the repository should end with:

```text
Completed
Changed
Tests
Documentation
Decisions
Known Issues
Blocked
Next Recommended Task
```

This makes model-to-model continuation far safer.

---

# 77. Session Log

Optionally maintain:

```text
/docs/10-project/sessions/
2026-09-20-bootstrap.md
2026-09-21-system-graph.md
...
```

Session logs are historical.

They are not canonical state.

Useful fields:

```text
Goal
Completed
Files changed
Tests
Decisions
Issues discovered
Next task
```

---

# 78. Backlog Rules

Backlog priorities:

```text
P0 — required for current release
P1 — strongly desired
P2 — useful
P3 — future
```

Separate:

```text
BACKLOG
ICEBOX
```

The giant future vision belongs partly in the icebox.

Do not allow future ideas to overwhelm current milestones.

---

# 79. Scope Gates

Before beginning each release answer:

```text
What new user capability does this release unlock?

Can it be tested?

Can it be demoed?

Does it depend on something unfinished?

What are we explicitly NOT building?
```

A release without a clear user capability should not exist.

---

# 80. Initial Build Sequence

The actual first engineering sequence should be:

```text
01 Docs/bootstrap
02 Domain model
03 System graph
04 Minimal persistence
05 Canvas prototype
06 Inspector
07 Knowledge schema
08 Technology pages
09 Comparison engine
10 Simulation event engine
11 Basic service simulation
12 Traffic visualization
13 Best-practice rule engine
14 Failure engine
15 Architecture branching
16 AI context model
17 AI review
18 Recommendation simulation
19 SaaS maturation
20 Repository ingestion
```

---

# 81. Do Not Build Yet

Explicit deferred list:

```text
3D
production telemetry
automatic PRs
IDE plugin
mobile application
multi-cloud import
massive technology catalog
self-hosted enterprise agent
complex collaboration
repo analysis
full Kubernetes discovery
full Terraform reconstruction
```

These are not forgotten.

They are deliberately sequenced later.

---

# 82. Success Criteria by Stage

## Early

Users say:

> "I finally understand how this works."

## Architecture studio

Users say:

> "I can reason about my design better here than in a static diagram."

## Simulation

Users say:

> "I understand what breaks and why."

## Advisor

Users say:

> "This recommendation actually understands my architecture."

## Repository intelligence

Users say:

> "This reconstructed our system accurately enough to be useful."

## Digital twin

Users say:

> "This predicts and explains production behavior."

---

# 83. Primary Product Metric Philosophy

Do not prematurely optimize for:

```text
daily active users
number of diagrams
number of AI prompts
```

Early quality metrics matter more:

```text
simulation correctness
architecture completion rate
recommendation acceptance
recommendation false positives
repeat comparison usage
knowledge depth engagement
time-to-understand
analysis accuracy
```

Commercial metrics arrive after product usefulness.

---

# 84. Immediate Next Action

The project should now move into **R0 / Foundation**.

The first deliverable is not the pretty product.

It is:

```text
Repository skeleton
+
canonical documentation structure
+
PROJECT_STATE.yaml
+
AGENTS.md
+
System Graph v0 schema
+
Knowledge Graph v0 schema
+
minimal architecture canvas spike
```

Only after those foundations exist should feature implementation accelerate.

---

# 85. Final Product Architecture

Long-term:

```text
                     ENGINEERING KNOWLEDGE
                              │
                              ▼
                       KNOWLEDGE GRAPH
                              │
                              │
                              ▼
REPOSITORIES ────────→ SYSTEM GRAPH ←──────── MANUAL DESIGN
     │                      │
     │                      │
     │                 SIMULATION
     │                      │
     │                      ▼
     │                 AI ADVISOR
     │                      │
     │                      ▼
     │              RECOMMENDATIONS
     │                      │
     │                      ▼
     └──────────────→ CHANGE ANALYSIS
                            │
                            ▼
                    PRODUCTION TELEMETRY
                            │
                            ▼
                       DIGITAL TWIN
```

That shared system graph is the spine of the platform.

Everything else attaches to it.

---

# 86. Non-Negotiable Product Standard

At every stage we should be able to answer:

> Is this helping someone understand a software system more deeply or make a better engineering decision?

If the answer is no, the feature probably does not belong.

The long-term ambition remains enormous.

The implementation strategy should remain disciplined.

**Deep before broad.  
Correct before impressive.  
Useful before flashy.  
Context before recommendations.  
Evidence before confidence.  
Simulation before 3D.  
Architecture understanding before repository analysis.**

The key handoff mechanism is `AGENTS.md + PROJECT_STATE.yaml + current milestone + relevant ADRs`; that should prevent another model from needing this chat history at all. The stack choices above are deliberately modular: for example, Next.js remains a reasonable application shell, React Flow provides the initial node editor, ELK handles automatic layout, and PixiJS can later handle high-volume visual simulation rather than forcing one renderer to do everything.

The next concrete step is **R0**: turn this blueprint into the actual repository documentation skeleton and tracker files, then define `SystemGraph v0` precisely enough that implementation can begin without architecture drift.
