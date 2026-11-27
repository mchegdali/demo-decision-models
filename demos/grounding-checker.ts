import type { CheckGroundingInput } from "../features/agents/classifiers/grounding-checker/index.ts";
import { formatGroundingVerdict } from "../lib/cli/index.ts";
import { evaluatorEnv } from "../lib/env.ts";

const VITE_CONTEXT =
  "Vite docs, Server Options: server.port. Type: number. Default: 5173. Specify server port. " +
  "Note if the port is already being used, Vite will automatically try the next available " +
  "port so this may not be the actual port the server ends up listening on.";

const NODE_CONTEXT_FR =
  "Documentation Node.js, --env-file : charge les variables d'environnement d'un fichier " +
  "relatif au répertoire courant. Les variables déjà définies dans l'environnement ne sont " +
  "pas écrasées. Ajouté dans la v20.6.0. Pour ignorer un fichier absent, utilisez " +
  "--env-file-if-exists (ajouté dans la v22.9.0).";

/** A grounded answer, one with an invented claim, and one the context contradicts. */
const ANSWERS: readonly CheckGroundingInput[] = [
  {
    question: "What's the default port for Vite?",
    context: VITE_CONTEXT,
    answer:
      "Vite's dev server listens on port 5173 by default. If that port is taken, it tries the next free one.",
  },
  {
    question: "What's the default port for Vite?",
    context: VITE_CONTEXT,
    answer:
      "The default is 5173. You can also set the VITE_PORT environment variable to change it.",
  },
  {
    question: "Est-ce que --env-file écrase les variables existantes ?",
    context: NODE_CONTEXT_FR,
    answer:
      "Oui, --env-file remplace les variables déjà définies. L'option existe depuis Node 20.6.0.",
  },
];

/** Runs the grounding-checker classifier against sample answers. */
export async function runGroundingDemo(): Promise<void> {
  console.log("\n=== grounding-checker ===");
  const { checkGrounding } =
    await import("../features/agents/classifiers/grounding-checker/index.ts");

  for (const sample of ANSWERS) {
    const verdict = await checkGrounding(sample);
    console.log(`\n> ${JSON.stringify(sample.question)}`);
    console.log(formatGroundingVerdict(verdict));
  }
}

const missing = evaluatorEnv().filter((name) => !process.env[name]);
if (missing.length === 0) {
  await runGroundingDemo();
} else {
  console.log(`Skipping grounding-checker demo: ${missing.join(", ")} is not set.`);
}
