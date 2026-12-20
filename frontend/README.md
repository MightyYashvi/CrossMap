# Website (CS 3)

Next.js (App Router) + Tailwind + shadcn/ui. Every page reads the CrossMap API (`backend/`), so there is no data in here.

## Run it

```bash
cd frontend
npm install
cp .env.example .env.local      # then set NEXT_PUBLIC_API_URL
npm run dev                     # http://localhost:3000
```

**The API URL lives in one place:** `NEXT_PUBLIC_API_URL` (read in `src/lib/config.ts`).
- Deployed backend: `https://crossmap-api.onrender.com` (Render free plan: it sleeps after ~15 idle minutes and takes up to a minute to wake; the site waits and says so).
- Local backend: from the repo root, `uvicorn backend.app:app --reload`, then use `http://127.0.0.1:8000`.

If the API can't be reached, a red bar under the nav says so on every page.

## Pages

| Path | What it shows | API |
|---|---|---|
| `/` | Pick 2 to 5 rulebooks (GECA or privacy example), how labels work, headline numbers | `/documents`, `/stats` |
| `/rules` | Rules table with the column picker (base columns + extra columns), filters, original text, CSV/Excel export | `/rules`, `/columns`, `/export` |
| `/matches` | Every match: label, reason, confidence, review status. Filter by document pair, label, needs-a-human | `/matches` |
| `/matches/[id]` | Side-by-side original text, the reason, accept / reject / correct the label | `/matches/{id}`, `POST /matches/{id}/review` |
| `/review` | The "needs a human" queue, least confident first, with accept/reject inline | `/review-queue` |
| `/ladder` | GECA strictness ladder: the same criterion across FFFM-A, FF-B and IM, strictest first, by topic | `/ladder` |
| `/expansion` | "I'm expanding, what's new for me?" PDPA → DPDP, or FF-B → FFFM-A (move up to Level A) | `/expansion` |
| `/greennest` | GreenNest demo: one checklist across privacy + ecolabel, proof to prepare, tick items off | `/checklist` |
| `/self-check` | PDPA yes/no self-check → gap list with action, proof and priority, linked to the PDPA text; optional India overlap | `/rules`, `/matches` |

The rulebook choice on `/` and ticked checklist items are saved in the browser (no logins).

## Content other people edit

- `src/content/self-check.ts`: self-check questions, gaps, suggested actions, proof, priority, disclaimer (Business).
- `src/content/greennest.ts`: GreenNest story text and which moves the checklist uses (Business).

## Notes

- Labels: Equivalent / Stricter / Conflicting / Not covered. On GECA documents GECA's words are shown next to them
  (Shared / Tiered / Inconsistent / Unique). A person's correction beats the AI's label; a rejected match counts as no match.
- The column picker shows the AI-suggested columns from `/columns` when the pipeline has saved some
  (`data/output/suggested_columns_*.json`). Until then it offers fields the pipeline already extracts (limit, unit,
  applies to, banned items, page).
- The expansion view and the GreenNest checklist hide law sections about definitions and penalties by default
  (there's a link to show them), because they aren't things a company has to do.
- Uploading your own PDFs isn't wired up: the API has no upload endpoint yet, so the first screen picks from the five
  preloaded rulebooks.
- The home page previews and numbers use a snapshot of real data (`src/content/home-snapshot.ts`) until the live API
  answers, so they never sit empty. Refresh it with `npm run snapshot` while the backend runs.

## Colours and themes

All colours live in [`src/styles/themes.css`](src/styles/themes.css) (default theme, "midnight": near-black with a
soft violet accent) and [`src/styles/theme-paper.css`](src/styles/theme-paper.css) (the earlier paper-and-ink look,
opt in with `class="theme-paper"` on `<html>`). Components use semantic names only
(`bg-canvas`, `bg-surface`, `text-fg-muted`, `border-line`, `bg-caution-soft text-caution-fg`, `bg-doc-1`…), never hex
values or Tailwind's palette (`amber-500`).

- **Light / dark** needs no JavaScript: each token is `light-dark(<light>, <dark>)` and CSS `color-scheme` picks one.
  The site is dark by default; `class="mode-light"` on `<html>` makes it light and `class="mode-system"` follows the
  device. The toggle in the sidebar sets that class and remembers it.
- **Adding a theme:** copy a theme block (e.g. `theme-paper.css`) into `src/styles/theme-<name>.css`, change the values, import it in
  `globals.css`, and put `class="theme-<name>"` on `<html>`. No component changes.
- **Contrast:** `npm run check:contrast` checks every text/background pair (4.5:1) and every control border and focus
  ring (3:1) in every theme and mode. Run it after changing a colour.

## Deploy (Vercel)

New Project → import the repo → **Root Directory: `frontend`** → add the environment variable
`NEXT_PUBLIC_API_URL` → Deploy. `NEXT_PUBLIC_` variables are baked in at build time, so **redeploy after changing it**.
The backend must allow the Vercel domain in `CORS_ORIGINS` (it allows `*` by default).
