import { View } from "react-native";
import { Check } from "lucide-react-native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useColorScheme } from "@/lib/useColorScheme";
import { getPalette, PALETTE_OPTIONS } from "@/theme/palettes";
import type { PaletteId } from "@/theme/palettes";

export default function PalettePicker({
  value,
  onChange,
}: {
  value: PaletteId;
  onChange: (id: PaletteId) => void;
}) {
  const { colorScheme, colors } = useColorScheme();
  return (
    <View className="gap-2">
      <Text className="font-semibold">컬러셋</Text>
      <Text variant="footnote" color="tertiary">
        선택하면 바로 적용됩니다. 밝게·어둡게 모두 사용할 수 있습니다.
      </Text>
      {PALETTE_OPTIONS.map(({ id, label, description }) => {
        const selected = value === id;
        const sample = getPalette(id)[colorScheme];
        return (
          <Button
            key={id}
            variant={selected ? "tonal" : "plain"}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityHint={description}
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(id)}
            className="justify-start gap-3"
          >
            <View
              accessible={false}
              className="h-10 w-12 flex-row overflow-hidden rounded-lg border"
              style={{ borderColor: sample.input }}
            >
              <View
                className="flex-1"
                style={{ backgroundColor: sample.background }}
              />
              <View
                className="flex-1"
                style={{ backgroundColor: sample.primary }}
              />
              <View
                className="flex-1"
                style={{ backgroundColor: sample.foreground }}
              />
            </View>
            <View className="min-w-0 flex-1">
              <Text className="text-left">{label}</Text>
              <Text
                variant="footnote"
                className="text-left text-[13px] font-normal leading-5 text-muted-foreground"
              >
                {description}
              </Text>
            </View>
            {selected && <Check size={20} color={colors.primary} />}
          </Button>
        );
      })}
    </View>
  );
}
