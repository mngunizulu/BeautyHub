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
  const text = [business, description, note, link].filter(Boolean).join("\n\n");
  const escaped = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return { subject: "BeautyHub · " + title, text, html: "<p>" + escaped.replaceAll("\n", "<br>") + "</p>" };
}

