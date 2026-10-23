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
    foreground: "rgb(0, 0, 0)",
    root: "rgb(247, 248, 244)",
    card: "rgb(247, 248, 244)",
    destructive: "rgb(255, 56, 43)",
    primary: "rgb(22, 115, 107)",
  },
  dark: {
    grey6: "rgb(21, 21, 24)",
    grey5: "rgb(40, 40, 40)",
    grey4: "rgb(51, 51, 51)",
    grey3: "rgb(70, 70, 70)",
    grey2: "rgb(99, 99, 99)",
    grey: "rgb(158, 158, 158)",
    background: "rgb(0, 0, 0)",
    foreground: "rgb(255, 255, 255)",
    root: "rgb(0, 0, 0)",
    card: "rgb(0, 0, 0)",
    destructive: "rgb(254, 67, 54)",
    primary: "rgb(87, 197, 181)",
  },
} as const;

const COLORS = SYSTEM_COLORS;

export { COLORS };
