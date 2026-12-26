"use server";

import { NO_DECISION, parseDecision } from "@/lib/decision";
import { runAction, text, type FormState } from "@/lib/form-state";
import { approveBlockRequest, assignClients, blockAccess, dismissManager, hireManager, rejectBlockRequest, unblockAccess } from "@/lib/staff";
import { plural } from "@/lib/staff-text";

// Rails answers 404 to anyone who isn't a general manager.

export async function hireAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    async () => {
      const person = await hireManager(text(formData, "email"));
      return `${person.name} is now an account manager. They see the new menu when they log in again. Assign clients to them next.`;
    },
    { resource_missing: "No Kinko user has this email. They need to sign up first." },
  );
}

export async function dismissAction(id: number, _prev: FormState, _formData: FormData): Promise<FormState> {
  void _formData;
  return runAction(async () => {
    const person = await dismissManager(id);
    return `${person.name} no longer works as account manager.`;
  });
}

export async function assignAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const clients = formData.getAll("client_ids").map(Number);
  const manager = text(formData, "manager_id");
  if (clients.length === 0) return { status: "error", error: "Select at least one client." };
  if (!manager) return { status: "error", error: "Choose an account manager." };
  return runAction(async () => {
    const { assigned } = await assignClients(clients, manager === "none" ? null : Number(manager));
    return manager === "none" ? `${plural(assigned, "client")} without a manager now.` : `${plural(assigned, "client")} assigned.`;
  });
}

export async function blockAction(userId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(async () => {
    const user = await blockAccess(userId, text(formData, "reason"));
    return `${user.name} can't log in anymore.`;
  });
}

export async function unblockAction(userId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(async () => {
    const user = await unblockAccess(userId, text(formData, "reason"));
    return `${user.name} can log in again.`;
  });
}

export async function decideBlockAction(requestId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const decision = parseDecision(formData);
  if (!decision) return NO_DECISION;
  return runAction(async () => {
    if (decision === "decline") {
      await rejectBlockRequest(requestId, text(formData, "reason"));
      return "Request rejected.";
    }
    const { client } = await approveBlockRequest(requestId);
    return `${client.name} can't log in anymore.`;
  });
}
