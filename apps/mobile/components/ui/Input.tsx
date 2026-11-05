import type { TextInputProps } from "react-native";
import { forwardRef } from "react";
import { ActivityIndicator, TextInput, View } from "react-native";
import { Text } from "@/components/ui/Text";
import { cn } from "@/lib/utils";
import { useReaderFontStatus } from "@/lib/readerFontContext";
import { resolveUiFontFamily } from "@/lib/readerFonts";
import { useColorScheme } from "@/lib/useColorScheme";

export interface InputProps extends TextInputProps {
  label?: string;
  labelClasses?: string;
  inputClasses?: string;
  loading?: boolean;
}

export const Input = forwardRef<TextInput, InputProps>(
  (
    {
      className,
      label,
      labelClasses,
      inputClasses,
      loading,
      accessibilityLabel,
      ...props
    },
    ref,
  ) => {
    const { loaded } = useReaderFontStatus();
    const { colors } = useColorScheme();
    const fontFamily = resolveUiFontFamily("400", loaded);
    return (
      <View className={cn("flex flex-col gap-1.5", className)}>
        {label && (
          <Text className={cn("text-base", labelClasses)}>{label}</Text>
        )}
        <TextInput
          ref={ref}
          accessibilityLabel={accessibilityLabel ?? label}
          selectionColor={colors.primary}
          cursorColor={colors.primary}
          className={cn(
            "flex min-h-12 w-full min-w-0 flex-row items-center bg-card text-base leading-6 text-foreground",
            "rounded-xl border border-input px-4 py-3 placeholder:text-muted-foreground",
            inputClasses,
          )}
          {...props}
          style={[fontFamily ? { fontFamily } : undefined, props.style]}
        />
        {loading && (
          <ActivityIndicator className="absolute bottom-0 right-0 p-2" />
        )}
      </View>
    );
  },
);
