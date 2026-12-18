import { notFound } from "next/navigation";
import Review from "../../review";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (process.env.NEXT_PUBLIC_KB_REVIEW !== "1") notFound();
  return <Review settings id={(await params).id} />;
}
