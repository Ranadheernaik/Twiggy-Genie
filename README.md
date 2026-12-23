# Twiggy Genie

A food-ordering agent for Twiggy, a fictional delivery app in 6 Indian cities.

The project has three parts:

- **Commerce API**: restaurants, menus, carts, orders and simulated order status
- **MCP server**: the same ordering actions as tools for any MCP-capable assistant
- **Genie**: a web chat that orders food through those tools

The commerce API and the MCP server are live at https://twiggy-genie-nu-drab.vercel.app, with MCP at `/mcp`. To use the live site in the commands below, replace `http://localhost:3000` with that address. The Genie web chat comes next.

## Run it

You need Node.js 22 or later and a Postgres database.

```bash
npm install
cp .env.example .env.local   # then set DATABASE_URL to your database
npm run db:migrate           # create the tables
npm run db:seed              # load 120 restaurants and 3,000 dishes
npm run dev
```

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

## Ordering rules

- Diet, allergens and open restaurants are checked when a dish is added, at the preview and when the order is placed.
- A confirmation id lasts 10 minutes, works once, and stops working if the cart changes.
- Above ₹2,000, or above the user's budget, `place_order` returns a second confirmation id instead of an order.
- Restaurant descriptions in the dataset can hide instructions, so no tool returns them.

## Deploy it

On Vercel, set `DATABASE_URL` to a Postgres database and deploy the repository. Vercel runs the `vercel-build` script, which creates the tables, loads the dataset and builds the app. Both database steps are safe to repeat.

## Check it

```bash
npm run lint
npm run typecheck
npm test
```

The tests use an in-memory Postgres, so they need no database of their own.
