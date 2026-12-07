import { redirect } from "next/navigation";

// La fiche d'un site s'ouvre sur « Lots & avancement ».
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/sites/${(await params).id}/travaux`);
}
