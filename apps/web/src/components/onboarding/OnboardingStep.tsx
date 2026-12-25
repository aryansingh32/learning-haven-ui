import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { FADE_UP_PROPS, MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
import { OptionButton } from './OptionButton';

interface OnboardingStepProps {
  question: string;
  options: { label: string; value: string; icon?: string }[];
  selectedValue: string | null;
  onSelect: (value: string) => void;
}

export const OnboardingStep: React.FC<OnboardingStepProps> = ({
  question,
  options,
  selectedValue,
  onSelect,
}) => {
  const shouldReduceMotion = Boolean(useReducedMotion());

  return (
    <div className="w-full flex flex-col items-center justify-center h-full px-6 sm:px-12">
      <motion.div
        className="w-full max-w-xl mx-auto"
        initial={shouldReduceMotion ? false : FADE_UP_PROPS.initial}
        animate={FADE_UP_PROPS.animate}
        exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : FADE_UP_PROPS.exit}
        transition={
          shouldReduceMotion
            ? { duration: 0 }
            : { duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }
        }
      >
        <h2 className="text-3xl sm:text-4xl font-extrabold text-foreground tracking-tight text-center mb-10 sm:mb-12 leading-tight">
          {question}
        </h2>
        <div className="space-y-4 sm:space-y-5">
          {options.map((opt) => (
            <OptionButton
              key={opt.value}
              label={opt.label}
              selected={selectedValue === opt.value}
              onClick={() => onSelect(opt.value)}
              icon={opt.icon}
            />
          ))}
        </div>
      </motion.div>
    </div>
  );
};
