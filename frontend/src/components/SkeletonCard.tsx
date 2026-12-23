interface Props {
  count?: number;
  variant?: "card" | "row";
}

export function SkeletonCard({ count = 3, variant = "card" }: Props) {
  return (
    <div class="space-y-2.5" aria-hidden="true">
      {Array.from({ length: count }).map((_, idx) =>
        variant === "row" ? (
          <div key={idx} class="glass-card rounded-card p-3 flex items-center gap-3">
            <div class="w-10 h-10 rounded-control anim-shimmer shrink-0" />
            <div class="flex-1 space-y-1.5 min-w-0">
              <div class="h-3 w-3/4 rounded-full anim-shimmer" />
              <div class="h-2.5 w-1/2 rounded-full anim-shimmer" />
            </div>
            <div class="w-8 h-8 rounded-full anim-shimmer shrink-0" />
          </div>
        ) : (
          <div key={idx} class="glass-card rounded-card p-4 space-y-3">
            <div class="flex items-center gap-3">
              <div class="w-12 h-12 rounded-card anim-shimmer shrink-0" />
              <div class="flex-1 space-y-2 min-w-0">
                <div class="h-3.5 w-2/3 rounded-full anim-shimmer" />
                <div class="h-2.5 w-1/3 rounded-full anim-shimmer" />
              </div>
            </div>
            <div class="h-2.5 w-full rounded-full anim-shimmer" />
          </div>
        ),
      )}
    </div>
  );
}
