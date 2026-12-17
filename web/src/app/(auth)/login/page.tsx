import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { safeInternalPath } from "@/lib/redirects";
import { LoginForm } from "./login-form";
import { ExpiredNotice } from "./expired-notice";

async function LoginFormWithNext({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const next = safeInternalPath((await searchParams).next);
  return (
    <>
      {next?.startsWith("/pay/") && (
        <p className="mb-3 rounded-xl bg-chip px-3 py-2 text-sm text-ink-soft">Log in to finish your payment.</p>
      )}
      <LoginForm next={next ?? undefined} />
    </>
  );
}

export const metadata: Metadata = { title: "Log In · Kinko" };

// Mirrors the mobile login screen (kinko-mobile/app/login.tsx).
export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col justify-between gap-10 px-5 py-10 md:flex-row md:items-center">
      <header className="md:self-start md:pt-16">
        <p className="text-[42px] leading-tight tracking-wide text-ink-soft">Welcome to</p>
        <p className="-mt-1 text-5xl font-bold text-kinko">Kinko!</p>
      </header>

      <div className="w-full max-w-[360px] self-center md:mb-16 md:self-end">
        <div className="glass-card">
          <Suspense>
            <ExpiredNotice searchParams={searchParams} />
          </Suspense>
          <Suspense fallback={<LoginForm />}>
            <LoginFormWithNext searchParams={searchParams} />
          </Suspense>
        </div>
        <p className="mt-4 text-center text-sm text-ink-soft">
          Don&apos;t have an account?{" "}
          <Link href="/register" className="font-semibold text-kinko-link hover:underline">
            Sign up
          </Link>
        </p>
      </div>
    </div>
  );
}
