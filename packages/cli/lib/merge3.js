/* A line-based three-way merge (diff3) for `editora update`: the file as it was copied (base), as it is now (yours),
 * and as copying again would write it (upstream). Where only one side changed a stretch of lines, that side wins;
 * where both changed it differently, the stretch becomes a conflict with git-style markers.
 */

/** For each line of `a`, the index of the line of `b` it is matched with in a longest common subsequence, or -1. */
function matches(a, b) {
  const n = a.length;
  const m = b.length;
  const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const result = new Array(n).fill(-1);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      result[i] = j;
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return result;
}

const same = (x, y) => x.length === y.length && x.every((line, index) => line === y[index]);

/**
 * Merges. Returns { text, conflicts } where conflicts is the number of conflict blocks in text.
 * Labels name the sides in the markers.
 */
function merge3(base, yours, upstream, labels = {}) {
  const b = base.split("\n");
  const o = yours.split("\n");
  const t = upstream.split("\n");
  const mo = matches(b, o);
  const mt = matches(b, t);
  const out = [];
  let conflicts = 0;
  const names = { yours: "yours", base: "as copied", upstream: "upstream", ...labels };

  const resolve = (B, O, T) => {
    if (same(O, T)) out.push(...O);
    else if (same(B, O)) out.push(...T);
    else if (same(B, T)) out.push(...O);
    else {
      conflicts += 1;
      out.push(`<<<<<<< ${names.yours}`, ...O, `||||||| ${names.base}`, ...B, "=======", ...T, `>>>>>>> ${names.upstream}`);
    }
  };

  let bi = 0;
  let oi = 0;
  let ti = 0;
  for (let i = 0; i < b.length; i += 1) {
    // A line both sides kept, after everything before it on both sides: a point where the three agree.
    if (mo[i] < oi || mt[i] < ti) continue;
    resolve(b.slice(bi, i), o.slice(oi, mo[i]), t.slice(ti, mt[i]));
    out.push(b[i]);
    bi = i + 1;
    oi = mo[i] + 1;
    ti = mt[i] + 1;
  }
  resolve(b.slice(bi), o.slice(oi), t.slice(ti));
  return { text: out.join("\n"), conflicts };
}

module.exports = { merge3 };
