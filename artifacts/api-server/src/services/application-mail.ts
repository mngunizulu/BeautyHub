export const applicationMailActions = ["invite", "request_changes", "reject", "approve"] as const;
export type ApplicationMailAction = typeof applicationMailActions[number];
export const applicationTemplateVersion = "1";
const templates = {
  de: {
    invite: ["Einladung zum Betriebsantrag", "Bitte vervollständige deinen Betriebsantrag über diesen Link. Er gilt 72 Stunden."],
    request_changes: ["Rückfrage zum Betriebsantrag", "Wir benötigen weitere Angaben zu deinem Betriebsantrag."],
    reject: ["Entscheidung zum Betriebsantrag", "Wir können deinen Betriebsantrag derzeit nicht freigeben."],
    approve: ["Betriebsantrag freigegeben", "Dein Betriebsantrag wurde freigegeben. Den Zahlungs- und Veröffentlichungsstatus siehst du im Betriebsdashboard."],
  },
  en: {
    invite: ["Business application invitation", "Please complete your business application using this link. It is valid for 72 hours."],
    request_changes: ["Business application follow-up", "We need more information about your business application."],
    reject: ["Business application decision", "We are unable to approve your business application at this time."],
    approve: ["Business application approved", "Your business application has been approved. Check your dashboard for the payment and publication status."],
  },
} as const;

export function renderApplicationMail(action: ApplicationMailAction, language: keyof typeof templates, business: string, note?: string, link?: string) {
  const [title, description] = templates[language][action];
  const body = [business, description, note].filter(Boolean).join("\n\n");
  const text = link ? body + "\n\n" + link : body;
  const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const url = link && URL.canParse(link) ? new URL(link) : undefined;
  const clickable = url && (url.protocol === "https:" ||
    url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
  const html = clickable
    ? "<p>" + escape(body).replaceAll("\n", "<br>") + '</p><p><a href="' + escape(url.href) + '">' +
      (language === "de" ? "Vollantrag öffnen" : "Open full application") + "</a></p>"
    : "<p>" + escape(text).replaceAll("\n", "<br>") + "</p>";
  return { subject: "Bookity · " + title, text, html };
}
