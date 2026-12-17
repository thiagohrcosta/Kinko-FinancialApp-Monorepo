import { Logo } from "@/components/logo";

// Hosted checkout: a minimal page the merchant sends its customer to.
export default function CheckoutLayout({ children }: LayoutProps<"/pay">) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="bg-white shadow-[0_1px_0_rgba(0,0,0,0.06)]">
        <div className="mx-auto flex h-16 max-w-lg items-center justify-between px-5">
          <Logo />
          <span className="text-xs font-semibold tracking-wide text-subtle uppercase">Secure checkout</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-lg flex-1 px-5 py-8">{children}</main>
      <footer className="pb-6 text-center text-xs text-subtle">Payments processed by Kinko</footer>
    </div>
  );
}
