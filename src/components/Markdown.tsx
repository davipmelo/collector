import { Fragment, type ReactNode } from "react";

// Just enough Markdown for the release notes (CHANGELOG.md): headings, bullet lists (nested by
// indentation), paragraphs, **bold**, *italic* and `code`. Links show as their text.

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|`([^`]+)`|\*([^*]+)\*|\[([^\]]+)\]\([^)]*\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) out.push(<b key={k++}>{inline(m[1])}</b>);
    else if (m[2] !== undefined) out.push(<code key={k++}>{m[2]}</code>);
    else if (m[3] !== undefined) out.push(<i key={k++}>{m[3]}</i>);
    else out.push(m[4]);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

interface ListItem {
  text: string;
  children: ListItem[];
}

export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.replace(/\r/g, "").split("\n");
  let para: string[] = [];
  let list: { indent: number; item: ListItem }[] | null = null;
  let roots: ListItem[] = [];
  let k = 0;

  const flushPara = () => {
    if (para.length) blocks.push(<p key={k++}>{inline(para.join(" "))}</p>);
    para = [];
  };
  const renderList = (items: ListItem[]): ReactNode => (
    <ul>
      {items.map((it, i) => (
        <li key={i}>
          {inline(it.text)}
          {it.children.length > 0 && renderList(it.children)}
        </li>
      ))}
    </ul>
  );
  const flushList = () => {
    if (list) blocks.push(<Fragment key={k++}>{renderList(roots)}</Fragment>);
    list = null;
    roots = [];
  };

  for (const line of lines) {
    const bullet = /^(\s*)[-*]\s+(.*)$/.exec(line);
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (bullet) {
      flushPara();
      const indent = bullet[1].length;
      const item: ListItem = { text: bullet[2], children: [] };
      if (!list) list = [];
      while (list.length && list[list.length - 1].indent >= indent) list.pop();
      if (list.length) list[list.length - 1].item.children.push(item);
      else roots.push(item);
      list.push({ indent, item });
    } else if (heading) {
      flushPara();
      flushList();
      blocks.push(<h4 key={k++}>{inline(heading[2])}</h4>);
    } else if (!line.trim()) {
      flushPara();
      flushList();
    } else if (list && /^\s+\S/.test(line)) {
      // A bullet continued on the next line.
      const top = (list as { item: ListItem }[])[(list as unknown[]).length - 1].item;
      top.text += " " + line.trim();
    } else {
      flushList();
      para.push(line.trim());
    }
  }
  flushPara();
  flushList();
  return <div className="md">{blocks}</div>;
}

/**
 * Release notes hold English first, then Portuguese after a `<!-- pt-BR -->` line (the
 * "**Em português**" line right after it is only for the GitHub page). Gives the part for `lang`.
 */
export function notesFor(body: string, lang: "en" | "pt"): string {
  const [en, pt] = body.split(/^\s*<!--\s*pt-BR\s*-->\s*$/m);
  if (lang === "pt" && pt?.trim()) return pt.replace(/^\s*\*\*Em português\*\*\s*$/m, "").trim();
  // A "---" line separates the two languages on the GitHub page.
  return en.trim().replace(/\n?-{3,}$/, "").trim();
}
