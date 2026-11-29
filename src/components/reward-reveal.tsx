'use client';
import { motion, useReducedMotion } from 'motion/react';
import { DENOMINATION_IMAGE_PATHS } from '@/domain/denominations';
import DenominationImage from '@/components/denomination-image';

export default function RewardReveal({ amount, count = 1 }: { amount: number; count?: number }) {
  const reduceMotion = useReducedMotion();
  if (amount <= 0 || !(amount in DENOMINATION_IMAGE_PATHS)) return null;
  return <div className="reward-notes">{Array.from({ length: Math.max(1, Math.min(count, 2)) }, (_, index) => <motion.div
    key={index}
    className="reward-note"
    initial={reduceMotion ? false : { opacity: 0, y: 24, rotate: index ? 3 : -3 }}
    animate={{ opacity: 1, y: 0, rotate: index ? 3 : 0 }}
    transition={{ duration: reduceMotion ? 0 : 0.35, delay: reduceMotion ? 0 : index * 0.1, ease: 'easeOut' }}
  >
    <DenominationImage amount={amount} alt={`${new Intl.NumberFormat('sr-Latn-RS').format(amount)} RSD · novčanica ${index + 1} od ${count}`} sizes="(max-width: 760px) 100vw, 360px" />
  </motion.div>)}</div>;
}
