export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-lg bg-[var(--bg-muted)] ${className}`}
      aria-hidden="true"
    />
  );
}
