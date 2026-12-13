# OkamiHub

OkamiHub shows how a brand appears in AI-generated search answers (ChatGPT, Perplexity and similar) and helps fix it: AI visibility, competitor comparisons and prioritized recommendations in one dashboard, plus a studio that writes page-level changes and pushes them to the customer's site.

**Status:** pre-launch. A few people have signed up and tried it; nobody has paid yet.

**Built by one person with coding agents.** About 1,400 commits, almost all co-authored by Claude Code. The rest of this README covers what the system does and how it was built.

> Docs, code comments and commit messages are mostly in Turkish. This README is the English entry point.

---

## What's in the repo

| Part | What it does | Where |
|---|---|---|
| API and panel | Node.js / Express app, tenant and site management, approval flow, reporting | `server.js`, `routes/`, `controllers/`, `panel/`, `landing/` |
| Data | PostgreSQL through Prisma, versioned migrations | `prisma/`, `docs/MIGRATIONS.md` |
| Jobs | BullMQ queues on Redis for crawls, LLM calls and deployments | `services/queue/`, `services/scheduler/` |
| Intelligence | AI Writer, brand profile, recommendations, visibility measurement | `services/studio/`, `services/brand/`, `services/llm/` |
| Site graph core | C++20 CLI: PageRank, click depth, orphan and dead-end pages, SimHash/MinHash duplicate clusters, cannibalization, internal-link opportunities, snapshot diff. JSON in, JSON out; it never touches the network or the filesystem | `site-graph-core/` |
| Render service | Fetches and renders customer pages behind an SSRF guard and size limits | `geo-render-service/` |
| Semantic service | Python NLP service | `geo-semantic-service/` |
| Connectors | WordPress plugin, Cloudflare Worker for edge injection | `wp-plugin/`, `workers/` |
| MCP server | Exposes tenant tools to MCP clients | `services/mcp/` |
| Tests | About 480 test files (Node test runner), plus C++ unit and golden tests | `test/`, `site-graph-core/tests/` |

## Okami Studio: the part I'd show first

Studio is the content layer: it prepares page-level changes and deploys them to a customer's site. Full design notes: `docs/OKAMI-STUDIO-MIMARI.md` (Turkish).

- **Four layers, one direction.** Control plane → intelligence → site graph core → connectors and execution. Upper layers call lower ones, never the reverse.
- **WordPress is just one connector** behind a 7-verb interface, so another CMS is a new connector, not a rewrite.
- **The system never trusts its own report.** Revision, validation and deployment are three separate state machines, and every transition needs its own evidence:
  - a delivery receipt only gets a change to `DELIVERED`;
  - `LIVE` needs an independent fetch of the live page;
  - `VERIFIED` needs a baseline plus a follow-up measurement.
- **Brand facts are checked deterministically**, not by asking the LLM whether it got them right.

## How it was built

I build by directing coding agents and reviewing what they write. Claude Code is the main tool; Codex and Gemini CLI joined later under one shared rulebook.

- **Own subagents** (`.claude/agents/`): `okami-backend` and `okami-frontend` write code, `okami-denetci` reviews, and `okami-ops` ships: commit, push, CI, then a check that the change is really live.
- **The reviewer can't edit.** `okami-denetci` has only read and shell tools. Its job is to prove a change wrong, starting from a list of bug classes that really happened in this repo. Every round it runs `node --check`, the full test suite, reads the whole diff and checks `git status`, because other agents may be working in the same checkout.
- **Parallel work in git worktrees.** Independent features (payments, CSP, the prompt backbone, the test suite and more) were built in separate worktrees and merged back as PRs.
- **Proof, not trust.** Each fix is its own commit with a sentinel test that I confirmed by breaking the code on purpose. After the first Studio slice, two review rounds with five reviewers each led to about 85 fixes. The C++ core's tests run under ASan and UBSan.
- **Using it myself found what tests didn't.** The first real use found four bugs that had passed tests and lint. One was a request body serialized twice, which silently broke all 12 write calls. Since then a feature isn't done until I've used it.

## Not verified yet

At the Studio release, the WordPress path had not been run against a real WordPress install. The changelog says so, and this README won't pretend otherwise.

## Running it

Requires Node.js, PostgreSQL and Redis. Copy `.env.example` to `.env` and fill in your own values, then:

```bash
npm install
npm run prisma:generate
npm run migrate:deploy
npm start
```

Tests: `npm test`. Site graph core: `npm run sitegraph:configure && npm run sitegraph:build && npm run sitegraph:test` (needs CMake and a C++20 compiler).

## Contact

Kadirhan Aydın: [LinkedIn](https://www.linkedin.com/in/kadirhan-aydin)
