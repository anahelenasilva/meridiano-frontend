# Meridiano Frontend

A Vite + React application for viewing news briefings and articles, powered by AI summaries and insights from curated news feeds.

This project was migrated from Next.js to Vite with React Router.

## Features

- **News Briefings**: View AI-powered summaries and insights from curated news feeds
- **Articles**: Browse, search, and filter articles with advanced filtering options
- **Article Details**: View full article content with AI summaries and related articles
- **Briefing Details**: View detailed briefings with markdown rendering
- **Dark Theme**: Full dark mode support with system preference detection

## Tech Stack

- **Vite** - Build tool and dev server
- **React 19** - UI library
- **React Router** - Client-side routing
- **TypeScript** - Type safety
- **TanStack Query** - Data fetching and caching
- **fetch** - HTTP client, wrapped in `src/services/api.ts`
- **Tailwind CSS v4** - Styling
- **Lucide React** - Icons
- **date-fns** - Date formatting
- **React Markdown** - Markdown rendering

## Getting Started

### Prerequisites

- Node.js 26.12.1 (see .nvmrc)
- pnpm (or npm/yarn)

### Installation

1. Install dependencies:

```bash
pnpm install
```

2. Configure the API endpoint (optional):

`pnpm dev` calls the API at `http://localhost:3001`. To point it elsewhere, create a `.env` file:

```env
VITE_API_BASE_URL=http://localhost:3001
```

3. Run the development server:

```bash
pnpm dev
```

4. Open [http://localhost:5173](http://localhost:5173) in your browser.

## Project Structure

```
src/
  components/          # React components
    Layout.tsx        # App shell and navigation
    ui/               # UI components (shadcn/ui style)
  contexts/           # React contexts
    AuthContext.tsx   # Authentication context
    ThemeContext.tsx  # Theme context for dark mode
  hooks/              # Custom React hooks
    useApi.ts         # API fetching hooks
  pages/              # Page components
    ArticlesPage.tsx  # Articles listing page
    ArticleDetailPage.tsx # Article detail page
    BriefingsPage.tsx # Briefings listing page
    BriefingDetailPage.tsx # Briefing detail page
  services/           # API services
    api.ts            # API client and service functions
  types/              # TypeScript type definitions
    api.ts            # API response types
  utils/              # Utility functions
public/               # Static assets
```

## API Configuration

In `pnpm dev`, the app calls `VITE_API_BASE_URL`, or `http://localhost:3001` when it is unset. Outside `pnpm dev`, the app always calls the API on its own origin, and `vite preview` proxies `/api` to `http://127.0.0.1:3001` (`server.proxy` in `vite.config.ts`). Any hostname the page is opened under (localhost, a LAN IP, a Tailscale name) reaches the API without CORS. Vite still answers 403 to a name missing from `ALLOWED_HOSTS` (see `deploy/README.md`).

## Available Scripts

- `pnpm dev` - Start development server
- `pnpm build` - Build for production
- `pnpm preview` - Preview production build locally
- `pnpm serve` - Start production server (port 8080)
- `pnpm lint` - Run ESLint

## Software factory

Agents build and review issues in GitHub Actions. You start each step with a label:

| Label | On | Workflow | What happens |
| --- | --- | --- | --- |
| `agent:explore` | issues | `agent-explore.yml` | One read-only run over every labelled issue: a findings comment each, duplicates closed, easy calls handed on with `agent:implement` |
| `agent:implement` | an issue | `agent-implement.yml` | Builds the issue, opens a draft PR, labels it `agent:review` |
| `agent:review` | a PR | `agent-review.yml` | A fresh agent reviews the PR, fixes what it can, comments the rest, marks it ready |
| `agent:implement-spec` | a spec issue | `agent-implement-spec.yml` | Cuts the spec into `agent:queued` tickets, then builds them one run at a time. A ticket waits until the PRs of the tickets it depends on merge |

The workflows set these state labels themselves. Don't apply them by hand:

| Label | On | Set by | Means |
| --- | --- | --- | --- |
| `agent:exploring` | an issue | `agent-explore.yml` | An explore run has the issue. It comes off when the run moves the issue on |
| `agent:in-progress` | an issue or PR | `agent-implement.yml`, `agent-review.yml`, `agent-implement-spec.yml` | A build or review run has it. It comes off when the run ends |
| `agent:queued` | an issue | `agent-implement-spec.yml` | A ticket cut from a spec, waiting its turn |
| `agent:awaiting-merge` | an issue | `agent-implement-spec.yml` | The ticket's draft PR is open. Merging the PR closes the ticket |
| `agent:blocked` | an issue or PR | every `agent-*.yml` | A run failed here. Its comment says how to retry |
| `needs-a-human` | an issue | `agent-explore.yml` | The factory stopped here. A person decides or builds it |

Nothing merges on its own. The agent scripts and prompts live in `.sandcastle/agent-workflows/`. The jobs have no backend, so agents take their screenshots against mocked `/api` answers, per `.sandcastle/agent-workflows/shared/screenshots.md`.

## Learn More

- [Vite Documentation](https://vitejs.dev/)
- [React Router Documentation](https://reactrouter.com/)
- [TanStack Query Documentation](https://tanstack.com/query/latest)
- [Tailwind CSS Documentation](https://tailwindcss.com/docs)