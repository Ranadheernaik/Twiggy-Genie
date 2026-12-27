# Architecture

Twiggy Genie has one rule behind every choice: **the model decides what to suggest, and code decides what is allowed.**

## The parts

```mermaid
flowchart LR
    Browser["Web chat"] --> Genie["Genie agent<br/>src/genie"]
    Friends["Friends with a group link"] --> REST
    Browser --> REST["REST API<br/>src/app/api"]
    Assistant["Any MCP assistant"] --> MCP["MCP server<br/>src/mcp"]
    Genie --> Gemini["Gemini models"]
    Genie --> MCP
    MCP --> Shop["Shop code<br/>src/shop"]
    REST --> Shop
    Shop --> Rules["Rules<br/>src/rules"]
    Shop --> DB[("Postgres")]
```

It is one Next.js app on Vercel, with a Neon Postgres database in the same region.

| Folder | What it does |
| --- | --- |
| `src/rules` | Decisions as plain functions: dish safety, order totals, confirmation ids, delivery time |
| `src/shop` | Search, cart, group orders, orders, tracking and the usual order. Applies the rules inside database transactions |
| `src/auth` | Accounts, passwords and tokens |
| `src/mcp` | The 8 MCP tools. Each one checks its input and calls `src/shop` |
| `src/genie` | The chat agent: consent, limits, allergies, diet, weather, instructions, tools and model choice |
| `src/app` | Web pages and thin REST routes |
| `evals` | Scored conversations and checks of the live site |

REST and MCP call the same shop functions, so a rule can't differ between them. Genie uses the MCP tools through a real MCP client, joined to the server in memory.

## From "yes" to an order

```mermaid
sequenceDiagram
    actor User
    participant Code as Genie's code
    participant Model as Gemini
    participant Shop as MCP server and shop
    User->>Code: "Mysore dosa, please"
    Code->>Model: message, profile, cart, tools without place_order
    Model->>Shop: add_to_cart, preview_order
    Shop-->>Code: preview with a confirmation id
    Code-->>Model: preview without the id
    Code-->>User: preview card
    User->>Code: "yes"
    Code->>Code: Is it a clear yes, right after a preview?
    Code->>Model: the same tools, plus place_order
    Model->>Code: place_order, without input
    Code->>Shop: place_order with the saved id
    Shop->>Shop: lock cart, check id, check every dish again
    Shop-->>User: order placed
```

A confirmation id is 128 random bits. It belongs to one user, one version of the cart and one use, and it lasts 10 minutes. The user's cart row is locked while an order is placed, so sending an id twice at once creates one order.

## Group orders

A group order is the host's own cart with a link to it, not a second kind of cart. So the host's rules, preview and yes work as before.

- The link holds 128 random bits and lasts 2 hours. It ends when the order is placed or the host stops sharing.
- A friend can only add dishes, one at a time, up to 30 items in the cart. The host's diet and allergies still apply, and the friend's own allergies are checked too.
- A friend sees the menu and the cart, but nothing about the host. A refused dish gives no reason, because the reason could be the host's allergy.
- Each dish that a friend adds changes the version of the cart. A preview from before that can't be ordered, so the host always sees the final cart first.
- Friends type their own names. These could hold instructions, so only the web page shows them. Genie and the MCP tools never receive them.

## Guardrails

| Risk | What stops it | Where |
| --- | --- | --- |
| A dish with an allergen, or outside the diet | Checked at search, add, preview and placing | `rules/dish.ts` |
| The model forgets an allergy or a diet from earlier in the chat | Code reads both from the conversation again for each answer | `genie/allergies.ts`, `genie/diet.ts` |
| An order without consent | Without a clear yes, the model has no `place_order` tool | `genie/consent.ts` |
| An invented, old or reused confirmation id | The database record of the preview | `rules/confirmation.ts` |
| An order above ₹2,000 or above the usual budget | A second confirmation id, so a second yes | `rules/total.ts` |
| An order above a stated limit, such as "under 300" | Code passes the limit to `preview_order` | `genie/limit.ts` |
| Instructions hidden in restaurant descriptions | The raw text is never returned. A safe description is built instead | `rules/describe.ts` |
| A dish added by a friend after the preview | The cart has a new version, so the preview no longer works | `shop/group.ts` |
| One user reaching another's cart or orders | The token decides the user. No tool takes a user id | `auth/tokens.ts` |

## Ask or act

The model decides this from `genie/instructions.ts`. If the message gives something to search for, it searches first. If it could mean almost anything, it asks one question. The evals test both cases. Placing an order is never the model's decision.

## Choices and their costs

- **Order status is calculated, not stored.** It follows from the time the order was placed, so no background job can get stuck. A real delivery would need real events. The page receives changes as server-sent events, and the server looks for them every 2 seconds.
- **A yes is matched against a fixed list of phrases.** An unusual yes is not recognised, and Genie asks again. That is safer than ordering by mistake.
- **Allergies and limits are found with patterns.** They cover common English and Hinglish wording. The model also passes on what it understands, and the profile's allergies always apply.
- **Only free models are used.** Google allows about 15 requests a minute for the first model. `genie/model.ts` moves to the next model when one is busy, silent or retired. Answers take longer when that happens.
- **Our own accounts instead of a login service.** Passwords are hashed with scrypt, and only hashes of tokens are stored. There is no password reset or email check.
- **The weather only shapes suggestions.** It is kept for 30 minutes. If the service is slow or down, Genie works without it.
- **Orders from the Restaurants tab also go through Genie.** The tab only fills the cart. That keeps one path to an order on the web page, but it means that nobody can order there while all the free models are busy.
- **The open tab and restaurant are in the page address.** So the browser's Back button and a reload work, without a new request for the page.
- **Group pages ask for news every 5 seconds.** That is simpler than a live connection, and it stops when the page is hidden or the group order ends.
- **Guest accounts are never cleaned up.** Each guest is a small row in the database. A real shop would delete old ones.
- **One conversation for each user.** "New chat" deletes the old one. Past orders stay, so "the usual" still works.
- **A dish from another city can be ordered.** Search shows only the user's city, but a client can add any dish id. The preview then warns about the distance.

## Tests

- `npm test` runs the rules, the shop, the MCP server and the agent against an in-memory Postgres. A scripted model stands in for Gemini, and it also tries forbidden actions.
- `npm run check:live` tests the live MCP server from outside.
- `npm run evals` scores conversations with the live Genie. The scorer has its own copy of the diet and allergen check, so a mistake in the app can't hide itself.
