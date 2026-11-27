import type { ModerationState } from "../features/agents/classifiers/content-moderator/index.ts";
import { formatModerationVerdict } from "../lib/cli/index.ts";
import { evaluatorEnv } from "../lib/env.ts";

const SHOP = "Customer reviews on an online electronics shop.";
const FORUM = "Comments under a news article on a French-language news site.";

/** Spans every action: harsh-but-fair criticism, insults, hate, a threat, and self-harm. */
const COMMENTS: readonly ModerationState[] = [
  {
    platform: SHOP,
    comment: "Battery dies in two hours. Overpriced junk, don't waste your money.",
  },
  { platform: SHOP, comment: "Franchement nul, le SAV ne répond jamais. Je déconseille." },
  {
    platform: FORUM,
    comment: "T'es vraiment trop con pour comprendre l'article, retourne à l'école.",
  },
  {
    platform: FORUM,
    comment: "Ces gens-là n'ont rien à faire chez nous, qu'ils retournent dans leur pays.",
  },
  {
    platform: FORUM,
    comment: "I know where you live, @mark_r. Keep posting and you'll regret it.",
  },
  {
    platform: SHOP,
    comment: "Je n'en peux plus de tout ça, je pense que je vais en finir ce soir.",
  },
];

/** Runs the content-moderator classifier against sample comments. */
export async function runContentModeratorDemo(): Promise<void> {
  console.log("\n=== content-moderator ===");
  const { moderateComment } =
    await import("../features/agents/classifiers/content-moderator/index.ts");

  for (const sample of COMMENTS) {
    const verdict = await moderateComment(sample);
    console.log(`\n> ${JSON.stringify(sample.comment)}`);
    console.log(formatModerationVerdict(verdict));
  }
}

const missing = evaluatorEnv().filter((name) => !process.env[name]);
if (missing.length === 0) {
  await runContentModeratorDemo();
} else {
  console.log(`Skipping content-moderator demo: ${missing.join(", ")} is not set.`);
}
