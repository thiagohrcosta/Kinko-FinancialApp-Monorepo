"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { ApiError } from "@/lib/api";
import { approveApplication, changeLimits, declineApplication } from "@/lib/credit";

export type AdminState = { status: "idle" } | { status: "error"; error: string } | { status: "done"; message: string };

function failure(err: unknown): AdminState {
  unstable_rethrow(err);
  if (err instanceof ApiError && err.status < 500) return { status: "error", error: err.message };
  console.error("Admin action failed:", err);
  return { status: "error", error: "We couldn't complete this. Please try again." };
}

function limits(formData: FormData) {
  return {
    card_limit_cents: Number(formData.get("card_limit_cents")),
    overdraft_limit_cents: Number(formData.get("overdraft_limit_cents")),
  };
}

function reasonOf(formData: FormData) {
  return String(formData.get("reason") ?? "").trim();
}

/** The button pressed ("approve" or "decline") decides. Rails checks the admin role and records who did it. */
export async function decideApplicationAction(id: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  const reason = reasonOf(formData);
  try {
    if (formData.get("decision") === "approve") {
      await approveApplication(id, { ...limits(formData), ...(reason ? { reason } : {}) });
    } else {
      if (!reason) return { status: "error", error: "Write the reason: the customer sees it." };
      await declineApplication(id, reason);
    }
    refresh();
    return { status: "done", message: "Decision recorded." };
  } catch (err) {
    return failure(err);
  }
}

export async function changeLimitsAction(cardId: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  const reason = reasonOf(formData);
  if (!reason) return { status: "error", error: "Write the reason for the change." };
  try {
    await changeLimits(cardId, { ...limits(formData), reason });
    refresh();
    return { status: "done", message: "Limits changed." };
  } catch (err) {
    return failure(err);
  }
}
