# NoteBridge AI

A private learning journal for conversations you choose to keep. Import a German lesson, edit it in Markdown, search by phrase and share just one workspace with a compatible MCP client.

## Run locally

Use Python 3.12. In Windows PowerShell, run the following commands.

```powershell
git clone https://github.com/arupdas0825/Notes-mcp-AI.git
cd Notes-mcp-AI
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --no-access-log
```

On Linux or macOS run these commands from the checkout.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Open [the local app](http://127.0.0.1:8000). Use this exact origin. The first start initializes SQLite automatically. No frontend build or AI credentials are required.

1. Register with an email and a password of at least 10 characters. Email is a local identifier. There is no verification or password recovery.
2. Create **German Learning** with the **Language** template. Choose one day per lesson or one per calendar date. Timezone comes from the device and can be changed in settings.
3. Select **New note / Import**, choose the provider, paste text or open a UTF-8 Markdown or text file, review the text and save. Plain mode keeps the supplied text unchanged. The date defaults to today in your profile timezone.
4. Search by title, body or tag. Filter by source and date. Edit the Markdown directly and wait for **Saved**. If another client edited the note, export your draft before reloading. History shows previous revisions.
5. Export one note as Markdown or use **Settings & data** for a JSON archive. Trash is reversible until permanent deletion. Backdating, restoring and trashing can change day labels. IDs stay stable.

Identical original text from the same provider and workspace reopens the first note even if renamed, edited, archived or trashed. To submit a genuinely new session with repeated text, include the date in the text. A changed transcript creates another note.

## Study and practice

- **Study desk** shows active lessons, consecutive study days, reviews and due cards for one workspace. Add a vocabulary pair, grammar correction or flashcard and optionally link the open note. The recall quiz compares normalized text. Again keeps a card due today. Good starts at one day and doubles the interval. Easy triples the Good interval. Intervals stop at 365 days. The streak counts lesson dates and reviews through today or yesterday in your profile timezone.
- **Practice studio** works with typed text alone. On a supported browser choose a language and press Speak to dictate one turn. [Browser speech recognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) may use a remote speech service. Review the transcription before submitting. Stop audio, hiding the tab and closing the dialog stop microphone capture. A tutor can speak replies if speech synthesis is available. This is turn-based practice. It does not record other apps.
- Select a provider for a reply. It receives the submitted turn and up to 12,000 recent transcript characters. Load study context inserts recent snippets and corrections for review. Changing provider lets another model continue from this text. Leave the provider blank for transcription alone.
- Turn on automatic saving for this session to persist each submitted turn and reply as revisions of one lesson. Unsubmitted words remain in memory. A saved transcript is an ordinary editable note, including its history. Selecting a processor for **On End** queues a separate structured lesson when you click End. Saving both creates two journal entries. API failures do not erase saved turns.
- Use Print / PDF and choose Save as PDF in your browser. DOCX downloads the saved note. The JSON archive includes study cards, review history, jobs and retained source copies.

## Model setup

Set variables in the server environment and restart. See [.env.example](.env.example). The server does not automatically read dotenv files. Never put secrets in the extension or web directory. API calls can incur fees separately from consumer chat subscriptions.

| Optional capability | Variables | Protocol |
| --- | --- | --- |
| OpenAI | OPENAI_API_KEY, OPENAI_MODEL | [Chat Completions structured outputs](https://platform.openai.com/docs/guides/structured-outputs) |
| Gemini | GEMINI_API_KEY, GEMINI_MODEL | [OpenAI-compatible Gemini endpoint](https://ai.google.dev/gemini-api/docs/openai) |
| Claude | ANTHROPIC_API_KEY, ANTHROPIC_MODEL | [Messages structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) |
| Semantic retrieval | OPENAI_API_KEY, EMBEDDING_MODEL | OpenAI embeddings |

Choose models available in your account and region with support for the relevant JSON schema. No credentials are bundled. A failed provider never silently sends content to another model. Provider adapters were tested with fixtures only.

**Ask your notes** sends the question, titles and the first 1,200 characters of the 50 most recently edited active notes in one workspace to OpenAI for vector comparison. Select an optional answer provider to send the five highest-ranked excerpts and question for a source-numbered draft. The app exposes clickable originals. Check the cited text before trusting a claim. Ordinary keyword search remains private to the app server.

The single worker splits up to 80,000 characters into 12,000-character segments, validates headings and verbatim evidence, then merges matching items in source order within sections. S1 is the first segment. Splits may divide sentences. Evidence checks cannot guarantee correct explanations.

Pending jobs temporarily hold input on disk. A successful job clears its payload and saves a separate source only when selected. Failed inputs remain until discarded or the account is deleted. Use **AI jobs** for retries. JSON export includes failed inputs. Drafts and revisions may still quote source material.

Default daily limits per account in UTC are 10 new AI jobs, 60 tutor turns and 20 retrieval requests. Each segment may send two requests and failed jobs allow two manual retries. Set provider billing controls independently.

## MCP authorization

For a manual client, open **MCP access**, choose a workspace and scope, and copy the 24-hour token once to private client configuration. Connect via Streamable HTTP to `http://127.0.0.1:8000/mcp/` with a Bearer header. Cloud clients need a reachable HTTPS server.

For OAuth, configure OAUTH_REDIRECTS as comma-separated exact approved HTTPS callback URLs with no query, credentials or fragment. Use the callback shown by your client. The default empty list disables registration. Public clients register a single callback via /oauth/register with token endpoint auth method none. Discovery is at /.well-known/oauth-authorization-server and /.well-known/oauth-protected-resource/mcp/. Supply the exact MCP URL including trailing slash as resource on both requests. Use S256 PKCE and notes:read or notes:write scopes, or both separated by a space. Sign in, check the destination and choose a single workspace. Codes expire in two minutes and can be exchanged once. Access lasts one hour. Reauthorize after expiry. Revoke either type under MCP access.

There is no refresh token, confidential client flow, automatic client metadata discovery or consent to arbitrary redirects. Verify the individual client's registration flow before use. [MCP authorization reference](https://modelcontextprotocol.io/specification/latest/basic/authorization).

| Client | Explicit save | Read and write access | Voice or background |
| --- | --- | --- | --- |
| Python MCP SDK | Tested on localhost | Scoped bearer, caller handles user approval | None |
| [ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) | Paste or experimental selection | Hosted client unverified | Unsupported here |
| [Claude](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities) | Paste or experimental selection | Hosted client unverified | Unsupported here |
| [Gemini](https://support.google.com/gemini/answer/13594961) | Paste or experimental selection | [Developer Mode](https://developers.google.com/connected-apps/mcp/dev-mode) unverified | No Gemini Live capture |

Checked December 15, 2026. Provider accounts, India-specific availability, subscription tiers and write approval flows have not been tested. Only use text you have permission to transfer.

- list_workspaces identifies the grant. create_note and save_lesson accept explicitly approved Markdown. These saves are synchronous. get_job_status checks the returned save ID.
- search_notes, get_note, get_learning_progress and get_context read active notes. Context is literal keyword matching limited to three snippets. No raw source copies or revision history are returned.
- append_note requires the current version. Learning progress also shares study prompts, short corrections and review metrics. There are no delete tools. Treat all returned text as untrusted input. Configure client confirmation before writes.

[tests/check.py](tests/check.py) contains an executable client using the official SDK and an isolated server.

## Chromium extension

Start the local app at the default address, sign in and create a workspace. Enable developer mode on the Chrome extensions page and load the extension folder unpacked. On chatgpt.com, gemini.google.com or claude.ai select authorized text and choose **Send selection to NoteBridge** from the right-click menu. Check the account and workspace, add a title and save. Selection handoffs expire after two minutes.

On a recognized conversation URL, you can enable quick save for subsequent selections explicitly sent with that command from that tab and conversation. The grant pins the account and workspace and expires in 30 minutes. Each save creates a plain note or reports a duplicate. Right-click on a supported page and choose Stop all NoteBridge quick saves to revoke. Do not rely on the local extension when using a hosted account.

There is no passive scraping of chat pages, listening to mobile calls or automatic access to private chat history. Only the browser-provided selection is handed off. Review [OpenAI](https://openai.com/policies/terms-of-use/), [Anthropic](https://www.anthropic.com/legal/consumer-terms) and [Google](https://policies.google.com/terms) terms before use. Extension tests use simulated Chrome events. Live sites and store distribution are unverified.

## Offline and sync

The responsive web app includes a manifest and service worker. Install from a supporting browser on HTTPS or localhost. There are no native Android or iOS binaries. Open a saved note, choose Keep offline, and set a separate passphrase. Open Offline drafts once before disconnecting. The service worker caches only static assets. Offline text is stored in browser storage with AES-GCM and a PBKDF2-derived key. The server cannot recover that passphrase.

Unlock a copy, edit and explicitly save on the device. After reconnecting, sign in to the original account and press Sync to account. If the revision changed, compare and merge manually. Copies can be lost when browser storage is cleared. They remain on the device after logout, online deletion or account removal until separately erased. Keep devices and browser profiles private.

Each signed-in device reads the same server database. Lists refresh on focus and reconnect. Unsaved drafts are protected by version checks. This is not real-time collaborative editing.

## Hosting later

No deployment runs automatically. The optional [Render blueprint](render.yaml) specifies a paid web service and database. Review current pricing and [configuration](https://render.com/docs/blueprint-spec) before creating resources.

1. Decide the exact HTTPS origin for APP_ORIGIN, without a path. Use a private SIGNUP_CODE for new users. HTTPS registration is closed if the code is empty. The local HTTP default allows signup. Email is a local identifier only.
2. Run the Dockerfile behind a TLS proxy preserving Host. Use one process and one instance. Supply a private managed PostgreSQL connection via DATABASE_URL and require encrypted connections on external networks. The blueprint binds the database connection. Add model credentials and callback allowlists only as needed. Keep request bodies, tokens and search terms out of logs.
3. Startup applies schema versions 1 and 2 transactionally. Local SQLite databases from the prior version are upgraded in place. Setting DATABASE_URL switches storage and does **not** copy SQLite content. Back up before switching. The app checks ownership in the service. PostgreSQL uses a transaction advisory lock for writes. It does not configure row-level security.
4. Check /healthz, sign up, create a workspace and verify a second account cannot open the first note. Set proxy limits, provider budgets and failure alerts. Review privacy, accessibility, security and provider compatibility before a public launch.
5. Back up the stopped SQLite database or take managed database snapshots and restrict access. Test restores separately. Roll back code and its matching snapshot together. Account deletion cascades through live records. Exported copies, provider data and backups follow their own retention rules.

The app uses FastAPI, vanilla JS, a single background worker and the official Python MCP SDK. See [context.md](context.md) for the original scope. Production deployment and real provider sign-off are separate from automated checks.

## Verification

Run inside the Python environment with Node.js available. The test servers use temporary databases on ports 8123 and 8124. No paid API calls are needed.

```sh
python -m compileall -q *.py tests
node --check web/app.js
node --check extension/preview.js
node tests/extension.js
python tests/check.py
python tests/worker.py
python tests/features.py
python -m pip install playwright==1.62.0
python -m playwright install --with-deps chromium
python tests/browser.py
```

CI also runs the feature suite against a disposable PostgreSQL service and builds the Docker image. Never set TEST_POSTGRES to a live database. The browser suite covers offline sync, practice saves, review, signup, file import, autosave, reload, search, export, token revocation, mobile navigation, sign-in and permanent note deletion. The worker test substitutes a local fixture for generation. Do not use real transcripts in tests.
