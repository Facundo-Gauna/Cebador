import { AssignmentDetail } from "@/components/admin/assignment-detail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AssignmentDetail id={id} />;
}
