"use client";

import { motion, useReducedMotion } from "framer-motion";
import * as React from "react";

import { cn } from "@/lib/utils";

/** Segmented control for binary switches: Party / Darty, Shift 1 / Shift 2. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  const id = React.useId();
  const reduceMotion = useReducedMotion();

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "flex gap-1 rounded-[10px] bg-surface-2 p-1 text-subhead",
        className,
      )}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            // 44px: every segmented control is a tap target, and most are used on a phone.
            className="relative min-h-11 flex-1 rounded-[7px] px-3 py-1.5 font-medium transition-colors duration-100"
          >
            {selected ? (
              <motion.span
                layoutId={`segmented-${id}`}
                className="absolute inset-0 rounded-[7px] bg-accent"
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 420, damping: 34 }
                }
              />
            ) : null}
            <span
              className={cn(
                "relative",
                selected ? "text-text" : "text-text-secondary",
              )}
            >
              {option.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
