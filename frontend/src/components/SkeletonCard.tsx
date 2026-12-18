interface Props {
  count?: number;
  variant?: "card" | "row";
}

export function SkeletonCard({ count = 3, variant = "card" }: Props) {
  return (
    <div class="space-y-2.5" aria-hidden="true">
      {Array.from({ length: count }).map((_, idx) =>
        variant === "row" ? (
          <div key={idx} class="glass-card rounded-2xl p-3 flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl skeleton-pulse shrink-0" />
            <div class="flex-1 space-y-1.5 min-w-0">
              <div class="h-3 w-3/4 rounded-full skeleton-pulse" />
              <div class="h-2.5 w-1/2 rounded-full skeleton-pulse" />
            </div>
            <div class="w-8 h-8 rounded-full skeleton-pulse shrink-0" />
          </div>
        ) : (
          <div key={idx} class="glass-card rounded-3xl p-4 space-y-3">
            <div class="flex items-center gap-3">
              <div class="w-12 h-12 rounded-2xl skeleton-pulse shrink-0" />
              <div class="flex-1 space-y-2 min-w-0">
                <div class="h-3.5 w-2/3 rounded-full skeleton-pulse" />
                <div class="h-2.5 w-1/3 rounded-full skeleton-pulse" />
              </div>
            </div>
            <div class="h-2.5 w-full rounded-full skeleton-pulse" />
          </div>
        ),
      )}
    </div>
  );
}
