export const applicationMailActions = ["invite", "request_changes", "reject", "approve"] as const;
export type ApplicationMailAction = typeof applicationMailActions[number];
export const applicationTemplateVersion = "2";

const templates = {
  de: {
    greeting: (business: string) => "Hallo " + business + "-Team,",
    closing: "Viele Grüße\nEuer Bookity-Team",
    reference: "Vorgangsnummer",
    pending: "Euer Dashboard ist bereits zugänglich. Sobald die Zahlung bestätigt ist, könnt ihr euer Profil veröffentlichen, neue Online-Buchungen annehmen und die kostenpflichtigen Funktionen eures Tarifs nutzen.",
    received: ["Wir haben euren Registrierungsantrag erhalten", "Vielen Dank für euer Interesse an Bookity! Unser Team prüft jetzt eure Angaben. Sobald die Prüfung abgeschlossen ist, erhaltet ihr eine weitere E-Mail mit den nächsten Schritten. Ihr müsst aktuell nichts weiter unternehmen.", "Status abrufen"],
    invite: ["Euer Betriebsantrag bei Bookity – jetzt vervollständigen", "Wir haben euren Erstantrag geprüft. Öffnet den Vollantrag, um die restlichen Angaben zu ergänzen. Dort könnt ihr mit der eingeladenen E-Mail-Adresse ein Geschäftskonto erstellen oder euch mit einem bestehenden Geschäftskonto anmelden. Der Link ist 72 Stunden gültig.", "Vollantrag öffnen"],
    request_changes: ["Rückfrage zum Betriebsantrag", "Wir benötigen weitere Angaben zu eurem Betriebsantrag."],
    reject: ["Entscheidung zum Betriebsantrag", "Wir können euren Betriebsantrag derzeit nicht freigeben."],
    approve: ["Euer Betrieb wurde bei Bookity freigegeben", "Gute Nachrichten! Wir haben euren Betriebsantrag geprüft und das Betriebsdashboard freigeschaltet. Meldet euch mit der E-Mail-Adresse und den Anmeldedaten eures bestehenden Geschäftskontos an. Unter „Meine Betriebe“ könnt ihr euer Profil, eure Leistungen und eure Öffnungszeiten einrichten.", "Zum Betriebsdashboard"],
  },
  en: {
    greeting: (business: string) => "Hello " + business + " team,",
    closing: "Best wishes,\nThe Bookity team",
    reference: "Application reference",
    pending: "Your dashboard is already available. Once payment is confirmed, you can publish your profile, accept new online bookings and use the paid features in your plan.",
    received: ["We’ve received your registration application", "Thank you for your interest in Bookity! Our team is reviewing your details. We’ll email you with the next steps once the review is complete. There’s nothing you need to do right now.", "Check application status"],
    invite: ["Your Bookity business application – complete the next step", "We’ve reviewed your initial application. Open the full application to provide the remaining details. You can create a business account using the invited email address or sign in with an existing business account. This link is valid for 72 hours.", "Open full application"],
    request_changes: ["Business application follow-up", "We need more information about your business application."],
    reject: ["Business application decision", "We are unable to approve your business application at this time."],
    approve: ["Your business has been approved on Bookity", "Good news! We’ve approved your business application and opened access to your business dashboard. Sign in with the email address and credentials for your existing business account. In My businesses, you can set up your profile, services and opening hours.", "Open business dashboard"],
  },
} as const;

export function renderApplicationMail(action: ApplicationMailAction | "received", language: keyof typeof templates, business: string, {
  note, link, reference, paymentPending,
}: { note?: string; link?: string; reference?: string; paymentPending?: boolean } = {}) {
  const words = templates[language];
  const [title, description, label] = words[action];
  const paragraphs = [words.greeting(business), description, reference && words.reference + " " + reference,
    action === "approve" && paymentPending && words.pending, note, words.closing].filter((line): line is string => !!line);
  const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const url = link && URL.canParse(link) ? new URL(link) : undefined;
  const clickable = url && !url.username && !url.password && (url.protocol === "https:" ||
    url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
  const html = paragraphs.map((line) => "<p>" + escape(line).replaceAll("\n", "<br>") + "</p>").join("") +
    (clickable && label ? '<p><a href="' + escape(url.href) + '">' + label + "</a></p>" : "");
  return { subject: "Bookity · " + title, text: [...paragraphs, link && label && label + ": " + link].filter(Boolean).join("\n\n"), html };
}
