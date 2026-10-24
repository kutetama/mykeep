declare module "markdown-it" {
  export default class MarkdownIt {
    constructor(options?: { html?: boolean });
    render(markdown: string): string;
  }
}
