import { redirect } from "next/navigation";

// Old address of a receipt (/recu/8). The receipt itself lives at /recu?id=8: a page whose address holds a
// variable part loads its script from a URL with square brackets, which some networks in front of the site mishandle.
export default async function OldReceipt({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ print?: string }> }) {
  const id = (await params).id, print = (await searchParams).print === "1";
  redirect(`/recu?id=${encodeURIComponent(id)}${print ? "&print=1" : ""}`);
}
