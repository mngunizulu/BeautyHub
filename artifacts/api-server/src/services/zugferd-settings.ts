import { readFile } from "node:fs/promises";
import { invoiceSettingsProblems } from "./zugferd-config.ts";

if (import.meta.main) {
  try {
    const file = process.argv[2] ?? "config/zugferd.local.json";
    const value: unknown = JSON.parse(await readFile(file, "utf8"));
    const problems = invoiceSettingsProblems(value);
    if (problems.length) {
      process.stderr.write("Fehlende oder ungültige Felder:\n" + problems.join("\n") + "\n");
      process.exitCode = 1;
    } else {
      process.stdout.write("Struktur der Rechnungskonfiguration ist vollständig. Keine Aktivierung.\n");
    }
  } catch {
    process.stderr.write("Die Konfigurationsdatei konnte nicht als JSON gelesen werden.\n");
    process.exitCode = 1;
  }
}

