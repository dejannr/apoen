import type { ComponentProps, ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from '@untitledui/icons';

type Props = ComponentProps<typeof Link> & {
  direction?: 'back' | 'forward';
  children: ReactNode;
};

export default function IconLink({ direction = 'back', children, className = '', ...props }: Props) {
  const Icon = direction === 'back' ? ArrowLeft : ArrowRight;
  return <Link {...props} className={`icon-link ${direction === 'forward' ? 'icon-link-end' : ''} ${className}`.trim()}>
    {direction === 'back' && <Icon className="ui-icon" aria-hidden="true" />}
    {children}
    {direction === 'forward' && <Icon className="ui-icon" aria-hidden="true" />}
  </Link>;
}
