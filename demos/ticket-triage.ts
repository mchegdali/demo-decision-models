import { formatTriageVerdict } from "../lib/cli/index.ts";
import { evaluatorEnv } from "../lib/env.ts";

/** Spans every queue, both languages, and both escalation reasons. */
const TICKETS: readonly string[] = [
  "Invoice #2024-118 charges us for 25 seats but we only have 18 users. Please correct it and refund the difference.",
  "Bonjour, depuis la mise à jour d'hier l'application plante dès que j'ouvre un projet. J'ai réinstallé, rien n'y fait.",
  "Your API has been returning 503 for every request since 9:00 UTC. Our whole checkout is down. Is there an incident?",
  "Le casque reçu ce matin a l'écouteur gauche cassé. Je voudrais un échange, comment je fais ?",
  "We're evaluating your platform for 300 users. Could someone send pricing for the Enterprise plan and book a demo?",
  "Troisième fois que je vous écris pour ce prélèvement en double. Sans remboursement sous 48 h, je saisis mon avocat et je résilie.",
  "Honestly, if this sync bug isn't fixed by Friday we'll move the team to a competitor. We've waited a month.",
];

/** Runs the ticket-triage classifier against sample tickets. */
export async function runTicketTriageDemo(): Promise<void> {
  console.log("\n=== ticket-triage ===");
  const { triageTicket } = await import("../features/agents/classifiers/ticket-triage/index.ts");

  for (const ticket of TICKETS) {
    const verdict = await triageTicket({ ticket });
    console.log(`\n> ${JSON.stringify(ticket.slice(0, 80))}...`);
    console.log(formatTriageVerdict(verdict));
  }
}

const missing = evaluatorEnv().filter((name) => !process.env[name]);
if (missing.length === 0) {
  await runTicketTriageDemo();
} else {
  console.log(`Skipping ticket-triage demo: ${missing.join(", ")} is not set.`);
}
