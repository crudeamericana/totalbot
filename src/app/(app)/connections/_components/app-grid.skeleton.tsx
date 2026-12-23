import { Card, CardContent, CardHeader } from "~/design-system/components/card";
import { Skeleton } from "~/design-system/components/skeleton";

const placeholders = ["first", "second", "third", "fourth", "fifth", "sixth"];

/** Cards in the shape of the app grid, while it loads. */
export function AppGridSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading apps"
      className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3"
    >
      {placeholders.map((card) => (
        <Card key={card}>
          <CardHeader>
            <div className="flex items-center gap-3">
              <Skeleton className="size-8" />
              <div className="flex flex-col gap-1.5">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-3 w-16" />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Skeleton className="h-8 w-20" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
