import type { VariantProps } from "class-variance-authority";
import * as React from "react";
import {
  Platform,
  Pressable,
  PressableProps,
  View,
  ViewStyle,
} from "react-native";
import { TextClassContext } from "@/components/ui/Text";
import { useColorScheme } from "@/lib/useColorScheme";
import { cn } from "@/lib/utils";
import * as Slot from "@rn-primitives/slot";
import { cva } from "class-variance-authority";

const buttonVariants = cva(
  "min-w-0 max-w-full flex-row items-center justify-center gap-2",
  {
    variants: {
      variant: {
        primary: "ios:active:opacity-80 bg-primary",
        secondary: "ios:active:bg-primary/5 border border-input",
        tonal: "ios:active:bg-primary/10 bg-muted",
        plain: "ios:active:opacity-70",
        destructive:
          "ios:bg-destructive border border-destructive/5 bg-destructive/80",
      },
      size: {
        none: "",
        sm: "min-h-12 min-w-12 rounded-full px-3 py-1",
        md: "ios:py-1.5 ios:px-3.5 min-h-12 rounded-xl px-4 py-2",
        lg: "ios:py-2 min-h-14 gap-2 rounded-xl px-5 py-2.5",
        icon: "ios:rounded-lg h-12 w-12 rounded-full",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

const androidRootVariants = cva("max-w-full overflow-hidden", {
  variants: {
    size: {
      none: "",
      icon: "rounded-full",
      sm: "rounded-full",
      md: "rounded-xl",
      lg: "rounded-xl",
    },
  },
  defaultVariants: {
    size: "md",
  },
});

const buttonTextVariants = cva("min-w-0 shrink text-center font-medium", {
  variants: {
    variant: {
      primary: "text-primary-foreground",
      secondary: "ios:text-primary text-foreground",
      tonal: "ios:text-primary text-foreground",
      plain: "text-foreground",
      destructive: "text-destructive-foreground",
    },
    size: {
      none: "",
      icon: "",
      sm: "text-[15px] leading-5",
      md: "text-base leading-6",
      lg: "text-base leading-6",
    },
  },
  defaultVariants: {
    variant: "primary",
    size: "md",
  },
});

function convertToRGBA(rgb: string, opacity: number): string {
  const rgbValues = rgb.match(/\d+/g);
  if (!rgbValues || rgbValues.length !== 3) {
    throw new Error("Invalid RGB color format");
  }
  const red = parseInt(rgbValues[0], 10);
  const green = parseInt(rgbValues[1], 10);
  const blue = parseInt(rgbValues[2], 10);
  if (opacity < 0 || opacity > 1) {
    throw new Error("Opacity must be a number between 0 and 1");
  }
  return `rgba(${red},${green},${blue},${opacity})`;
}

// Add as class when possible: https://github.com/marklawlor/nativewind/issues/522
const BORDER_CURVE: ViewStyle = {
  borderCurve: "continuous",
};

type ButtonVariantProps = Omit<
  VariantProps<typeof buttonVariants>,
  "variant"
> & {
  variant?: Exclude<VariantProps<typeof buttonVariants>["variant"], null>;
};

interface AndroidOnlyButtonProps {
  /**
   * ANDROID ONLY: The class name of root responsible for hidding the ripple overflow.
   */
  androidRootClassName?: string;
}

type ButtonProps = PressableProps & ButtonVariantProps & AndroidOnlyButtonProps;

const Root = Platform.OS === "android" ? View : Slot.Pressable;

const Button = React.forwardRef<
  React.ElementRef<typeof Pressable>,
  ButtonProps
>(
  (
    {
      className,
      variant = "primary",
      size,
      style = BORDER_CURVE,
      androidRootClassName,
      accessibilityRole = "button",
      accessibilityState,
      disabled,
      ...props
    },
    ref,
  ) => {
    const { colors, isDarkColorScheme } = useColorScheme();
    const isDisabled = disabled ?? accessibilityState?.disabled;

    return (
      <TextClassContext.Provider value={buttonTextVariants({ variant, size })}>
        <Root
          className={Platform.select({
            ios: cn("max-w-full", androidRootClassName),
            default: androidRootVariants({
              size,
              className: androidRootClassName,
            }),
          })}
        >
          <Pressable
            className={cn(
              isDisabled && "opacity-50",
              buttonVariants({ variant, size, className }),
            )}
            ref={ref}
            style={style}
            android_ripple={{
              color: convertToRGBA(
                variant === "destructive"
                  ? colors.destructive
                  : variant === "primary"
                    ? colors.primaryForeground
                    : colors.primary,
                isDarkColorScheme ? 0.2 : 0.12,
              ),
              borderless: false,
            }}
            accessibilityRole={accessibilityRole}
            accessibilityState={{ ...accessibilityState, disabled: isDisabled }}
            disabled={isDisabled}
            {...props}
          />
        </Root>
      </TextClassContext.Provider>
    );
  },
);

Button.displayName = "Button";

export { Button, buttonTextVariants, buttonVariants };
export type { ButtonProps };
