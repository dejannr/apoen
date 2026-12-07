import DayPackageEditor from '@/components/admin/day-package-editor';
import DailyMapSetEditor from '@/components/admin/daily-map-set-editor';

export default async function AdminSetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <><DayPackageEditor initialSetId={id} /><main><DailyMapSetEditor setId={id} /></main></>;
}
