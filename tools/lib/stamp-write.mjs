// Edits one entry of a production file, leaving every other byte as it was.

// time: formatted string, or null to remove the entry.
export function setEntry(text, numberKey, ref, time) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/(?<=\n)/);
  let inSection = false;
  let insertAfter = -1;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t.startsWith('==')) {
      inSection = t.slice(2).trim() === numberKey;
      if (inSection) insertAfter = i;
    } else if (inSection && t && !t.startsWith('%')) {
      insertAfter = i;
      if (t.split(/\s+/)[0] !== ref || /^youtube\s*:/.test(t)) continue;
      if (time === null) lines.splice(i, 1);
      else lines[i] = lines[i].replace(/^(\s*\S+\s+)\S+/, (_, head) => head + time);
      return lines.join('');
    }
  }
  if (time === null) return text;

  const entry = `${ref.padEnd(8)} ${time}`;
  if (insertAfter >= 0) {
    if (!lines[insertAfter].endsWith('\n')) lines[insertAfter] += eol;
    lines.splice(insertAfter + 1, 0, entry + eol);
    return lines.join('');
  }
  let head = text;
  if (head && !head.endsWith('\n')) head += eol;
  if (head && !/\n\r?\n$/.test(head)) head += eol;
  return `${head}== ${numberKey}${eol}${entry}${eol}`;
}
