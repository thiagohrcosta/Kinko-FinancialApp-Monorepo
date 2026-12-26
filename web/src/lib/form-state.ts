import "server-only";
import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { ApiError } from "./api";

export type FormState = { status: "idle" } | { status: "error"; error: string } | { status: "done"; message: string };

/**
 * Runs a change, refreshes the page and returns what the form shows. Rails'
 * messages for 4xx are written for people, except `parameter_invalid`, which
 * names API fields: pass a message for it when the person can cause it.
 */
export async function runAction(change: () => Promise<string>, messages: Record<string, string> = {}): Promise<FormState> {
  try {
    const message = await change();
    refresh();
    return { status: "done", message };
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof ApiError && err.status < 500) return { status: "error", error: messages[err.code ?? ""] ?? err.message };
    console.error("Action failed:", err);
    return { status: "error", error: "We couldn't save it. Please try again." };
  }
}

export const text = (formData: FormData, name: string) => String(formData.get(name) ?? "").trim();
