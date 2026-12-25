/** Renders the small subset of Markdown the advisor uses, without raw HTML. */
const inline = (text) =>
  text.split(/(\*\*[^*]+\*\*)/).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part);

export function Markdown({ text }) {
  const blocks = [];
  for (const line of text.split('\n')) {
    const bullet = line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)/);
    const last = blocks.at(-1);
    if (bullet) {
      if (last?.list) last.list.push(bullet[1]);
      else blocks.push({ list: [bullet[1]] });
    } else if (line.trim()) blocks.push({ text: line.replace(/^#+\s*/, '') });
    else blocks.push({ gap: true });
  }
  return blocks.map((block, i) => {
    if (block.list) return <ul key={i}>{block.list.map((item, n) => <li key={n}>{inline(item)}</li>)}</ul>;
    return block.text ? <p key={i}>{inline(block.text)}</p> : null;
  });
}
