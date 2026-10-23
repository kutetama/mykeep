export default function BookmarkFormattedCreatedAt(prop: { createdAt: Date }) {
  return new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    timeZone: "Asia/Seoul",
    ...(prop.createdAt.getFullYear() !== new Date().getFullYear()
      ? { year: "numeric" as const }
      : {}),
  }).format(prop.createdAt);
}
