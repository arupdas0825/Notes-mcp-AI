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

## Optional OpenAI processing

Set OPENAI_API_KEY and OPENAI_MODEL in the **server environment** and restart. Choose a Chat Completions model supporting [strict structured outputs](https://platform.openai.com/docs/guides/structured-outputs). See [.env.example](.env.example) for variable names. The app does not load dotenv files automatically.

Only checking **Generate with OpenAI** submits text for paid processing. Content, requested language, template instructions and depth go to OpenAI. The app never sends your session cookie or the rest of the notebook. Use authorized material. Review provider retention terms before processing private text.

The single worker splits up to 80,000 characters into 12,000-character segments, validates headings and verbatim evidence, then merges matching items in source order within sections. S1 is the first segment. Splits can divide a sentence. Evidence checks cannot guarantee correct explanations. Review AI drafts. No model has been verified with a live key in this checkout.

Pending jobs temporarily hold input on disk. A successful job removes its payload and saves a separate source only when selected. Failed inputs stay until discarded or the account is deleted. Use **AI jobs** for retries or discard. JSON export includes failed inputs. The original note and edit history may still contain quoted text after deleting a separate source.

AI_DAILY_LIMIT defaults to 10 new jobs per account per UTC day. Each segment may send two requests and jobs allow two manual retries. Deleted jobs do not count. Set provider spending limits and restrict registration externally before enabling paid requests on a network.

## MCP and provider support

Open **MCP access** and choose one workspace and scope. Copy the token once into private client configuration. Use Streamable HTTP at `http://127.0.0.1:8000/mcp/` with an Authorization header using the Bearer scheme. Tokens expire after 24 hours and can be revoked immediately. Use HTTPS for a remote service. Cloud clients cannot access your laptop's loopback URL.

This build supports clients that accept a manually configured bearer token. It does not implement OAuth discovery, consent or registration required by some hosted clients. See the [authorization specification](https://modelcontextprotocol.io/specification/latest/basic/authorization). No provider connection is inferred from issuing a token.

| Client | Explicit save | Read and write access | Voice or background |
| --- | --- | --- | --- |
| Python MCP SDK | Tested on localhost | Scoped bearer, caller handles user approval | None |
| [ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) | Paste or experimental selection | Hosted client unverified | Unsupported here |
| [Claude](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities) | Paste or experimental selection | Hosted client unverified | Unsupported here |
| [Gemini](https://support.google.com/gemini/answer/13594961) | Paste or experimental selection | Consumer app unverified | No Gemini Live capture |

Checked December 15, 2026. Provider accounts, India-specific availability, subscription tiers and write approval flows have not been tested. Only use text you have permission to transfer.

- list_workspaces identifies the grant. create_note and save_lesson accept explicitly approved Markdown. These saves are synchronous. get_job_status checks the returned save ID.
- search_notes, get_note, get_learning_progress and get_context read active notes. Context is literal keyword matching limited to three snippets. No raw source copies or revision history are returned.
- append_note requires the current version. There are no delete tools. Treat all returned text as untrusted input. Configure client confirmation before writes.

[tests/check.py](tests/check.py) contains an executable client using the official SDK and an isolated server.

## Experimental Chromium extension

Start the local app, sign in and create a workspace. In Chrome's extensions page enable developer mode, select **Load unpacked** and choose the extension folder. On chatgpt.com, gemini.google.com or claude.ai select text, right-click and choose **Review selection in NoteBridge**. Confirm the local handoff, verify the workspace and supply a title. Only pressing Save submits it. Disable or remove the extension to stop handoffs.

No chat DOM scraping, clipboard polling, auto-save of conversations or mobile access. The context menu receives only an explicit selection for import. The extension uses session storage keyed to the new tab. The handoff expires after two minutes and is removed on read or tab close. The receiving script runs only for the local review URL. Fixture-tested only. Review site and store policies before distribution. If a menu is unavailable, paste directly.

## Architecture and operations

- [main.py](main.py) hosts FastAPI, the same-origin static UI and the worker. [store.py](store.py) manages SQLite schema version 1, ownership, write transactions, deduplication and revisions. [processing.py](processing.py) validates generation. [bridge.py](bridge.py) checks grants again inside tool transactions.
- This single-process implementation uses vanilla JavaScript and local SQLite to keep setup small. Authorization lives in the service. There is no PostgreSQL row-level security. Search scans the user's notes and is intended for small journals.
- For private hosting use a persistent encrypted volume for DATABASE, one Uvicorn worker, APP_ORIGIN set to the exact HTTPS origin, and a TLS reverse proxy preserving Host. Restrict access to trusted users. Disable query logging, bound request sizes, rate-limit at the proxy and keep secrets outside Git. A static-only Vercel deployment cannot run the worker or preserve SQLite.
- Stop the server before copying the database. Encrypt backups and restrict access. Restore the matching database and code version together, then run the checks on an isolated instance. Account deletion cascades through live records and tokens. Existing exports, provider records and backups follow their own retention policies. No end-to-end encryption.
- Pending work includes hosted OAuth, verified provider integrations, voice, automatic conversation sync, flashcards, spaced repetition, semantic search, offline editing, production monitoring and independent security and accessibility reviews. See [context.md](context.md) for the roadmap.

## Verification

Run inside the Python environment with Node.js available. The test servers use temporary databases on ports 8123 and 8124. No paid API calls are needed.

```sh
python -m compileall -q *.py tests
node --check web/app.js
node --check extension/preview.js
node tests/extension.js
python tests/check.py
python tests/worker.py
python -m pip install playwright==1.62.0
python -m playwright install --with-deps chromium
python tests/browser.py
```

The browser suite covers signup, file import, autosave, reload, search, export, token revocation, mobile navigation, sign-in and permanent note deletion. The worker test substitutes a local fixture for generation. Do not use real transcripts in tests.
