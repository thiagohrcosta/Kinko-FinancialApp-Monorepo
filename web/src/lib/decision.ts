/** What a decision form sent. Anything unexpected is no decision: it must never count as a yes. */
export function parseDecision(formData: FormData): "approve" | "decline" | null {
  const value = formData.get("decision");
  return value === "approve" || value === "decline" ? value : null;
}

export const NO_DECISION = { status: "error", error: "Choose one of the two buttons." } as const;
