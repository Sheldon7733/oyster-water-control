export function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  const big = size === "lg";
  return (
    <div className="flex items-center gap-2.5">
      <div
        className={`grid place-items-center rounded-2xl bg-primary text-primary-foreground ${big ? "h-14 w-14" : "h-9 w-9"}`}
        aria-hidden
      >
        <svg viewBox="0 0 32 32" className={big ? "h-8 w-8" : "h-5 w-5"} fill="none">
          <path d="M16 4c5 6 9 10.5 9 15a9 9 0 1 1-18 0c0-4.5 4-9 9-15Z" stroke="currentColor" strokeWidth="2.4" />
          <path d="M11 20c1.5 2.5 3.5 3.5 6 3.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </div>
      <div className="leading-tight">
        <div className={`font-display font-bold tracking-[0.18em] text-primary ${big ? "text-3xl" : "text-lg"}`}>
          OYSTER
        </div>
        <div className={`text-muted-foreground ${big ? "text-sm" : "text-[10px]"}`}>Greywater Recycling System</div>
      </div>
    </div>
  );
}
