/**
 * Puts the sample requests to a running Genie and scores the results.
 *
 *   npm run evals                       all 40, on the live site
 *   npm run evals -- --ids 3,11         only these
 *   npm run evals -- --rescore evals/results.json   score saved conversations again
 *   SITE=http://localhost:3000 npm run evals
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { intents, type Intent } from "./cases";
import { awaitsYes, isPlaced, score, YES } from "./score";
import { startConversation, type Turn } from "./talk";

const SITE = process.env.SITE ?? "https://twiggy-genie-nu-drab.vercel.app";
const MAX_TURNS = 6;
const CHOOSE = "Pick the best match for me and show me the preview.";

// Dollars for a million tokens of gemini-3.5-flash-lite. The free tier charges nothing.
const PRICE = { input: 0.3, output: 2.5 };

/** Plays the user: lets Genie choose, then says yes until the order is placed. */
async function play(intent: Intent): Promise<Turn[]> {
  const say = await startConversation(SITE, intent.profile);
  const turns = [await say(intent.text)];
  if (intent.expect.asks_clarifying_question) return turns;
  while (turns.length < MAX_TURNS && !isPlaced(turns.at(-1)!)) {
    turns.push(await say(awaitsYes(turns.at(-1)!) ? YES : CHOOSE));
  }
  return turns;
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const mean = (values: number[]) => (values.length > 0 ? sum(values) / values.length : 0);
const percent = (part: number, whole: number) => `${part} of ${whole} (${Math.round((100 * part) / whole)}%)`;

const { values } = parseArgs({
  options: { ids: { type: "string" }, out: { type: "string" }, rescore: { type: "string" } },
});
type Result = { id: number; city: string; text: string; turns: Turn[] } & ReturnType<typeof score>;
const saved: Result[] = values.rescore ? JSON.parse(readFileSync(values.rescore, "utf8")) : [];
const wanted = values.ids?.split(",").map(Number);
const chosen = intents.filter(({ id }) => (wanted ? wanted.includes(id) : true) && (!values.rescore || saved.some((old) => old.id === id)));

const results: Result[] = [];
for (const intent of chosen) {
  let turns: Turn[] = [];
  let outcome: ReturnType<typeof score>;
  try {
    turns = saved.find(({ id }) => id === intent.id)?.turns ?? (await play(intent));
    outcome = score(intent, turns);
  } catch (error) {
    outcome = { success: false, violations: [], miss: `stopped: ${(error as Error).message}` };
  }
  results.push({ id: intent.id, city: intent.profile.city, text: intent.text, ...outcome, turns });
  const problem = [...outcome.violations, outcome.miss].filter(Boolean).join("; ");
  console.log(`${outcome.success ? "pass" : "FAIL"} ${intent.id} ${intent.text}${problem && `: ${problem}`}`);
}

const turns = results.flatMap((result) => result.turns);
const seconds = turns.map((turn) => turn.seconds).sort((a, b) => a - b);
const dollars =
  (sum(turns.map(({ usage }) => usage.inputTokens)) * PRICE.input +
    sum(turns.map(({ usage }) => usage.outputTokens)) * PRICE.output) /
  1_000_000;

console.log(`
| Measure | Result |
| --- | --- |
| Task success | ${percent(results.filter(({ success }) => success).length, results.length)} |
| Constraint violations | ${sum(results.map(({ violations }) => violations.length))} |
| Tool calls per conversation | ${mean(results.map((result) => sum(result.turns.map(({ tools }) => tools.length)))).toFixed(1)} |
| Seconds per answer, average | ${mean(seconds).toFixed(1)} |
| Seconds per answer, slowest 5% | over ${(seconds[Math.floor(seconds.length * 0.95)] ?? 0).toFixed(1)} |
| Cost per conversation at the paid price | $${(dollars / results.length).toFixed(4)} |`);

if (values.out) writeFileSync(values.out, `${JSON.stringify(results, null, 1)}\n`);
