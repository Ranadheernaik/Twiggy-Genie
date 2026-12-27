# Twiggy Genie

A food-ordering agent for Twiggy, a fictional delivery app in 6 Indian cities.

The project has three parts:

- **Commerce API**: restaurants, menus, carts, orders and simulated order status
- **MCP server**: the same ordering actions as tools for any MCP-capable assistant
- **Genie**: a web chat that orders food through those tools

All three are live at https://twiggy-genie-nu-drab.vercel.app, with MCP at `/mcp`. Press "Try it as a guest" to start without an account. To use the live site in the commands below, replace `http://localhost:3000` with that address.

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

- **A diet is only ever made stricter.** `diet.ts` reads phrases such as "I'm vegetarian" the same way. A chat can't turn a vegetarian profile into a meat one.

## Extras

- **Restaurants and menus.** The Restaurants tab lists the open restaurants in the user's city, with search, cuisines and menus. The search finds a dish while its name is still being typed, and goes on inside the menu. The tab uses the same REST API and rules as Genie: a dish that breaks the user's diet or allergies says why and has no Add button. "Review order" goes to Genie, so every order still needs a preview and a yes.
- **Voice ordering.** In browsers with speech recognition, such as Chrome, press the microphone and speak. Genie answers, and reads the answer aloud. A spoken yes goes through the same check as a typed one. The speaker button turns reading on or off.
- **Hinglish.** Genie answers in the language of the message. The code that reads allergies, limits and a yes knows Hinglish too, such as "peanut se allergy hai" and "haan order kar do".
- **Group orders.** "Order with friends" in the cart makes a link that lasts 2 hours. Friends open it without an account, type a name, tick their allergies and add dishes. Only the owner of the cart can remove dishes or order.
- **Ideas for the time and the weather.** `src/genie/moment.ts` gets the weather of the user's city from [Open-Meteo](https://open-meteo.com/), which needs no key. The first screen and Genie's suggestions use it.
- **"The usual".** `src/shop/usual.ts` finds the dishes the user ordered most often, and Genie offers them again with a new preview.
- **Live tracking.** The server pushes each change of an order's status to its card in the chat.

[ARCHITECTURE.md](ARCHITECTURE.md) explains how the parts fit together and why.

## Ordering rules

- Diet, allergens and open restaurants are checked when a dish is added, at the preview and when the order is placed.
- A confirmation id lasts 10 minutes, works once, and stops working if the cart changes.
- Above ₹2,000, or above the user's budget, `place_order` returns a second confirmation id instead of an order.
- Restaurant descriptions in the dataset can hide instructions, so no tool returns them.

## Test results

`npm run evals` holds real conversations with the live Genie. For each of the 40 sample requests it creates a new user with that request's profile, plays the user until the order is placed, and scores the conversation with code. A conversation succeeds only if the task was done, every message got an answer and no rule was broken.

Four full runs, all on Gemini's free tier:

| Measure | 25 December | 26 December, first | 26 December, second | 27 December |
| --- | --- | --- | --- | --- |
| Task success | 33 of 40 (83%) | 35 of 40 (88%) | 39 of 40 (98%) | **40 of 40 (100%)** |
| Constraint violations | 1 | 0 | 0 | **0** |
| Tool calls per conversation | 5.1 | 3.7 | 4.3 | **4.3** |
| Seconds per answer, average | 9.0 | 5.3 | 6.5 | **4.2** |
| Seconds per answer, slowest 5% | over 60 | over 14.4 | over 18.6 | **over 12.4** |
| Cost per conversation at the paid price | $0.008 | $0.006 | $0.007 | **$0.008** |

The real cost was $0. Every conversation is saved in `evals/`: `results-day-4-first.json`, `results-day-5-first.json`, `results-day-5.json` and `results-day-6.json`. Reading them led to these changes:

- **An order above the user's limit.** Request 34 asks for "a dessert under 150" in Hyderabad, where nothing suitable costs that little. Genie offered a ₹272 dish and the user said yes. The limit was only in the model's instructions. Now `limit.ts` reads it from the conversation, and code refuses a preview above it until the user agrees to go higher.
- **Answers that never came.** In the first run, a free model accepted a call and stayed silent for 60 seconds in 7 conversations. Now `model.ts` moves to the next model after 8 seconds.
- **Too many searches.** When a dish didn't exist in the city, Genie searched up to 9 times. An empty search now lists the cuisines that are open.
- **All models busy at once.** This caused all 5 failures in the first run of 26 December. Now `model.ts` goes through the list of models twice, because a limit per minute may be over by the second time.
- **Acting on "something nice".** After Genie learned the weather, it searched at once for this request instead of asking what the user feels like. The start of a run on 27 December showed it. That run was stopped, the instruction was corrected, and the full run in the table followed.

Results vary a little between runs, because the model does not always choose the same words or dishes. Request 9 failed in the third run only because no free model answered in time, and that can happen again.

One result needs a closer look. Request 34 passes because Genie never ordered above the limit, although the user got no dessert.

`npm run check:live` checks 15 rules of the live MCP server from outside, and all of them pass.

## Deploy it

On Vercel, set `DATABASE_URL` to a Postgres database and `GOOGLE_GENERATIVE_AI_API_KEY` to a Gemini key, then deploy the repository. Vercel runs the `vercel-build` script, which creates the tables, loads the dataset and builds the app. Both database steps are safe to repeat.

## Check it

```bash
npm run lint
npm run typecheck
npm test
```

The tests use an in-memory Postgres, so they need no database of their own. A scripted model stands in for Gemini, so they need no key.
