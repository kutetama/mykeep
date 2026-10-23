import type { SvgProps } from "react-native-svg";
import Svg, { Circle, Path } from "react-native-svg";
export default function Logo(props: SvgProps) {
  return (
    <Svg viewBox="0 0 256 256" accessibilityLabel="갈피 심볼" {...props}>
      <Path d="M48 52a16 16 0 0 1 16-16h64v176l-40-24-40 24Z" fill="#16736B" />
      <Path
        d="M144 72h32a32 32 0 0 1 32 32v108l-32-20-32 20Z"
        fill={props.fill ?? "#172D2A"}
      />
      <Circle cx="184" cy="44" r="16" fill="#16736B" />
    </Svg>
  );
}
