import Link from "next/link";
import { getTranslations } from "next-intl/server";

export default async function NotFound() {
  const t = await getTranslations("err");
  return (
    <div className="card mx-auto mt-10 max-w-md p-6 text-center">
      <h1 className="text-lg font-bold">{t("notFoundTitle")}</h1>
      <p className="mt-1.5 text-sm text-muted">{t("notFoundText")}</p>
      <Link href="/" className="btn btn-primary mt-4 w-full">{t("home")}</Link>
    </div>
  );
}
