declare module "markdown-it" {
  export default class MarkdownIt {
    constructor(options?: { html?: boolean; linkify?: boolean });
    linkify: {
      set(options: { fuzzyLink?: boolean; fuzzyEmail?: boolean }): void;
    };
    render(markdown: string): string;
    parse(
      markdown: string,
      env: object,
    ): {
      type: string;
      map: [number, number] | null;
    }[];
  }
}
