import { setRequestLocale } from "next-intl/server";
import { LegalPage, legalMetadata } from "@/lib/legal";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props) {
  return legalMetadata("nutzungsbedingungen", (await params).locale);
}

export default async function Page({ params }: Props) {
  setRequestLocale((await params).locale);
  return <LegalPage name="nutzungsbedingungen" />;
}
