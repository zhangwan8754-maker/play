/** 逐字稿导出：SRT（双语）与纯文本。 */

function stamp(sec) {
  const total = Math.max(0, sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = Math.floor(total % 60);
  const ms = Math.round((total - Math.floor(total)) * 1000);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`;
}

function clock(sec) {
  const total = Math.max(0, Math.floor(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

export function toSrt(lines, offset = 0) {
  const usable = lines.filter((l) => l.en || l.zh);
  return (
    usable
      .map((l, i) => {
        const body = [l.zh, l.en].filter(Boolean).join('\n');
        return `${i + 1}\n${stamp(l.t0 + offset)} --> ${stamp(l.t1 + offset)}\n${body}\n`;
      })
      .join('\n') + '\n'
  );
}

export function toBilingualText(lines, offset = 0) {
  return lines
    .filter((l) => l.en || l.zh)
    .map((l) => `[${clock(l.t0 + offset)}]\n${l.zh || ''}\n${l.en || ''}`)
    .join('\n\n');
}

export function download(filename, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
