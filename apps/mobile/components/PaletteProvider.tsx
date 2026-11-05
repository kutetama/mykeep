import { useMemo } from "react";
import type { ReactNode } from "react";
import { View } from "react-native";
import { vars } from "nativewind";
import { useColorScheme } from "@/lib/useColorScheme";
import { paletteVariables } from "@/theme/palettes";

export default function PaletteProvider({ children }: { children: ReactNode }) {
  const { colors } = useColorScheme();
  const variables = useMemo(() => vars(paletteVariables(colors)), [colors]);
  // React context also reaches native modal and navigation portal children.
  return (
    <View
      className="flex-1"
      style={[variables, { backgroundColor: colors.background }]}
    >
      {children}
    </View>
  );
}
