import { Redirect, useLocalSearchParams } from "expo-router";
export default function Sharing() {
  const { invalid } = useLocalSearchParams<{ invalid?: string }>();
  return (
    <Redirect
      href={{ pathname: "/local/capture", params: { shared: "1", invalid } }}
    />
  );
}
