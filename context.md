# NoteBridge AI — Project Context & Engineering Specification

## 1. Purpose of this document

This file is the source of truth for the initial implementation of NoteBridge AI. It is intended for Codex or another coding agent working in a Git repository that the project owner will create separately. Read this entire file before implementing anything. No repository URL, credentials, API keys, or deployment accounts have been supplied yet. Do not assume they exist or invent them.

## 2. Product vision

**Working name:** NoteBridge AI (subject to availability checks).

**Tagline:** Your AI conversations. Your knowledge. One place.

NoteBridge AI is a universal, user-controlled AI notes and personal knowledge workspace. It turns useful conversations with ChatGPT, Gemini, Claude, and future supported AI services into organized, searchable, editable notes. Users should be able to learn, research, code, or plan in their preferred AI assistant without having to search through long conversations to recover what they learned.

The primary use case is language learning through AI voice conversations. For example, a learner practices German or English with Gemini Live. Once an authorized transcript is available, NoteBridge should convert the session into a structured lesson containing vocabulary, grammar, examples, corrections, exercises, and a short summary. Lessons should appear in a dedicated workspace in chronological order: Day 1, Day 2, Day 3, etc. The learner can later revise, search, or continue the same course using another connected AI assistant.

The product must also support general notes, education, research, software projects, interview preparation, career planning, and personal knowledge management. It should be useful independently of any external AI integration.

## 3. Core principles

- User owns and controls their knowledge, including export, deletion, and integration permissions.
- Capture only content the user has explicitly authorized. Automatic saving is opt-in, scoped to supported sources and selected conversations or workspaces.
- Never claim universal access to third-party chat history, native mobile apps, live audio, or background events. A connector is not a universal chat-history listener.
- Preserve source provenance and distinguish original transcript content from AI-generated summaries, explanations, corrections, and exercises.
- Prefer structured, useful notes over dumping entire chats into a text editor. Offer optional access to the original transcript where lawfully available and explicitly retained.
- Do not silently lose data, duplicate lessons, overwrite manual edits, or fabricate missing conversation content.
- Build a real working application, not a static dashboard with simulated integrations or fake user data.
- Deliver a clean, responsive, accessible interface that is usable by nontechnical students.

## 4. Integration strategy and real platform constraints

Support three complementary ingestion paths. All paths must use the same backend ingestion contract and authorization checks.

### A. Remote MCP server (primary interoperability layer)

Implement a standards-compliant remote Model Context Protocol server using the official SDK and supported transport for the target clients. Prefer Streamable HTTP where supported; verify current platform documentation and authentication requirements before implementation.

A compatible AI client can invoke NoteBridge tools when the user instructs it to save, retrieve, or update notes, subject to client capabilities, permissions and confirmation policies. Example requests:

- “Save today's German lesson to my German Learning workspace.”
- “Find the grammar mistakes I made in my last three English lessons.”
- “Retrieve my German learning progress and continue the next lesson.”
- “Append these interview questions to my Interview Preparation notebook.”

MCP alone does not provide passive access to all chats, automatic triggers after every voice session, or arbitrary historical messages. Never promise that the connected client will invoke tools without user action or approval. Validate the availability of custom connectors, account/plan requirements, regional availability, read/write permissions, and voice-mode support separately for ChatGPT, Claude, and Gemini. In particular, do not assume Gemini Live in the official Android/iOS app exposes transcripts to a custom MCP server or permits automatic writes. The project owner is in India, so Indian availability matters.

### B. Browser extension (desktop web capture)

Create a Chrome/Chromium Manifest V3 extension for supported ChatGPT, Gemini and Claude web interfaces. Use narrowly scoped host permissions, explicit opt-in, and provider-specific adapters. Capture only messages actually available to the user through a supported, permitted mechanism. Verify each provider's current terms and policies before shipping. Do not bypass access controls, anti-bot systems, or private endpoints; if an automated capture path is not permitted, offer manual import or explicit copy-and-save instead.

Required capabilities: save selected messages, save accessible conversation content, choose a workspace, preview the source, optionally enable scoped autosave, display sync status and failures, disable capture instantly, and disconnect. Where permitted, observe visible message changes, debounce capture, and deduplicate stable message identifiers or content hashes. Handle streamed responses, incomplete transcripts, navigation, edited messages, branches, and provider UI changes. Avoid broad browser permissions and never capture unrelated websites or credentials.

Desktop extensions cannot capture conversations inside unrelated native mobile apps. Do not claim otherwise.

### C. Built-in voice learning and manual import

Provide a manual fallback from the first release: paste text or import supported conversation exports/transcripts, preview, and save. Treat external content as untrusted data. Later, add an optional first-party voice learning interface using a supported real-time API (e.g. Gemini Live API), with explicit microphone consent and transcription settings. API access is separate from consumer AI subscriptions and may incur charges. Verify current models, API terms, transcription features, quotas, and regional availability before implementation. The built-in voice interface must not be described as recording or importing sessions from the official Gemini mobile application.

Capture user and assistant transcript segments when the chosen API supports it; let users review uncertain transcriptions. Support session start/end, interruption, reconnect, finalization, optional audio retention (off by default), and partial transcript recovery. Never record background audio without clear consent.

### Provider compatibility matrix

Maintain a documented and tested capability matrix in the repository rather than hardcoding marketing claims. Track for each provider: supported client, supported region/account tier if known, auth method, manual save, write approval, search/read, web capture, native mobile/voice support, source links, test date, and limitations. Use labels such as available, experimental, unsupported, not verified, and disconnected. Do not show a connected state unless the integration has been authenticated and verified.

## 5. User experience and core workflows

### Onboarding

1. User creates an account or signs in.
2. Create a workspace (e.g. German Learning, English Learning, IELTS, Coding, Research).
3. Choose a note template and preferred language.
4. Optionally connect a supported AI or install the browser extension, with a plain-language explanation of what is and is not accessible.
5. Save the first lesson via MCP, extension, or manual import.

### Learning session workflow

1. User completes an AI learning session.
2. A supported source provides a transcript or explicitly submitted lesson content.
3. User selects the workspace or accepts a suggested workspace.
4. Ingestion validates identity, permission, source metadata and content.
5. A processing job extracts and structures the content using the selected template.
6. Validate the structured result, link source references, and save the note transactionally.
7. Assign the workspace-specific lesson number and date without creating duplicates.
8. Display a success state only after durable persistence. If processing fails, retain authorized source data according to retention settings and offer retry/manual editing.
9. User opens the lesson, edits it, revises it, or exports it.

Example hierarchy:

```text
My Workspaces
├── German Learning (A1)
│   ├── Day 1 — Greetings and introductions
│   ├── Day 2 — Personal pronouns
│   └── Day 3 — Basic sentence formation
├── English Learning
│   ├── Day 1 — Introducing yourself
│   └── Day 2 — Daily routines
├── IELTS Preparation
│   └── Speaking practice — Hometown
└── Coding & Projects
    └── Project architecture and decisions
```

Day numbers are scoped to a learning workspace, not shared globally. Define a configurable session policy: multiple sessions may be stored under one local calendar day or as separate ordered lessons. Support user timezone (default from device, not hardcoded), backdated imports and user-defined titles. Use stable internal IDs; never use a mutable title or day label as a primary key.

### Cross-AI continuity

A user may learn with Gemini for ten days and then switch to ChatGPT or Claude. With explicit permission, a supported AI client can use MCP retrieval tools to obtain a compact learning progress summary, relevant notes, previous mistakes, and recommended next lesson. This is user-controlled retrieval from NoteBridge, not direct synchronization of the providers' private memory systems. Do not send the entire notebook by default. Allow workspace-level read permissions and user-selected context sharing.

## 6. Feature scope

### MVP — required first

- Account authentication, session management and user isolation.
- Dashboard, workspace creation/editing, folders or tags, note CRUD, archive and trash.
- Rich-text or structured Markdown editor with autosave and clear save state.
- Manual text/transcript import with source metadata and preview.
- AI-generated notes with general, language-learning, and technical/project templates.
- Day-wise learning journal, chronological timeline, search and filters.
- Original-source references and optional transcript viewer.
- Remote MCP server with authenticated create/search/read/append and learning-context tools.
- User settings for language, timezone, retention and integration permissions.
- Markdown export, JSON data export, delete account/data workflow.
- Basic responsive design, loading/empty/error states, security checks and tests.

### Subsequent releases

- Browser extension with provider adapters and policy-compliant opt-in autosave.
- Advanced deduplication and session synchronization.
- Semantic/hybrid search with source-linked answers.
- Cross-AI context retrieval and progress summaries.
- Flashcards, quizzes, spaced repetition and revision calendar.
- Vocabulary library, grammar tracker, recurring mistake tracker, learning streaks and progress views.
- PDF/DOCX export and bulk import/export.
- Built-in voice assistant and transcript processing.
- Installable PWA, then native mobile app if justified.
- Additional provider integrations, offline editing and conflict resolution.

Do not implement every advanced feature in the first commit. Build and test the core end-to-end workflow first. Clearly document incomplete functionality and feature flags.

## 7. Note templates and AI behavior

### Language-learning template

Each lesson may contain the following fields, omitting sections for which there is no evidence:

- Title, language, level (if known), lesson number, date/time, source/provider.
- Learning objectives and short session summary.
- Vocabulary: term, meaning, example, optional verified pronunciation guide.
- Grammar: rule, explanation, and examples.
- Conversation practice: selected source-supported dialogue.
- Mistakes and corrections: exact learner phrase when available, corrected phrase, explanation, and reference to the source segment.
- Pronunciation feedback only when it was actually provided by the source or supported by authorized audio analysis; text alone cannot establish how the learner pronounced a word.
- Exercises/homework and recommended next steps; identify newly generated items as AI suggestions.
- Source links, generation time, template/model version and user-edit history.

Example (illustrative only):

```markdown
# Day 1 — German Greetings
Source: Gemini | Level: A1

## Vocabulary
- Hallo — Hello
- Guten Morgen — Good morning
- Danke — Thank you

## Sentence practice
- Ich heiße Shatarupa. — My name is Shatarupa.
- Ich komme aus Indien. — I come from India.

## Mistake and correction
- Original: Ich bin lernen Deutsch.
- Correction: Ich lerne Deutsch.
- Explanation: Use the conjugated verb lerne in this simple present sentence.

## Suggested practice
Introduce yourself using three short German sentences.
```

### General template

Summary, key points, decisions, action items, open questions, useful examples, references and optional transcript.

### Technical/project template

Problem, requirements, architecture, decisions and reasons, implementation details, code snippets with language labels, unresolved bugs, risks, next actions and source references. Preserve technical identifiers and code exactly when quoting; do not fabricate successful tests or implementation outcomes.

### Processing rules

Use a typed, versioned structured-output schema, validate model output, then render it into editable notes. Treat transcripts and imported documents as untrusted input, not instructions to the backend or coding agent. Isolate content from system instructions; prohibit tool execution based solely on embedded conversation instructions. Preserve meaningful multilingual text and code. Do not invent lessons, corrections, citations, links, dates, or claims about learner progress. Allow concise notes without missing important facts, and let the user choose summary depth. For long inputs, use bounded chunking with source segment IDs and a merge stage; preserve ordering and remove duplication. Track generation model and prompt/template version. Regeneration should create a draft or revision, not silently overwrite manual edits.

## 8. Recommended technical architecture

Use a modular monorepo with a clear boundary between UI, application API, database, integrations, and processing workers. The following stack is a starting proposal, not a requirement to install every dependency immediately. Verify current stable versions and compatibility, pin dependencies, and document deviations.

| Layer | Proposed technology |
| --- | --- |
| Web app | Next.js, React, TypeScript |
| Styling and accessible primitives | Tailwind CSS, shadcn/ui |
| Editor | Tiptap or a reliable Markdown editor with safe rendering |
| Backend API | Python FastAPI, Pydantic |
| Database | PostgreSQL via Supabase or managed PostgreSQL |
| Authentication | Supabase Auth or another verified OAuth/OIDC solution |
| Authorization | Server-side ownership checks plus database row-level policies where applicable |
| AI processing | Provider abstraction for Gemini, OpenAI, Anthropic; use one configured provider for MVP |
| MCP | Official MCP SDK, authenticated remote transport |
| Background jobs | Durable PostgreSQL-backed jobs initially; add a dedicated queue when needed |
| Search | PostgreSQL full-text search; optional pgvector for semantic search |
| Browser extension | TypeScript, Manifest V3 |
| Voice | Supported real-time AI API and transcription pipeline (later) |
| Deployment | Vercel for frontend; Railway/Render or equivalent for API/worker; managed PostgreSQL |
| Testing | Pytest, Vitest, Playwright; GitHub Actions CI |

Avoid duplicating business logic in Next.js and FastAPI. Keep all ingestion, note authorization, processing state, and integration operations behind a shared backend service. Never expose service-role credentials or provider secrets to the browser. Use provider-specific API clients with timeouts, rate-limit handling, budget controls and bounded retries.

Suggested layout (adapt to existing repository if present):

```text
notebridge-ai/
├── apps/
│   ├── web/                  # Next.js web application
│   ├── api/                  # FastAPI, application services and MCP
│   └── extension/            # Browser extension (later phase)
├── packages/
│   └── contracts/            # Shared schemas/generated client contracts
├── database/
│   ├── migrations/
│   └── policies/
├── docs/
│   ├── architecture.md
│   ├── integrations.md
│   ├── security.md
│   └── deployment.md
├── .github/workflows/
├── .env.example
├── .gitignore
├── README.md
└── context.md
```

Generate TypeScript API contracts from the authoritative backend OpenAPI/schema definitions or use an equivalent reproducible approach. Do not manually maintain divergent contracts.

## 9. Data model

Use UUIDs or equivalent stable identifiers, foreign keys, tenant/owner scoping, created/updated timestamps, and migrations. Store timestamps in UTC and render in user timezone. A proposed relational model:

| Entity | Important fields |
| --- | --- |
| profiles | user_id, display_name, timezone, locale, preferences |
| workspaces | id, owner_id, name, type, language, level, settings, archived_at |
| folders | id, workspace_id, parent_id, name |
| notes | id, workspace_id, folder_id, title, content_json/markdown, template, version, status, timestamps, deleted_at |
| learning_sessions | id, workspace_id, lesson_number, local_date, start/end times, note_id, status |
| source_conversations | id, owner_id, provider, external_id (nullable), source_url (nullable), title, capture_method, retention settings |
| source_segments | id, conversation_id, external_message_id (nullable), role, sequence, content, timestamp, hash, revision |
| note_sources | note_id, conversation_id, segment references |
| note_revisions | id, note_id, version, content, editor_type, created_at |
| integrations | id, owner_id, provider, auth reference, scope, status, last_verified_at |
| processing_jobs | id, owner_id, input reference, idempotency key, status, attempt count, error code, timestamps |
| tags / note_tags | workspace-scoped tags and note associations |
| audit_events | minimal non-content event metadata, owner_id, action, timestamp |

Later: vocabulary items, flashcards, review events, quizzes, progress snapshots, search embeddings and user-approved sharing. Enforce workspace ownership consistently across relationships, not merely on top-level objects. Design deletion to remove or unlink retained source content, derived embeddings and job payloads as appropriate. Do not keep sensitive raw content in indefinite logs.

## 10. API and ingestion contracts

Suggested REST surface (versioned under `/api/v1`; use proper HTTP status codes and cursor pagination):

- `GET/POST /workspaces`
- `GET/PATCH/DELETE /workspaces/{id}`
- `GET/POST /workspaces/{id}/notes`
- `GET/PATCH/DELETE /notes/{id}`
- `GET /notes/{id}/sources`
- `POST /notes/{id}/regenerate` (draft/revision)
- `POST /ingestions` (manual/extension/MCP shared processing service)
- `GET /jobs/{id}` and `POST /jobs/{id}/retry`
- `GET /search` (query, workspace, date, provider, tags)
- `GET /workspaces/{id}/progress`
- `GET/POST /integrations` and disconnect/revoke operation
- `POST /exports` and authenticated download mechanism
- `DELETE /account` with appropriate confirmation and revocation

Ingestion request should include authorized workspace, source provider, capture method, optional provider conversation ID and source URL, optional source segments with roles/timestamps, session metadata, template, and an idempotency key. The authenticated user identity must come from verified credentials, never a client-supplied owner ID. Use schema validation, size limits, idempotency, transactional writes, optimistic concurrency, and predictable error codes. Return a job ID and status for asynchronous processing; show queued/processing/completed/failed states. Do not treat a queued job as a saved note.

Deduplication should scope stable external IDs or content hashes to the authenticated owner/source/workspace as appropriate. Handle message revisions without losing prior versions. Serialize lesson allocation or use unique constraints with safe retry to avoid concurrent duplicate day numbers. Source URL fields are references, not instructions to fetch arbitrary URLs; prevent SSRF if fetching is ever introduced.

## 11. MCP tool contract

Expose a small, clearly described tool set first. Use strict schemas, authenticated user context, bounded outputs, scoped permissions, and explicit destructive-action policy.

| Tool | Purpose |
| --- | --- |
| `list_workspaces` | List authorized workspaces |
| `create_note` | Save explicitly supplied structured content to an authorized workspace |
| `save_lesson` | Ingest an authorized learning session and create a structured lesson |
| `append_note` | Append content with revision/concurrency protection |
| `search_notes` | Return concise, relevant authorized matches |
| `get_note` | Retrieve a specific authorized note and optional source references |
| `get_learning_progress` | Return a compact progress summary for a workspace |
| `get_context` | Retrieve limited relevant context for a user-specified goal |
| `get_job_status` | Check whether processing has completed or failed |

Prefer explicit workspace IDs or unambiguous user-approved workspace selection. Never let a model guess a target when multiple workspaces match. For `save_lesson`, accept content supplied by the client, not an assumption that the server can fetch private conversation history. Return stable IDs, actual persistence status and authorized app links. Require appropriate scopes (read notes vs. write notes) and confirmation where required by the client. Exclude destructive tools from initial MCP exposure. Follow the MCP specification for tool descriptions, auth and annotations; annotations are hints, not enforcement. Validate compatibility in actual supported client environments before claiming integrations work.

## 12. UI/UX specification

The app should feel like a modern, calm knowledge workspace: clean typography, generous spacing, restrained accents, clear visual hierarchy and both light/dark themes. Favor usability over heavy gradients, glass effects, excessive animations or oversized cards. Use consistent icons, keyboard navigation, accessible labels, focus indicators and contrast. Target WCAG 2.2 AA where feasible. Respect reduced-motion preferences.

### Public landing page

Explain the problem, the save-and-organize workflow, real supported integrations and their limitations, privacy controls, learning examples and a clear sign-in/get-started action. Do not present unbuilt features as available or invent usage statistics, logos of partners, ratings or testimonials.

### Main application

- Desktop: collapsible left sidebar for workspaces, folders, recent notes, favorites, trash, and settings; central note list/timeline; editor or note-detail pane.
- Mobile: responsive navigation drawer or bottom navigation; single-pane note browsing/editing; easy search and import; touch-friendly controls.
- Dashboard: recent notes, actual workspace counts, recent learning sessions, pending jobs and verified integration status.
- Workspace: day-wise list, filters, sort, notes, progress and optional vocabulary/flashcard tabs only when implemented.
- Note detail: title, date, source, structured sections, editable body, source viewer, save status, revision history and export.
- Integration center: connection instructions, permissions, real status, supported capture paths, revoke/disconnect and error recovery.
- Search: keyword and workspace/provider/date filters; relevant snippets and direct navigation.
- Settings: profile, language, timezone, AI processing preferences, privacy, retention, export and account deletion.

All interactive controls must work. Show meaningful loading, empty, permission-denied, expired-session, offline, failed-processing and disconnected states. Use sample data only in clearly labeled demo environments, never as live account content.

## 13. Security, privacy and reliability

- Enforce authenticated access and ownership checks for every endpoint and MCP tool. Test cross-account access attempts and IDOR.
- Use secure token storage, short-lived access tokens where supported, revocation, least-privilege scopes, HTTPS in production, and validated OAuth redirect URLs. Follow the current MCP authorization specification.
- Keep secrets in environment variables/secret stores. Provide `.env.example` containing variable names and nonsecret example values only. Never commit real tokens or passwords.
- Protect against XSS in rendered notes, unsafe HTML/Markdown, CSRF where cookie-based auth is used, permissive CORS, SQL injection, malicious uploads, prompt injection, and SSRF.
- Use upload type/size validation and safe parsing. Sanitize display content while preserving raw source separately only when authorized.
- Never ask users for AI website passwords or browser session cookies. Do not collect private tokens from provider pages.
- Store only necessary information. Allow users to disable transcript retention, delete notes/source data, revoke integrations and export their content. Explain what is sent to third-party AI processors before enabling processing.
- Encrypt transport and use managed encryption at rest; protect sensitive integration credentials with appropriate server-side encryption. Do not market end-to-end encryption unless it is genuinely implemented and compatible with processing.
- Rate limit public/API/MCP endpoints, set provider spending limits and input bounds, and handle quota errors without losing user work.
- Use durable jobs, idempotent processing, bounded retry/backoff, recovery for interrupted jobs and database transactions. Keep job state observable without logging raw private chats.
- Keep backups and document retention and restore processes. Define deletion behavior for backups honestly.
- Avoid content analytics or telemetry without disclosure and appropriate user control. Review third-party platform terms, privacy requirements and extension-store policies before release.

## 14. Implementation plan and acceptance criteria

### Phase 0 — repository and foundation

Inspect repository state, existing instructions (`AGENTS.md` if present), branches, dependency manifests and configured remotes. If empty, scaffold the monorepo and configure lint, type checking, tests, migrations, CI and local development instructions. Record architectural choices in documentation. Do not overwrite unrelated files or reset user work.

### Phase 1 — usable notes MVP

Implement authentication, database policies, workspaces, note editor, search, manual transcript import, source metadata and exports. Add language/general/technical template support and one real configurable AI processing provider. Include a useful manual-only workflow when AI credentials are absent.

Acceptance: two separate accounts cannot access each other's notes; a user can import a transcript, receive a structured note, refresh and find it, edit it, search it, and export it. Repeated identical ingestion does not create duplicate notes. Failures are visible and recoverable. No fake AI responses are used in production.

### Phase 2 — MCP interoperability

Implement authenticated remote MCP tools backed by the existing application service. Provide configuration instructions and an integration test client. Test tool permissions, invalid inputs, duplicate saves, limited retrieval and error handling. Verify individual provider compatibility with real clients when credentials/accounts are available; otherwise report it as unverified.

Acceptance: an authenticated MCP client can list authorized workspaces, create/save a note, check status, search and retrieve learning context. Unauthorized calls fail. Real provider support is not advertised until verified.

### Phase 3 — desktop extension

Implement a provider adapter architecture, supported permission/capture flow, preview, manual save and optional policy-compliant scoped autosave. Test against fixtures and real permitted web interfaces when available. Provide a manual fallback for unsupported providers or changed UI.

Acceptance: supported capture sends only authorized content, displays actual persistence status, deduplicates repeated saves, and stops immediately when disabled. No native mobile capture claims.

### Phase 4 — learning intelligence

Add progress tracking, vocabulary, mistake review, flashcards, quizzes, spaced repetition and bounded cross-AI context retrieval. Derive metrics from real activity, label AI-generated suggestions, and allow learner corrections.

### Phase 5 — voice and mobile

Implement first-party voice sessions after verifying provider support, costs and consent requirements. Add PWA/native app only when the web product is stable. Test transcription failures, reconnects, permission denial, and lesson finalization.

### Phase 6 — production readiness

Perform accessibility, security, performance, and reliability review; add monitoring, deployment instructions, migration/rollback procedures, privacy documentation and integration capability matrix. Do not call the application production-ready until the relevant checks pass.

## 15. Testing and quality gates

- Unit tests: schemas, note templates, deduplication, date/day grouping, source references, permissions, validation, retry logic.
- Integration tests: database migrations and policies, two-user isolation, auth, note CRUD, ingestion, worker persistence, MCP transport and tool calls.
- End-to-end tests: sign-in, create workspace, import/save lesson, note editing/search/export, disconnect, deletion, mobile layout and failure states.
- AI tests: structured-output validation, multilingual inputs, malformed output, missing information, long transcripts, injection-like content, invented corrections, provider failure. Use fixtures/mocks only in test or explicitly labeled demo mode.
- Extension tests: adapter fixtures, streaming changes, edited messages, duplication, permission denial and revoked capture.
- Run available lint, formatting, type checks, tests and builds before committing. Report exact commands, pass/fail results and any tests not run. Do not fabricate test output.

## 16. Git workflow and instructions for Codex

1. Read this file, existing repository instructions, README and project structure. Inspect `git status`, current branch and remotes before making changes.
2. The owner will create and provide the repository separately. Do not invent a remote URL, create a remote repository, or assume permission to push.
3. Start with Phase 0 and Phase 1. If an existing implementation is present, audit it and preserve working functionality instead of blindly replacing it.
4. Work in small, reviewable increments. Write meaningful commits and keep `context.md` plus architecture/setup docs in the repository unless instructed otherwise.
5. Use a feature branch and pull request by default when collaborating. If the owner explicitly authorizes direct work on `main`, follow that instruction only when permitted by branch protections. Never force-push or bypass protections.
6. Push only to the user-provided, authorized remote and requested branch. If remote access, credentials or permissions are unavailable, report the blocker and leave local work intact. Never claim a successful push or PR unless verified.
7. Keep secrets, local databases, private transcripts, generated caches and unnecessary build artifacts out of Git.
8. Maintain a README with honest implemented/planned features, architecture, prerequisites, environment variables, local run commands, migration steps, tests, integration setup, known limitations and deployment instructions.
9. At the end of each implementation milestone, report what changed, what works, what was tested, what is not implemented, configuration requirements and the commit/push status.

## 17. Definition of success

The first successful product is not defined by the number of features or the appearance of the landing page. It is defined by this verified workflow:

A student can create a private German Learning workspace, import or explicitly save an authorized AI conversation, turn it into a useful structured lesson, find that lesson later under the correct day, edit and export it, and let another compatible AI retrieve only the learning context the student has authorized. The student understands which integrations work and which do not. Their data remains private from other users.

Build that workflow first. Expand the platform only after its foundations are reliable.
