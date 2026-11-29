'use client';
import { signOut } from 'next-auth/react';
import { LogOut01 } from '@untitledui/icons';

export default function SignOut() {
  return <button className="signout" onClick={() => signOut({ callbackUrl: '/' })}><LogOut01 className="ui-icon" aria-hidden="true" />Odjava</button>;
}
