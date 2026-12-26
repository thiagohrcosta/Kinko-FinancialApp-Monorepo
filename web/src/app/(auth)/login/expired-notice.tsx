import { BLOCKED_MESSAGE } from "@/lib/staff-text";

export async function ExpiredNotice({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { expired, blocked } = await searchParams;
  if (!expired && !blocked) return null;
  return (
    <p className="mb-4 rounded-xl bg-[#FFF5F5] px-3 py-2 text-sm text-kinko">
      {blocked ? BLOCKED_MESSAGE : "Your session has expired. Please log in again."}
    </p>
  );
}
