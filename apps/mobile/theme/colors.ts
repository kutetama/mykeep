const SYSTEM_COLORS = {
  white: "rgb(255, 255, 255)",
  black: "rgb(0, 0, 0)",
  light: {
    grey6: "rgb(239, 241, 237)",
    grey5: "rgb(222, 227, 222)",
    grey4: "rgb(210, 210, 215)",
    grey3: "rgb(199, 199, 204)",
    grey2: "rgb(176, 176, 181)",
    grey: "rgb(153, 153, 158)",
    background: "rgb(249, 249, 246)",
    foreground: "rgb(37, 44, 42)",
    root: "rgb(249, 249, 246)",
    card: "rgb(255, 255, 255)",
    destructive: "rgb(172, 46, 37)",
    primary: "rgb(38, 105, 96)",
  },
  dark: {
    grey6: "rgb(39, 47, 43)",
    grey5: "rgb(54, 65, 59)",
    grey4: "rgb(51, 51, 51)",
    grey3: "rgb(70, 70, 70)",
    grey2: "rgb(99, 99, 99)",
    grey: "rgb(158, 158, 158)",
    background: "rgb(24, 28, 27)",
    foreground: "rgb(233, 236, 233)",
    root: "rgb(24, 28, 27)",
    card: "rgb(31, 36, 34)",
    destructive: "rgb(255, 155, 144)",
    primary: "rgb(119, 187, 172)",
  },
} as const;

const COLORS = SYSTEM_COLORS;

export { COLORS };
