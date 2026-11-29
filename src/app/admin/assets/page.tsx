import { redirect } from 'next/navigation';

export default function AdminAssetsRedirect() {
  redirect('/admin/seasons#biblioteka-slika');
}
