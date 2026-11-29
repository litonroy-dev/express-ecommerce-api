// Lightweight HTML sanitizer for rich-text fields (e.g. product description).
// Strips dangerous tags, event handlers, and unsafe URLs while preserving
// standard formatting tags (<p>, <br>, <strong>, <em>, <ul>, <ol>, <li>, etc.).

const DANGEROUS_TAGS_WITH_CONTENT =
  /<\s*(script|style|iframe|object|embed|svg|math|form|textarea|select|button)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;

const DANGEROUS_SELF_CLOSING_TAGS =
  /<\s*(script|style|iframe|object|embed|svg|math|form|input|meta|link|base)\b[^>]*\/?>/gi;

const EVENT_HANDLER_ATTRS =
  /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;

const UNSAFE_URL_ATTRS =
  /\s+(href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"]*"|'\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^']*'|[^\s>]*javascript:[^\s>]*)/gi;

function sanitizeHtml(input) {
  if (typeof input !== "string") return "";

  let cleaned = input
    .replace(DANGEROUS_TAGS_WITH_CONTENT, "")
    .replace(DANGEROUS_SELF_CLOSING_TAGS, "")
    .replace(EVENT_HANDLER_ATTRS, "")
    .replace(UNSAFE_URL_ATTRS, "")
    .trim();

  // Check if the HTML has any visible text content (ignoring empty tags / &nbsp;)
  const plainText = cleaned
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .trim();

  if (!plainText) return "";

  return cleaned;
}

module.exports = { sanitizeHtml };
