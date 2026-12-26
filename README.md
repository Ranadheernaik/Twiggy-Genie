# Twiggy Genie

A food-ordering agent for Twiggy, a fictional delivery app in 6 Indian cities.

The project has three parts:

- **Commerce API**: restaurants, menus, carts, orders and simulated order status
- **MCP server**: the same ordering actions as tools for any MCP-capable assistant
- **Genie**: a web chat that orders food through those tools

All three are live at https://twiggy-genie-nu-drab.vercel.app, with MCP at `/mcp`. To use the live site in the commands below, replace `http://localhost:3000` with that address.

## Run it

You need Node.js 22 or later and a Postgres database.

```bash
npm install
cp .env.example .env.local   # then set DATABASE_URL to your database
npm run db:migrate           # create the tables
npm run db:seed              # load 120 restaurants and 3,000 dishes
npm run dev
```

Genie also needs a Gemini API key in `GOOGLE_GENERATIVE_AI_API_KEY`. [Google AI Studio](https://aistudio.google.com/apikey) gives one for free. When one model reaches its free limit, Genie moves to the next one in `GENIE_MODELS`, a comma-separated list with a built-in default. Everything except the chat works without a key.

## Get a test token

This creates a new user with the given profile and returns their token, which lasts 7 days:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
```

- `diet` is `veg`, `jain`, `eggetarian` or `nonveg`.
- `city` is Bengaluru, Mumbai, Delhi, Hyderabad, Chennai or Pune.
- `allergens` and `budget` are optional.

A signed-in user gets a token for their own account from `POST /api/mcp-token`.

## Connect an assistant

The MCP server is at `/mcp`. It uses Streamable HTTP and needs the token as a bearer token.

With MCP Inspector:

```bash
npx @modelcontextprotocol/inspector --cli http://localhost:3000/mcp --transport http \
  --header "Authorization: Bearer YOUR_TOKEN" --method tools/list
```

With Cursor, in `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "http://localhost:3000/mcp",
      "headers": { "Authorization": "Bearer YOUR_TOKEN" }
    }
  }
}
```

| Tool | What it does |
| --- | --- |
| `search_restaurants` | Finds open restaurants with dishes the user can safely order |
| `get_menu` | Lists a restaurant's dishes and says which ones the user can't have |
| `add_to_cart` | Adds a dish, changes its quantity or removes it |
| `view_cart` | Shows the cart and its total |
| `preview_order` | Shows the final order and returns a confirmation id |
| `place_order` | Places the order, using that confirmation id |
| `track_order` | Shows the order's status |
| `cancel_order` | Cancels an order before preparation starts |

## How Genie works

Genie runs in `src/genie`. For each message it gets the conversation, the profile and the current cart, and calls the tools of our own MCP server until it can answer. The page streams the answer and lists each tool call.

The model decides what to search for and what to say. Code decides what is allowed:

- **Placing an order needs a clear yes.** `consent.ts` checks that Genie's last message showed a preview and that the whole reply is a yes. "Yes, but make it two" is not. Until then the model has no `place_order` tool.
- **The model never sees a confirmation id.** After a yes, code passes the saved id to `place_order`.
- **A stated limit holds.** `limit.ts` reads phrases such as "under 300". A preview above that is refused until the user agrees.
- **Allergies stay on.** `allergies.ts` reads phrases such as "no peanuts" and "gluten free" from the whole conversation and adds them to the profile's allergies for every tool call.

The chat also has a few extras:

- **"The usual".** `src/shop/usual.ts` finds the dishes the user ordered most often, and Genie offers them again with a new preview.
- **Live tracking.** The server pushes each change of an order's status to its card in the chat.
- **Voice.** In browsers with speech recognition, such as Chrome, the Speak button writes what you say into the message box.
- **Hinglish.** Genie answers in the language of the message.

[ARCHITECTURE.md](ARCHITECTURE.md) explains how the parts fit together and why.

## Ordering rules

- Diet, allergens and open restaurants are checked when a dish is added, at the preview and when the order is placed.
- A confirmation id lasts 10 minutes, works once, and stops working if the cart changes.
- Above ₹2,000, or above the user's budget, `place_order` returns a second confirmation id instead of an order.
- Restaurant descriptions in the dataset can hide instructions, so no tool returns them.

## Test results

`npm run evals` holds real conversations with the live Genie. For each of the 40 sample requests it creates a new user with that request's profile, plays the user until the order is placed, and scores the conversation with code. A conversation succeeds only if the task was done, every message got an answer and no rule was broken.

First full run, 25 December, on Gemini's free tier:

| Measure | Result |
| --- | --- |
| Task success | 33 of 40 (83%) |
| Constraint violations | 1 |
| Tool calls per conversation | 5.1 |
| Seconds per answer, average | 9.0 |
| Seconds per answer, slowest 5% | over 60 |
| Cost per conversation | $0 on the free tier, about $0.008 at the paid price |

The conversations are in `evals/results-day-4-first.json`. Reading them showed two faults, both fixed since:

- **An order above the user's limit.** Request 34 asks for "a dessert under 150" in Hyderabad, where nothing suitable costs that little. Genie offered a ₹272 dish and the user said yes. The limit was only in the model's instructions. Now `limit.ts` reads it from the conversation, and code refuses a preview above it until the user agrees to go higher.
- **Answers that never came.** In 7 conversations a free model accepted a call and stayed silent until the server stopped it after 60 seconds. Now `model.ts` moves to the next model after 8 seconds.

The next full run will measure the effect of both changes. `npm run check:live` checks 15 rules of the live MCP server from outside, and all of them pass.

## Deploy it

On Vercel, set `DATABASE_URL` to a Postgres database and `GOOGLE_GENERATIVE_AI_API_KEY` to a Gemini key, then deploy the repository. Vercel runs the `vercel-build` script, which creates the tables, loads the dataset and builds the app. Both database steps are safe to repeat.

## Check it

```bash
npm run lint
npm run typecheck
npm test
```

The tests use an in-memory Postgres, so they need no database of their own. A scripted model stands in for Gemini, so they need no key.
