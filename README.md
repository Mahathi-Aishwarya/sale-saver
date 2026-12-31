# Sale Saver

**Sales dropped? Find the broken step and what to do now.**

A small online shop depends on many outside services: ads, a store platform, payments, WhatsApp and couriers. When sales suddenly drop, the owner cannot quickly tell which one failed. Sale Saver checks them live, shows the broken step with proof, and gives a short plan.

Built for the Quackathon by Produck.

## What it does

1. **Add your services.** Keep the common ones or type any name.
2. **Live check.** The agent finds each official status page, reads it as it is now, and looks for problem reports from the last 24 hours.
3. **Broken step.** Find → Pay → Message → Deliver, with the problem in red.
4. **Plan.** Three steps, plus a customer message in English, Hindi and Telugu.
5. **Replacement.** Suggested only after a live check finds no problem with it.
6. **Replay.** A real Shopify outage from 13 March 2023, from Shopify's own public record and always marked as a replay.

## How it uses Produck

The app does not hard-code which provider to use. It asks Produck.

1. `POST /search` finds providers for two jobs: reading a page and searching the web.
2. `POST /search` with a provider lists its routes. The agent skips routes that need another sign-in or details it does not have, and shows why.
3. `GET /routes/:routeId` shows the full options, such as asking for a fresh page.
4. `POST /call` runs the chosen route.

On 31 December 2026 it chose Firecrawl to read pages, and Exa and Tavily to search. If the page reader fails or returns an old copy, Exa takes over.

**Saved check.** The agent remembers the routes and pages that worked. For the same five services, the first check made 28 Produck calls and the next made 10. Both checked 5 of 5. The time was about the same (13.1 and 12.5 seconds), because reading live pages takes most of it. This is one run of each, not a benchmark.

## Honest results

| Result | Meaning |
|---|---|
| Problem confirmed | The official status page lists a problem |
| Possible problem | An open incident may affect you, or two separate reports from the last day say so |
| No problem found | The official page shows it working |
| Could not check | No official page was found, or it could not be read |

An old copy of a page is refused, because it could hide a problem. A problem listed only for another region is shown as a note.

## Run it

You need Node.js 22 or newer and a [Produck API key](https://agentic.tryproduck.com/dashboard/api-keys). There is nothing to install.

```sh
cp .env.example .env    # then put your key in .env
npm start               # open http://localhost:4173
```

```sh
npm test                # needs no key and no internet
npm run check:produck   # shows which Produck services can be used
```

The key stays on your computer in `.env`, which Git ignores. It is never sent to the browser.

## Limits

- It cannot see your orders, so it cannot be sure why sales dropped.
- Status pages can be late, and some services have no page it can find.
- It only advises. It never changes your ads, store or accounts.
- The advice and messages are fixed text, not written by an AI model. Have a native speaker check the Hindi and Telugu before using them.
- The money meter is an estimate from the numbers you type.

## Code

| File | Job |
|---|---|
| `src/produck.mjs` | Finds and calls Produck routes |
| `src/agent.mjs` | Runs the check, switches to the backup, decides the result |
| `src/status.mjs` | Reads status pages with fixed rules |
| `src/plan.mjs` | Plans and customer messages |
| `src/services.mjs` | Steps, known services and alternatives |
| `server.mjs`, `public/` | Local server and the screen |
