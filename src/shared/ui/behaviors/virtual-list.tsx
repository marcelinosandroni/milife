"use client";

import { createVirtualizer } from "@ui-sdk/core";
import {
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { cn } from "@/shared/lib/cn";

export interface VirtualListProps<T> {
  items: readonly T[];
  estimateSize?: number;
  getKey: (item: T, index: number) => string;
  children: (item: T, index: number) => ReactNode;
  className?: string;
  "aria-label": string;
}

/**
 * Windowed list backed by `createVirtualizer`. Rows are absolutely positioned
 * inside a relative box sized to the full list so the scrollbar matches it.
 */
export function VirtualList<T>({
  items,
  estimateSize = 44,
  getKey,
  children,
  className,
  "aria-label": ariaLabel,
}: VirtualListProps<T>) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(0);

  const virtual = useMemo(
    () =>
      createVirtualizer({
        count: () => items.length,
        key: (index) => {
          const item = items[index];
          return item === undefined ? String(index) : getKey(item, index);
        },
        estimate: () => estimateSize,
      }),
    [items, estimateSize, getKey],
  );

  const rows = useSyncExternalStore(
    (notify) => virtual.subscribe(notify),
    () => virtual.items(),
    () => virtual.items(),
  );

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const disconnect = virtual.connect(scroller);
    virtual.refresh();
    const syncSize = () => setSize(virtual.size());
    syncSize();
    const unsubscribe = virtual.subscribe(syncSize);
    return () => {
      unsubscribe();
      disconnect();
    };
  }, [virtual]);

  return (
    <div ref={scrollerRef} className={cn("relative overflow-y-auto", className)}>
      <div style={{ position: "relative", height: size }}>
        <ul aria-label={ariaLabel} className="absolute inset-0 m-0 list-none p-0">
          {rows.map((row) => {
            const item = items[row.index];
            if (item === undefined) return null;
            return (
              <li
                key={row.key}
                aria-setsize={items.length}
                aria-posinset={row.index + 1}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  right: 0,
                  transform: `translateY(${row.start}px)`,
                }}
              >
                {children(item, row.index)}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
