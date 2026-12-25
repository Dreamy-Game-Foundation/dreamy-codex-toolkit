/**
 * Minimal, dependency-free YAML frontmatter parser for Agent Skills & Rules.
 * Supports single-line scalars, quoted strings, YAML block scalars (>, >-, |, |-),
 * inline JSON arrays/objects (e.g. requires.packages: ["com.dreamy.core"]),
 * and YAML block sequences (- item).
 */
export function parseFrontmatter(text) {
  const match = String(text ?? "").match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return null;

  const raw = match[1];
  const body = String(text).slice(match[0].length);
  const lines = raw.split(/\r?\n/);
  const data = {};

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || /^\s*#/.test(line)) {
      i += 1;
      continue;
    }

    const keyMatch = line.match(/^([A-Za-z0-9_.-]+):\s*(.*)$/);
    if (!keyMatch) {
      i += 1;
      continue;
    }

    const key = keyMatch[1];
    const rest = keyMatch[2].trim();

    // Block scalar: >, >-, |, |-
    if (/^[>|][+-]?$/.test(rest)) {
      const folded = rest.startsWith(">");
      const stripTrailing = rest.endsWith("-");
      const blockLines = [];
      i += 1;
      let baseIndent = null;
      while (i < lines.length) {
        const nextLine = lines[i];
        if (!nextLine.trim()) {
          blockLines.push("");
          i += 1;
          continue;
        }
        const indentMatch = nextLine.match(/^(\s+)/);
        if (!indentMatch) break;
        const indent = indentMatch[1].length;
        if (baseIndent === null) baseIndent = indent;
        if (indent < baseIndent) break;
        blockLines.push(nextLine.slice(baseIndent));
        i += 1;
      }
      let value;
      if (folded) {
        const paragraphs = [];
        let current = [];
        for (const bl of blockLines) {
          if (bl === "") {
            if (current.length) {
              paragraphs.push(current.join(" "));
              current = [];
            }
          } else {
            current.push(bl.trim());
          }
        }
        if (current.length) paragraphs.push(current.join(" "));
        value = paragraphs.join("\n");
      } else {
        value = blockLines.join("\n");
      }
      if (stripTrailing) value = value.replace(/\n+$/, "");
      data[key] = value.trim();
      continue;
    }

    // Empty value: may precede a YAML block sequence (- item) or nested map
    if (rest === "") {
      const items = [];
      let j = i + 1;
      while (j < lines.length) {
        const nextLine = lines[j];
        if (!nextLine.trim() || /^\s*#/.test(nextLine)) {
          j += 1;
          continue;
        }
        const itemMatch = nextLine.match(/^\s+-\s+(.+)$/);
        if (itemMatch) {
          items.push(parseScalar(itemMatch[1].trim()));
          j += 1;
          continue;
        }
        if (/^\s+/.test(nextLine)) {
          j += 1;
          continue;
        }
        break;
      }
      data[key] = items.length > 0 ? items : "";
      i = j;
      continue;
    }

    data[key] = parseScalar(rest);
    i += 1;
  }

  return { raw, data, body };
}

function parseScalar(raw) {
  if ((raw.startsWith("[") && raw.endsWith("]")) || (raw.startsWith("{") && raw.endsWith("}"))) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    if (raw.startsWith('"')) {
      try {
        return JSON.parse(raw);
      } catch {
        return raw.slice(1, -1);
      }
    }
    return raw.slice(1, -1).replaceAll("''", "'");
  }
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw === "null") return null;
  return raw;
}
