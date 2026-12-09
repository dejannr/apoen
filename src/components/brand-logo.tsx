import Image from 'next/image';

export default function BrandLogo({ className = '' }: { className?: string }) {
  return <span className={`brand-logo ${className}`.trim()} aria-hidden="true">
    <Image className="brand-logo-light" src="/images/branding/teritorija-logo-black.png" alt="" width={1965} height={343} sizes="(max-width: 560px) 170px, 210px" />
    <Image className="brand-logo-dark" src="/images/branding/teritorija-logo-white.png" alt="" width={1965} height={343} sizes="(max-width: 560px) 170px, 210px" />
  </span>;
}
