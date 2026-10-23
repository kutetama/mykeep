import "react-native-markdown-display";

// Supported runtime props missing from the library's bundled declarations.
declare module "react-native-markdown-display" {
  interface MarkdownProps {
    allowedImageHandlers?: string[];
    defaultImageHandler?: string | null;
  }
}
