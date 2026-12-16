// Shared by the editor outline and the published article. A blank line
// before the label makes it the start of a Markdown paragraph.
window.orangeNumberedSections = function (rows) {
  const result = [];
  for (const row of rows) {
    const match = /^([ \t\u3000]*)([1-9]\d?)([.、．])([ \t\u3000]*)([\p{Script=Han}A-Za-z][\p{Script=Han}a-zA-Z0-9 +/（）()·&_-]{0,31})[ \t\u3000]*$/u.exec(row.line);
    if (!match) continue;
    const [, , index, dot, , title] = match;
    // "1. text" is a Markdown list item. Leave it to the list renderer.
    if (dot === '.' && /^[ \t]/.test(match[4])) continue;
    result.push({...row, index: Number(index), prefix: index + dot, title: title.trim()});
  }
  return result.every((item, i) => item.index === i + 1) ? result : [];
};
