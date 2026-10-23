import { useLocalSearchParams } from "expo-router";
import CaptureForm from "@/components/CaptureForm";
export default function NewBookmark() {
  const { url } = useLocalSearchParams<{ url?: string }>();
  return <CaptureForm initialUrl={url ?? ""} />;
}
