import React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { CheckCircle2, Circle } from "lucide-react";
import { MOTION_DURATION, MOTION_EASE } from "@/lib/motion";

interface OptionButtonProps {
  label: string;
  value?: string;
  selected: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
}

export const OptionButton: React.FC<OptionButtonProps> = ({
  label,
  selected,
  onClick,
  icon,
}) => {
  const shouldReduceMotion = Boolean(useReducedMotion());

  return (
    <button
      type="button"
      onClick={onClick}
      className={`forge-press active:scale-[0.97] motion-reduce:transition-none group w-full min-h-[4rem] sm:min-h-[4.5rem] px-5 sm:px-6 border rounded-2xl flex items-center gap-4 text-left transition-[color,background-color,border-color,transform] duration-150 [transition-timing-function:ease] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected
          ? "border-primary bg-primary/10 text-primary ring-1 ring-primary"
          : "border-input bg-card text-foreground hover:border-primary/60 hover:bg-secondary/40 pointer-events-auto"
        }`}
    >
      <div className="shrink-0 flex items-center justify-center">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={selected ? "checked" : "unchecked"}
            initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.95 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }
            }
            className="flex items-center justify-center"
          >
            {selected ? (
              <CheckCircle2 className="w-6 h-6 sm:w-7 sm:h-7 text-primary" aria-hidden="true" />
            ) : (
              <Circle className="w-6 h-6 sm:w-7 sm:h-7 text-muted-foreground/60 group-hover:text-primary/70 transition-colors duration-150 [transition-timing-function:ease] motion-reduce:transition-none" aria-hidden="true" />
            )}
          </motion.span>
        </AnimatePresence>
      </div>

      {icon && (
        <span className="text-2xl sm:text-3xl flex-shrink-0 drop-shadow-sm">
          {icon}
        </span>
      )}
      <span className={`truncate flex-1 text-base sm:text-lg ${selected ? 'font-semibold' : 'font-medium'}`}>
        {label}
      </span>
    </button>
  );
};
