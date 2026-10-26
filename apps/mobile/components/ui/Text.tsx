import * as React from "react";
import { Text as RNText, StyleSheet } from "react-native";
import { useReaderFontStatus } from "@/lib/readerFontContext";
import { resolveUiFontFamily } from "@/lib/readerFonts";
import { cn } from "@/lib/utils";
import { cva, VariantProps } from "class-variance-authority";

const textVariants = cva("text-foreground", {
  variants: {
    variant: {
      largeTitle: "text-4xl",
      title1: "text-2xl font-semibold leading-8",
      title2: "text-[22px] leading-7",
      title3: "text-xl",
      heading: "text-[17px] font-semibold leading-6",
      body: "text-[17px] leading-6",
      callout: "text-base leading-6",
      subhead: "text-[15px] leading-6",
      footnote: "text-[13px] leading-5",
      caption1: "text-xs leading-[18px]",
      caption2: "text-[11px] leading-4",
    },
    color: {
      primary: "",
      secondary: "text-secondary-foreground/90",
      tertiary: "text-muted-foreground",
      quarternary: "text-muted-foreground/50",
    },
  },
  defaultVariants: {
    variant: "body",
    color: "primary",
  },
});

const TextClassContext = React.createContext<string | undefined>(undefined);

function Text({
  className,
  variant,
  color,
  style,
  ...props
}: React.ComponentPropsWithoutRef<typeof RNText> &
  VariantProps<typeof textVariants>) {
  const textClassName = React.useContext(TextClassContext);
  const { loaded } = useReaderFontStatus();
  const classes = cn(
    textVariants({ variant, color }),
    textClassName,
    className,
  );
  const explicit = StyleSheet.flatten(style);
  const weight =
    explicit?.fontWeight ??
    (/(?:^|\s)font-(?:bold|semibold)(?:\s|$)/.test(classes)
      ? "600"
      : /(?:^|\s)font-medium(?:\s|$)/.test(classes)
        ? "500"
        : "400");
  const family =
    !(
      explicit && Object.prototype.hasOwnProperty.call(explicit, "fontFamily")
    ) && !/(?:^|\s)font-(?:mono|serif|sans)(?:\s|$)/.test(classes)
      ? resolveUiFontFamily(weight, loaded)
      : undefined;
  return (
    <RNText
      className={classes}
      style={[
        style,
        family ? { fontFamily: family, fontWeight: "normal" } : undefined,
      ]}
      {...props}
    />
  );
}

export { Text, TextClassContext, textVariants };
