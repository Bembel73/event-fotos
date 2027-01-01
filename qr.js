/* QR-Code als SVG (Byte-Modus, Fehlerkorrektur M, Version 1 bis 6, also bis 106 Zeichen). */
function qrSvg(text) {
  const daten = [...new TextEncoder().encode(text)];
  /* Version: [Korrekturbytes je Block, Blöcke, Datenbytes je Block] */
  const STUFEN = [null, [10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27]];
  const version = STUFEN.findIndex(s => s && s[1] * s[2] >= daten.length + 2);
  if (version < 1) throw new Error('Der Link ist zu lang für den QR-Code.');
  const [ec, bloecke, jeBlock] = STUFEN[version];
  const platz = bloecke * jeBlock;

  let bits = '0100' + daten.length.toString(2).padStart(8, '0') + daten.map(b => b.toString(2).padStart(8, '0')).join('');
  bits += '0'.repeat(Math.min(4, platz * 8 - bits.length));
  bits += '0'.repeat((8 - bits.length % 8) % 8);
  const bytes = bits.match(/.{8}/g).map(b => parseInt(b, 2));
  for (let i = 0; bytes.length < platz; i++) bytes.push(i % 2 ? 0x11 : 0xec);

  /* Reed-Solomon über GF(256) */
  const mal = (a, b) => { let p = 0; for (; b; b >>= 1) { if (b & 1) p ^= a; a = a << 1 ^ (a & 128 ? 0x11d : 0); } return p; };
  let generator = [1];
  for (let i = 0, wurzel = 1; i < ec; i++, wurzel = mal(wurzel, 2)) {
    const neu = [...generator, 0];
    generator.forEach((g, j) => { neu[j + 1] ^= mal(g, wurzel); });
    generator = neu;
  }
  const teile = Array.from({ length: bloecke }, (_, i) => bytes.slice(i * jeBlock, (i + 1) * jeBlock));
  const korrektur = teile.map(teil => {
    const rest = [...teil, ...Array(ec).fill(0)];
    for (let i = 0; i < teil.length; i++) {
      const faktor = rest[i];
      if (faktor) generator.forEach((g, j) => { rest[i + j] ^= mal(g, faktor); });
    }
    return rest.slice(teil.length);
  });
  const folge = [];
  for (let i = 0; i < jeBlock; i++) for (const t of teile) folge.push(t[i]);
  for (let i = 0; i < ec; i++) for (const k of korrektur) folge.push(k[i]);

  const n = 17 + 4 * version;
  const feld = Array.from({ length: n }, () => Array(n).fill(0));
  const fest = Array.from({ length: n }, () => Array(n).fill(false));
  const setze = (x, y, w) => { if (x >= 0 && y >= 0 && x < n && y < n) { feld[y][x] = w ? 1 : 0; fest[y][x] = true; } };
  for (let i = 0; i < n; i++) { setze(6, i, i % 2 === 0); setze(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
      const d = Math.max(Math.abs(x), Math.abs(y));
      setze(cx + x, cy + y, d !== 2 && d !== 4);
    }
  }
  if (version > 1) {
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) setze(n - 7 + x, n - 7 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  }
  const format = maske => {
    let rest = maske;
    for (let i = 0; i < 10; i++) rest = rest << 1 ^ (rest >> 9) * 0x537;
    const wert = (maske << 10 | rest) ^ 0x5412;
    const bit = i => wert >> i & 1;
    for (let i = 0; i <= 5; i++) setze(8, i, bit(i));
    setze(8, 7, bit(6)); setze(8, 8, bit(7)); setze(7, 8, bit(8));
    for (let i = 9; i < 15; i++) setze(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) setze(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) setze(8, n - 15 + i, bit(i));
    setze(8, n - 8, 1);
  };
  format(0);

  let stelle = 0;
  for (let rechts = n - 1; rechts > 0; rechts -= 2) {
    if (rechts === 6) rechts = 5;
    for (let i = 0; i < n; i++) for (const x of [rechts, rechts - 1]) {
      const hoch = (rechts + 1 & 2) === 0;
      const y = hoch ? n - 1 - i : i;
      if (!fest[y][x]) { feld[y][x] = folge[stelle >> 3] >> 7 - (stelle & 7) & 1; stelle++; }
    }
  }

  const MASKEN = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3,
    (x, y) => ((x / 3 | 0) + (y / 2 | 0)) % 2, (x, y) => x * y % 2 + x * y % 3,
    (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];
  const wende = m => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fest[y][x] && MASKEN[m](x, y) === 0) feld[y][x] ^= 1; };
  /* Die Maske mit den wenigsten langen Linien und Flächen liest sich am leichtesten. */
  const strafe = () => {
    let summe = 0;
    for (const zeile of [...feld, ...feld.map((_, x) => feld.map(z => z[x]))]) {
      for (const lauf of zeile.join('').match(/0+|1+/g)) if (lauf.length >= 5) summe += lauf.length - 2;
      summe += 40 * (zeile.join('').match(/(?=10111010000|00001011101)/g) || []).length;
    }
    for (let y = 1; y < n; y++) for (let x = 1; x < n; x++) {
      if (feld[y][x] === feld[y - 1][x] && feld[y][x] === feld[y][x - 1] && feld[y][x] === feld[y - 1][x - 1]) summe += 3;
    }
    return summe;
  };
  let beste = 0;
  let wenigste = Infinity;
  for (let m = 0; m < 8; m++) {
    wende(m); format(m);
    const s = strafe();
    if (s < wenigste) { wenigste = s; beste = m; }
    wende(m);
  }
  wende(beste); format(beste);

  let pfad = '';
  feld.forEach((zeile, y) => zeile.forEach((w, x) => { if (w) pfad += `M${x + 4} ${y + 4}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges" role="img" aria-label="QR-Code zum Hochladen"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path fill="#000" d="${pfad}"/></svg>`;
}
