import React from 'react';
import { Sprout } from 'lucide-react';
import { motion } from 'motion/react';

interface BloomGuardBrandProps {
  label?: string;
  size?: 'mobile' | 'compact' | 'desktop';
  collapsed?: boolean;
}

export const BloomGuardBrand: React.FC<BloomGuardBrandProps> = ({
  label = 'BloomGuard AI',
  size = 'mobile',
  collapsed = false,
}) => {
  const parts = label.trim().split(/\s+/);
  const hasTrailingAi = parts.length > 1 && /^ai$/i.test(parts[parts.length - 1]);
  const primaryWord = hasTrailingAi ? parts.slice(0, -1).join(' ') : label;
  const accentWord = hasTrailingAi ? parts[parts.length - 1] : null;

  const emblemBoxSize =
    size === 'desktop' ? 'w-9 h-9 rounded-xl' : size === 'compact' ? 'w-7 h-7 rounded-lg' : 'w-7 h-7 rounded-xl';
  const iconSize = size === 'desktop' ? 'w-[18px] h-[18px]' : 'w-4 h-4';
  const textSize =
    size === 'desktop'
      ? 'text-[15px] tracking-[-0.02em]'
      : size === 'compact'
        ? 'text-[13px] tracking-[-0.015em]'
        : 'text-[14px] tracking-[-0.02em]';

  return (
    <motion.span
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      className="inline-flex items-center gap-1.5 shrink-0 select-none overflow-visible"
    >
      <span
        className={`relative ${emblemBoxSize} bg-gradient-to-br from-[#143626] to-[#23533B] text-[#EBF2E8] flex items-center justify-center shrink-0 shadow-[0_1px_3px_rgba(20,54,38,0.18)]`}
      >
        <motion.span
          aria-hidden="true"
          animate={{ scale: [0.92, 1.24, 0.92], opacity: [0.42, 0, 0.42] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute inset-0 rounded-[inherit] border border-[#2E5A44]/55 pointer-events-none"
        />
        <motion.span
          aria-hidden="true"
          initial={{ scale: 0.65, rotate: -14, opacity: 0 }}
          animate={{ scale: [1, 1.06, 1], rotate: [-2.5, 3, -2.5], opacity: 1 }}
          transition={{
            opacity: { duration: 0.25 },
            scale: { duration: 4.2, repeat: Infinity, ease: 'easeInOut' },
            rotate: { duration: 4.2, repeat: Infinity, ease: 'easeInOut' },
          }}
          className="inline-flex items-center justify-center"
        >
          <Sprout className={iconSize} strokeWidth={2.15} />
        </motion.span>
      </span>

      {!collapsed && (
        <span className={`relative inline-flex items-baseline font-display font-bold whitespace-nowrap shrink-0 leading-none overflow-hidden py-0.5 ${textSize}`}>
          <span className="text-[#17271E]">{primaryWord}</span>
          {accentWord ? (
            <motion.span
              initial={{ opacity: 0, x: -3 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.08, duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="ml-1 font-extrabold text-[#2E5A44]"
            >
              {accentWord}
            </motion.span>
          ) : null}
          <span
            aria-hidden="true"
            className="bloom-brand-sheen pointer-events-none absolute inset-y-0 left-0 w-10"
          />
        </span>
      )}
    </motion.span>
  );
};
