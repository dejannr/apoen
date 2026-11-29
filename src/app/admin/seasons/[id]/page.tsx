import AdminSeasonEditor from '@/components/admin/admin-season-editor';

export default async function AdminSeasonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminSeasonEditor seasonId={id} />;
}
