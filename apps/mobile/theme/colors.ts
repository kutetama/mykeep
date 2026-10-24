const SYSTEM_COLORS = {
  white: "rgb(255, 255, 255)",
  black: "rgb(0, 0, 0)",
  light: {
    grey6: "rgb(247, 248, 244)",
    grey5: "rgb(230, 230, 235)",
    grey4: "rgb(210, 210, 215)",
    grey3: "rgb(199, 199, 204)",
    grey2: "rgb(176, 176, 181)",
    grey: "rgb(153, 153, 158)",
    background: "rgb(247, 248, 244)",
    foreground: "rgb(23, 45, 42)",
    root: "rgb(247, 248, 244)",
    card: "rgb(255, 255, 255)",
    destructive: "rgb(172, 46, 37)",
    primary: "rgb(22, 115, 107)",
  },
  dark: {
    grey6: "rgb(31, 55, 48)",
    grey5: "rgb(58, 82, 72)",
    grey4: "rgb(51, 51, 51)",
    grey3: "rgb(70, 70, 70)",
    grey2: "rgb(99, 99, 99)",
    grey: "rgb(158, 158, 158)",
    background: "rgb(23, 45, 42)",
    foreground: "rgb(237, 244, 239)",
    root: "rgb(23, 45, 42)",
    card: "rgb(31, 55, 48)",
    destructive: "rgb(255, 155, 144)",
    primary: "rgb(87, 197, 181)",
  },
} as const;

const COLORS = SYSTEM_COLORS;

export { COLORS };
