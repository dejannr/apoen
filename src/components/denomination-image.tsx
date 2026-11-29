import Image from 'next/image';
import { DENOMINATION_IMAGE_PATHS } from '@/domain/denominations';

export default function DenominationImage({
  amount,
  alt,
  className,
  sizes,
}: {
  amount: number;
  alt?: string;
  className?: string;
  sizes?: string;
}) {
  const src = DENOMINATION_IMAGE_PATHS[amount];
  if (!src) return null;

  const label = new Intl.NumberFormat('sr-Latn-RS').format(amount);
  return <Image
    src={src}
    alt={alt ?? `Virtuelna novčanica od ${label} RSD`}
    className={className}
    width={1848}
    height={851}
    sizes={sizes}
  />;
}
