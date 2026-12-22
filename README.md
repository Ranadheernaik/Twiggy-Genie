# Twiggy Genie

A food-ordering agent for Twiggy, a fictional delivery app in 6 Indian cities.

The project has three parts:

- **Commerce API**: restaurants, menus, carts, orders and simulated order status
- **MCP server**: the same ordering actions as tools for any MCP-capable assistant
- **Genie**: a web chat that orders food through those tools

It is under construction. The safety rules, database and dataset import come first.

## Run it

You need Node.js 22 or later and a Postgres database.

```bash
npm install
cp .env.example .env.local   # then set DATABASE_URL to your database
npm run db:migrate           # create the tables
npm run db:seed              # load 120 restaurants and 3,000 dishes
npm run dev
```

## Check it

```bash
npm run lint
npm run typecheck
npm test
```

The tests use an in-memory Postgres, so they need no database of their own.
