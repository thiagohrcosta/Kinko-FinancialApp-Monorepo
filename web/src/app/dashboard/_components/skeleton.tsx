export function CardSkeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-2xl border border-sakura-100 bg-white/70 ${className}`} />;
}
