function normalizedTitle(title: string): string {
  return title.replace(/[ \t\r\n]+/g, " ").trim();
}

function isPlainHeading(text: string): boolean {
  // Leave ambiguous inline Markdown and HTML to the renderer. A duplicate title
  // is preferable to removing text whose rendered meaning we cannot confirm.
  return !/[\\`*_[\]<>~]/.test(text) && !/&(?:#\w+|\w+);/.test(text);
}

/**
 * Hide an exactly repeated opening H1 in the reader only. Callers must keep the
 * saved body for translation, search, copying, and export.
 */
export function readerDisplayBody(body: string, title: string): string {
  const expected = normalizedTitle(title);
  if (!expected) return body;

  const opening = /^(?:[ \t]*\r?\n)*([^\r\n]+)(?:\r?\n|$)/.exec(body);
  if (!opening) return body;

  const firstLine = opening[1];
  let heading: string;
  let end = opening[0].length;
  const atx = /^ {0,3}#[ \t]+(.+)$/.exec(firstLine);
  if (atx) {
    // CommonMark closing hashes require preceding whitespace.
    heading = atx[1].replace(/[ \t]+#+[ \t]*$/, "").trim();
  } else {
    // Only support a single plain text line above a Setext H1 underline.
    // Lists, block quotes, code, and other block starters must remain intact.
    const plain = /^ {0,3}(\S.*?) *$/.exec(firstLine);
    const underline = /^ {0,3}=+[ \t]*(?:\r?\n|$)/.exec(body.slice(end));
    if (
      !plain ||
      !underline ||
      /^(?:#{1,6}(?:[ \t]|$)|>|[-+*][ \t]|\d+[.)][ \t])/.test(plain[1]) ||
      /^(?:[-*_][ \t]*){3,}$/.test(plain[1])
    ) {
      return body;
    }
    heading = plain[1];
    end += underline[0].length;
  }

  if (!isPlainHeading(heading) || normalizedTitle(heading) !== expected) {
    return body;
  }

  // Preserve all remaining bytes, including line endings and code indentation.
  const remainder = body.slice(end);
  return remainder.trim() ? remainder : body;
}
