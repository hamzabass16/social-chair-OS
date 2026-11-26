"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";

import { Segmented } from "@/components/ui/segmented";

/** This term or All time. In the URL, so a view can be sent to somebody. */
export function AnalyticsScope({ value }: { value: "TERM" | "ALL" }) {
  const router = useRouter();
  return (
    <Segmented
      label="Which events to count"
      value={value}
      onChange={(next) =>
        router.push((next === "ALL" ? "/analytics?scope=ALL" : "/analytics") as Route)
      }
      options={[
        { value: "TERM", label: "This term" },
        { value: "ALL", label: "All time" },
      ]}
    />
  );
}
