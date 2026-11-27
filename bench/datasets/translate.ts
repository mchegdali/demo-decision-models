/**
 * Machine-translates the English support tickets that prepare.py sampled
 * (public/tickets.en.jsonl) into French, and writes both languages to public/tickets.jsonl with
 * the same ids, so the EN−FR gap compares translations of the same tickets.
 *
 *   pnpm bench:translate
 *
 * Tickets already translated in tickets.jsonl are kept as they are, so a re-run only translates
 * new ids and never undoes hand corrections made to the committed FR rows.
 */
import { existsSync, writeFileSync } from "node:fs";
import { generateText } from "ai";
import { LANGUAGE_MODEL_ID, languageModel } from "../../lib/ai/language-model.ts";
import { readJsonl } from "../lib/jsonl.ts";

interface TicketRow {
  readonly id: string;
  readonly lang: "en" | "fr";
  readonly state: string;
  readonly gold: { readonly queue: string; readonly priority: string };
}

const SOURCE = "datasets/public/tickets.en.jsonl";
const TARGET = "datasets/public/tickets.jsonl";
const CONCURRENCY = 8;

const SYSTEM =
  "You translate customer-support tickets from English into French as a French-speaking " +
  "customer would write them. Translate faithfully: keep the meaning, tone, urgency, names, " +
  "numbers, product names and line breaks; add, drop or explain nothing. Reply with the " +
  "translated ticket only.";

const targetUrl = new URL(`../${TARGET}`, import.meta.url);
const source = readJsonl<TicketRow>(SOURCE);
const existing = existsSync(targetUrl) ? readJsonl<TicketRow>(TARGET) : [];
const done = new Map(existing.filter((row) => row.lang === "fr").map((row) => [row.id, row]));

const todo = source.filter((row) => !done.has(row.id));
console.log(`${source.length} tickets, ${done.size} already translated, ${todo.length} to go`);

let next = 0;
async function worker(): Promise<void> {
  while (next < todo.length) {
    const row = todo[next++]!;
    const { text } = await generateText({
      model: languageModel,
      system: SYSTEM,
      prompt: row.state,
    });
    done.set(row.id, { ...row, lang: "fr", state: text.trim() });
    if (done.size % 25 === 0) console.log(`${done.size}/${source.length}`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

const rows = [...source, ...source.map((row) => done.get(row.id)!)];
writeFileSync(targetUrl, rows.map((row) => `${JSON.stringify(row)}\n`).join(""));
console.log(`wrote ${targetUrl.pathname}: ${rows.length} rows (FR by ${LANGUAGE_MODEL_ID})`);
