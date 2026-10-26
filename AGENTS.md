# Karakeep Project Overview

This document provides context about the Karakeep project for the different agents.

## mykeep mobile build policy (user instruction, 2026-10-25)

- Accumulate mobile improvements and run appropriate source-level tests, type checks, and lint checks between builds.
- Build APKs only when the user explicitly instructs a build or release. This includes production candidates and QA-only APKs; do not automatically rebuild after each change.
- Do not sign, package, publish, or promote new app binaries before that instruction. The user decides when enough improvements have accumulated.
- When verification needs a newly built binary, record it as pending for the next requested build. Do not repeatedly ask for build permission during ordinary improvement work.

## Legacy local server retirement (user instruction, 2026-10-26)

- The current phone-first Android app stores data, fetches article text, and optionally syncs with Drive directly. It does not require the legacy Karakeep web, workers, or Meilisearch services.
- The user requested stopping the notebook server. Its local-service explicit-stop marker is set; the workspace-owned `Karakeep-Local-d9cba28e337d` and `Karakeep-Backup-d9cba28e337d` scheduled tasks are disabled. Do not restart the server or reinstall/enable these tasks for mobile development, APK builds, or phone use unless the user explicitly requests restoring the server.
- Preserve legacy data, backups, configuration, signing keys, and release files. The previous server-hosted APK download URL is retired; do not silently start the server to distribute an APK.
- Google authentication/Drive and the selected translation provider remain separate online connections. Do not stop or modify the custom Qwen inference server, Tailscale, or network settings as part of this retirement.
- Before/after host state and the original scheduled-task definitions are saved locally under `.local/backups/server-retirement-2026-10-26/`; these runtime files must remain untracked.

## Project Overview

Karakeep is a monorepo project managed with Turborepo. It is a "read-it-later" bookmarking application with a focus on collecting and organizing information. The project is built with a modern tech stack, including:

- **Frontend:** Next.js, React, TypeScript, Tailwind CSS
- **Backend:** Hono (a lightweight web framework), tRPC
- **Database:** Drizzle ORM (likely with a relational database like PostgreSQL or SQLite)
- **Tooling:** Oxfmt, oxlint, Vitest, pnpm

## Project Structure

The project is organized into `apps` and `packages`:

### Applications (`apps/`)

- **`web`:** The main web application, built with Next.js.
- **`browser-extension`:** A browser extension, likely for saving content to karakeep.
- **`cli`:** A command-line interface for interacting with the service.
- **`landing`:** A landing page for the project.
- **`mobile`:** A mobile application (details unknown).
- **`mcp`:** The Model Context Protocol (MCP) server to communicate with Karakeep.
- **`workers`:** Background workers for processing tasks.

### Packages (`packages/`)

- **`api`:** The main API, built with Hono and tRPC.
- **`db`:** Database schema and migrations, using Drizzle ORM.
- **`e2e_tests`:** End-to-end tests for the project.
- **`open-api`:** OpenAPI specifications for the API.
- **`sdk`:** A software development kit for interacting with the API.
- **`shared`:** Shared code and types between packages.
- **`shared-react`:** Shared React components and hooks.
- **`shared-server`:** Shared logic that's meant to be used on the server-side.
- **`trpc`:** tRPC router and procedures. Most of the business logic is here.

### Docs

- **docs/docs/03-configuration.md**: Explains configuration options for the project.

## Development Workflow

- **Package Manager:** pnpm
- **Build System:** Turborepo
- **Code Formatting:** Oxfmt
- **Linting:** oxlint
- **Testing:** Vitest

## Other info

- This project uses shadcn/ui. The shadcn components in the web app are in `packages/web/components/ui`.
- This project uses Tailwind CSS.
- For the mobile app, we use [expo](https://expo.dev/).

### Common Commands

- `pnpm typecheck`: Typecheck the codebase.
- `pnpm lint`: Lint the codebase.
- `pnpm lint:fix`: Fix linting issues.
- `pnpm format`: Format the codebase.
- `pnpm format:fix`: Fix formatting issues.
- `pnpm test`: Run tests.
- To scope any of the above to one package, pass a turbo filter: `pnpm typecheck --filter=@karakeep/web` (prefer this over `pnpm --filter`).
- `pnpm db:generate --name description_of_schema_change`: db migration after making schema changes

Starting services:
- `pnpm web`: Start the web application (this doesn't return, unless you kill it).
- `pnpm workers`: Starts the background workers (this doesn't return, unless you kill it).
