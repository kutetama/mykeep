import { PERSONAL_BRAND } from "@karakeep/shared/brand";

export default function KarakeepLogo({ height }: { height: number }) {
  return (
    <span className="flex items-center gap-3" aria-label={PERSONAL_BRAND.name}>
      <svg
        viewBox="0 0 256 256"
        height={height}
        width={height}
        aria-hidden="true"
      >
        <path
          d="M48 52a16 16 0 0 1 16-16h64v176l-40-24-40 24Z"
          fill="#16736B"
        />
        <path
          d="M144 72h32a32 32 0 0 1 32 32v108l-32-20-32 20Z"
          className="fill-foreground"
        />
        <circle cx="184" cy="44" r="16" fill="#16736B" />
      </svg>
      <span
        className="font-semibold tracking-tight"
        style={{ fontSize: Math.max(22, height * 0.5) }}
      >
        {PERSONAL_BRAND.name}
      </span>
    </span>
  );
}
