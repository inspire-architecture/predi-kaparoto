import { notFound } from "next/navigation";
import { config } from "@/lib/config";
import { SavedView } from "@/components/SavedView";

export default function SavedPage() {
  if (!config.catalogEnabled) notFound();
  return <SavedView />;
}
