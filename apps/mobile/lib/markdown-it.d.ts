declare module "markdown-it" {
  export interface InlineState {
    src: string;
    pos: number;
  }
  export default class MarkdownIt {
    constructor(options?: { html?: boolean; linkify?: boolean });
    linkify: {
      set(options: { fuzzyLink?: boolean; fuzzyEmail?: boolean }): void;
    };
    inline: {
      ruler: {
        at(
          name: string,
          rule: (state: InlineState, silent: boolean) => boolean,
        ): void;
      };
      parse(
        source: string,
        md: MarkdownIt,
        env: object,
        tokens: unknown[],
      ): void;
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
declare module "markdown-it/lib/rules_inline/image" {
  import type { InlineState } from "markdown-it";
  export default function image(state: InlineState, silent: boolean): boolean;
}
