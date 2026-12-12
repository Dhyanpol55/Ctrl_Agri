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
    size === 'desktop'
      ? 'w-10 h-10 rounded-xl'
      : size === 'compact'
        ? 'w-8 h-8 rounded-xl'
        : 'w-8 h-8 rounded-xl';
  const iconSize =
    size === 'desktop' ? 'w-5 h-5' : size === 'compact' ? 'w-4 h-4' : 'w-[17px] h-[17px]';
  const textSize =
    size === 'desktop'
      ? 'text-[18px] tracking-[-0.025em]'
      : size === 'compact'
        ? 'text-[15.5px] tracking-[-0.02em]'
        : 'text-[16px] tracking-[-0.02em]';

  return (
    <motion.span
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      whileHover="hovered"
      whileTap={{ scale: 0.96 }}
      className="inline-flex items-center gap-2 shrink-0 select-none overflow-visible"
    >
      <motion.span
        variants={{
          hovered: { scale: 1.1, rotate: 6 },
        }}
        transition={{ type: 'spring', stiffness: 380, damping: 18 }}
        className={`relative ${emblemBoxSize} bg-gradient-to-br from-[#143626] via-[#1E4D36] to-[#2D6A4F] text-[#EBF2E8] flex items-center justify-center shrink-0 shadow-[0_2px_8px_rgba(20,54,38,0.24)]`}
      >
        {/* Outer expanding botanical halo ring 1 */}
        <motion.span
          aria-hidden="true"
          animate={{ scale: [0.95, 1.48, 0.95], opacity: [0.7, 0, 0.7] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute inset-0 rounded-[inherit] border-2 border-[#40916C]/70 pointer-events-none"
        />
        {/* Outer expanding botanical halo ring 2 */}
        <motion.span
          aria-hidden="true"
          animate={{ scale: [1, 1.68, 1], opacity: [0, 0.45, 0] }}
          transition={{ duration: 2.4, delay: 0.65, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute inset-0 rounded-[inherit] border border-[#74C69D]/65 pointer-events-none"
        />
        {/* Inner botanical glow */}
        <motion.span
          aria-hidden="true"
          animate={{ opacity: [0.2, 0.65, 0.2] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute inset-0 rounded-[inherit] bg-[radial-gradient(circle_at_30%_25%,rgba(149,213,178,0.45),transparent_70%)] pointer-events-none"
        />
        <motion.span
          aria-hidden="true"
          initial={{ scale: 0.65, rotate: -14, opacity: 0 }}
          animate={{
            scale: [1, 1.13, 1],
            rotate: [-6, 6, -6],
            y: [0, -1.2, 0],
            opacity: 1,
          }}
          variants={{
            hovered: { rotate: [0, -12, 10, 0], scale: 1.18 },
          }}
          transition={{
            opacity: { duration: 0.25 },
            scale: { duration: 2.8, repeat: Infinity, ease: 'easeInOut' },
            rotate: { duration: 2.8, repeat: Infinity, ease: 'easeInOut' },
            y: { duration: 2.8, repeat: Infinity, ease: 'easeInOut' },
          }}
          className="relative z-10 inline-flex items-center justify-center"
        >
          <Sprout className={iconSize} strokeWidth={2.2} />
        </motion.span>
      </motion.span>

      {!collapsed && (
        <span
          className={`relative inline-flex items-baseline font-display font-bold whitespace-nowrap shrink-0 leading-none overflow-hidden py-1 ${textSize}`}
        >
          <span className="text-[#14241C]">{primaryWord}</span>
          {accentWord ? (
            <motion.span
              initial={{ opacity: 0, x: -4 }}
              animate={{
                opacity: 1,
                x: 0,
                y: [0, -1.2, 0],
                scale: [1, 1.06, 1],
              }}
              transition={{
                opacity: { delay: 0.08, duration: 0.28 },
                x: { delay: 0.08, duration: 0.28 },
                y: { duration: 2.8, repeat: Infinity, ease: 'easeInOut' },
                scale: { duration: 2.8, repeat: Infinity, ease: 'easeInOut' },
              }}
              className="ml-1 font-extrabold bg-gradient-to-r from-[#1B4332] via-[#2D6A4F] to-[#40916C] bg-clip-text text-transparent"
            >
              {accentWord}
            </motion.span>
          ) : null}
          <span
            aria-hidden="true"
            className="bloom-brand-sheen pointer-events-none absolute inset-y-0 left-0 w-14"
          />
        </span>
      )}
    </motion.span>
  );
};

