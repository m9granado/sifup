import { notFound, redirect } from "next/navigation";
import { getMatchShortList } from "@/lib/repository";

function dateCodes(date: string) {
  const [month, day] = date.slice(5).split("-");
  return [
    `${month}${day}`,
    `${Number(month)}${day}`,
    `${Number(month)}${Number(day)}`,
  ];
}

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const sorted = await getMatchShortList();
  const numericIndex = Number(code);
  const match =
    sorted.find((item) => dateCodes(item.date).includes(code)) ??
    (Number.isInteger(numericIndex) && numericIndex > 0 ? sorted[numericIndex - 1] : undefined);

  if (!match) notFound();
  redirect(`/matches/${match.id}`);
}
