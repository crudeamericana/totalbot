import { ItemList } from "~/design-system/components/item-list";
import { Skeleton } from "~/design-system/components/skeleton";

/** The Activity tab's shape while its routines and triggers load: a section title over two rows, twice. */
export function ActivityTabSkeleton() {
  return (
    <div
      aria-busy
      aria-label="Loading activity"
      className="flex flex-col gap-6"
    >
      {["routines", "triggers"].map((section) => (
        <div key={section} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-20" />
          <ItemList columns={0}>
            {["first", "second"].map((row) => (
              <li
                key={row}
                className="flex min-h-14 flex-col justify-center gap-1.5 px-4 py-3"
              >
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-44" />
              </li>
            ))}
          </ItemList>
        </div>
      ))}
    </div>
  );
}
