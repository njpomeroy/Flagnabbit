/** Paper cutouts: flat printed pictures on cardboard that flip over to turn around. */
import * as T from 'three';
import { BONE, GOLD, INK } from '../kit';
import type { Figure, Look } from './look';

const tone = (c: string, k: number) => '#' + (k < 0 ? new T.Color(c).multiplyScalar(1 + k) : new T.Color(c).lerp(new T.Color('#ffffff'), k)).getHexString();

/** Pictures are drawn on a sheet 200 wide and 270 high, feet at 254, looking to the right. */
const W = 200, H = 270, SCALE = 2;
class Pen {
  constructor(public g: CanvasRenderingContext2D) { g.lineCap = g.lineJoin = 'round'; }
  private fill(color: string, p: Path2D, shade: number) {
    const { g } = this;
    if (!shade) { g.fillStyle = color; g.fill(p); return; }
    // A second ink, printed a little off to one side.
    g.fillStyle = tone(color, -0.24);
    g.fill(p);
    g.save(); g.clip(p); g.translate(shade, -shade * 0.6); g.fillStyle = color; g.fill(p); g.restore();
  }
  /** Any outline, written the way SVG writes it. */
  cut(color: string, d: string, shade = 7) { this.fill(color, new Path2D(d), shade); return this; }
  dot(color: string, x: number, y: number, rx: number, ry = rx, turn = 0, shade = 0) { const p = new Path2D(); p.ellipse(x, y, rx, ry, turn, 0, 7); this.fill(color, p, shade); return this; }
  line(color: string, width: number, d: string) { const { g } = this; g.strokeStyle = color; g.lineWidth = width; g.stroke(new Path2D(d)); return this; }
  block(color: string, x: number, y: number, w: number, h: number, r = 3, turn = 0) { const { g } = this; g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(turn); g.fillStyle = color; g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, r); g.fill(); g.restore(); return this; }
  /** Two eyes, a nose and a mouth, all a bit to the right because that is where everybody looks. */
  face(x: number, y: number, o: { gap?: number; size?: number; brow?: number | null; mouth?: 'smile' | 'grin' | 'flat' | 'oh' | 'none'; cheek?: string | null; ink?: string; lash?: boolean; sleepy?: boolean } = {}) {
    const { gap = 13, size = 1, brow = 0, mouth = 'smile', cheek = '#F0776A', ink = INK, lash, sleepy } = o;
    if (cheek) this.dot(cheek, x - gap - 7, y + 13, 6.5, 5).dot(cheek, x + gap + 6, y + 13, 5.5, 5);
    for (const s of [-1, 1]) {
      const ex = x + s * gap;
      this.dot(ink, ex, y, 4.6 * size, 7.2 * size).dot('#ffffff', ex + 1.5 * size, y - 2.6 * size, 1.6 * size);
      if (sleepy) this.line(ink, 3, `M${ex - 7} ${y - 4}H${ex + 7}`);
      if (lash) this.line(ink, 2, `M${ex + s * 4} ${y - 4}l${s * 5} -4M${ex + s * 5} ${y - 0.5}l${s * 6} -1`);
      if (brow !== null) this.line(ink, 3.2, `M${ex - 6} ${y - 14 + s * brow}L${ex + 6} ${y - 14 - s * brow}`);
    }
    if (mouth === 'smile') this.line(ink, 2.8, `M${x - 7} ${y + 14}Q${x + 1} ${y + 22} ${x + 9} ${y + 13}`);
    if (mouth === 'flat') this.line(ink, 2.8, `M${x - 5} ${y + 17}H${x + 7}`);
    if (mouth === 'oh') this.dot('#7a1f33', x + 1, y + 18, 4.5, 6);
    if (mouth === 'grin') this.cut('#7a1f33', `M${x - 11} ${y + 11}H${x + 13}Q${x + 11} ${y + 25} ${x + 1} ${y + 25}Q${x - 9} ${y + 25} ${x - 11} ${y + 11}Z`, 0).block('#ffffff', x - 9, y + 11, 20, 4.5, 1);
    return this;
  }
  bolt(color: string, x: number, y: number, k: number, turn = 0) { const { g } = this; g.save(); g.translate(x, y); g.rotate(turn); g.scale(k, k); this.cut(color, 'M3 -14L-8 3H-1L-4 14L8 -4H1L3 -14Z', 0); g.restore(); return this; }
}

const DRAW: Record<string, (p: Pen, c: string) => void> = {
  Stoke: (p, c) => {
    const s = '#FFD2A8';
    p.line('#5A2333', 15, 'M87 200L82 244M113 200L120 244').dot(INK, 85, 250, 15, 7).dot(INK, 125, 250, 15, 7);
    p.line(tone(c, -0.2), 16, 'M72 142Q46 160 56 186').dot(s, 57, 191, 9);
    p.cut(c, 'M66 136Q100 118 134 136L142 212Q100 224 58 212Z').block(GOLD, 58, 184, 84, 11, 2).block(BONE, 94, 181, 14, 17, 3);
    p.line(c, 16, 'M130 142Q156 134 158 100').dot(s, 159, 92, 10);
    p.dot(s, 100, 96, 37, 34, 0, 6);
    p.cut('#FF7A1A', 'M60 100Q46 66 66 42Q68 56 76 60Q74 26 104 2Q102 28 116 36Q121 26 119 14Q148 42 140 100Q136 78 122 70Q100 82 82 70Q66 78 60 100Z').cut('#FFC533', 'M80 62Q82 38 103 18Q101 40 114 50Q120 58 116 64Q99 72 80 62Z', 4);
    p.face(104, 98, { mouth: 'grin', brow: 3 });
  },
  'Auntie Ash': (p, c) => {
    const s = '#B9764A', h = '#D8DCEB';
    p.cut(c, 'M78 128Q100 116 122 128Q136 190 158 248Q100 262 42 248Q64 190 78 128Z', 10).cut(GOLD, 'M50 226Q100 240 150 226L153 236Q100 250 47 236Z', 0).cut(tone(c, -0.45), 'M70 160Q100 170 130 160L134 178Q100 188 66 178Z', 0);
    p.line(tone(c, -0.15), 17, 'M78 140Q52 166 62 192').line(c, 17, 'M122 140Q152 160 140 188').dot(s, 63, 197, 9).dot(s, 139, 194, 9).cut('#5B2A3C', 'M126 202H164L170 232H120Z', 5).line(GOLD, 4, 'M134 202Q145 184 156 202').dot(GOLD, 145, 212, 4);
    p.dot(h, 96, 52, 22, 20, 0, 5).line(GOLD, 5, 'M66 38L130 60').dot(c, 64, 37, 6).dot(h, 98, 86, 41, 38, 0, 7).dot(s, 104, 95, 32, 30, 0, 5).cut(h, 'M66 92Q70 60 106 60Q134 62 138 92Q124 76 104 78Q80 78 66 92Z', 0);
    p.face(108, 96, { cheek: '#C94F3C', brow: null }); for (const x of [95, 121]) p.line(GOLD, 3.4, `M${x - 11} 96a11 11 0 1 0 22 0a11 11 0 1 0 -22 0`);
  },
  Clinker: (p, c) => {
    const i = '#69729A', d = '#3E4463';
    p.block(d, 68, 206, 24, 34, 4).block(d, 108, 206, 24, 34, 4).cut(c, 'M58 236H94V254H54Q52 242 58 236Z').cut(c, 'M106 236H142Q148 242 146 254H106Z');
    p.line(d, 20, 'M62 136Q34 156 38 188').line(d, 20, 'M138 136Q168 156 162 186').dot(c, 38, 196, 18, 17, 0, 5).dot(c, 163, 194, 18, 17, 0, 5);
    p.cut(i, 'M54 132Q100 116 146 132L152 200Q100 224 48 200Z', 9).block(INK, 72, 146, 60, 42, 6).block('#FF9B2E', 77, 151, 50, 32, 3).block('#FFD36B', 84, 164, 36, 19, 3); for (const x of [86, 99, 112]) p.block(INK, x, 146, 5, 42, 1);
    p.block(d, 122, 14, 20, 44, 3, 0.12).block(INK, 118, 10, 30, 8, 3, 0.12).dot('#C9D0E6', 152, 8, 8).dot('#C9D0E6', 166, 3, 5);
    p.cut(i, 'M58 78Q58 40 102 40Q146 40 146 78V118Q102 130 58 118Z', 8).block(c, 52, 70, 100, 12, 4).cut(c, 'M58 44Q64 18 96 22Q88 30 104 42Q84 38 74 56Z', 4).block(INK, 72, 86, 68, 26, 8);
    p.dot('#FFB02E', 92, 99, 9, 7).dot('#FFB02E', 122, 99, 9, 7).dot('#FFF1C2', 94, 98, 4).dot('#FFF1C2', 124, 98, 4);
  },
  Burl: (p, c) => {
    const w = '#C48D5C', b = '#7A4E2D';
    p.cut(b, 'M64 200H92L96 254H56Q66 236 64 200ZM108 200H136Q136 236 148 254H104Z').line(b, 20, 'M64 138Q34 158 40 190').line(b, 20, 'M136 138Q166 158 160 190').dot(c, 40, 196, 15, 15, 0, 4).dot(c, 160, 196, 15, 15, 0, 4);
    p.cut(b, 'M58 128Q100 116 142 128L148 212Q100 226 52 212Z', 9).line('#5C381F', 3, 'M66 160Q76 176 70 200M130 150Q122 176 132 204M96 186Q104 198 98 214');
    p.line(b, 8, 'M66 52Q52 34 58 12M58 32L42 22').line(b, 8, 'M136 52Q152 34 146 10M148 32L164 24').dot(tone(c, 0.25), 40, 19, 9, 6, 0.4).dot(tone(c, 0.25), 167, 20, 9, 6, -0.4).dot(c, 58, 8, 7, 5);
    p.cut(w, 'M60 62Q100 50 142 62V112Q100 124 60 112Z', 7);
    p.cut(c, 'M54 74Q48 52 66 48Q74 34 92 42Q106 32 120 42Q140 38 142 54Q154 62 146 78Q134 66 122 72Q110 62 98 72Q84 62 74 74Q64 68 54 74Z', 5);
    p.cut(c, 'M56 98Q64 108 78 106Q92 100 104 108Q118 100 130 106Q140 106 146 98Q152 128 134 144Q124 168 102 172Q80 168 70 146Q50 128 56 98Z', 7).line(tone(c, -0.35), 3, 'M84 124Q88 142 84 152M104 126V158M122 124Q118 142 122 150');
    p.face(106, 88, { mouth: 'none', cheek: null, brow: 2.5 }).cut('#A46E42', 'M100 92Q108 88 114 92Q118 104 107 104Q97 104 100 92Z', 3);
  },
  Dollop: (p, c) => {
    const s = '#FFE6D0';
    p.line(s, 12, 'M90 206L88 244M112 206L116 244').dot(c, 90, 250, 14, 7).dot(c, 121, 250, 14, 7);
    p.line(BONE, 13, 'M80 142Q58 160 62 186').line(BONE, 13, 'M122 142Q146 150 152 172').dot(s, 62, 191, 8).dot(s, 154, 177, 8);
    p.cut(BONE, 'M80 134Q100 124 122 134Q128 180 150 212Q100 226 52 212Q74 180 80 134Z', 8).cut(c, 'M58 200Q100 216 145 200L152 213Q100 228 50 213Z', 0).cut(c, 'M101 142L84 134V152ZM101 142L118 134V152Z', 0);
    p.cut('#F0B983', 'M62 84H142V128Q136 142 128 126Q100 134 74 126Q66 142 62 128Z', 5).dot(s, 104, 102, 32, 28, 0, 5).cut('#F0B983', 'M66 104Q66 78 104 78Q140 78 140 104Q128 88 104 90Q80 88 66 104Z', 0);
    p.cut(c, 'M22 82Q22 18 100 14Q180 18 180 82Q180 94 164 92Q100 80 38 92Q22 94 22 82Z', 11); for (const [x, y, r] of [[60, 48, 14], [104, 34, 12], [146, 56, 15], [96, 66, 10], [40, 74, 8], [168, 80, 7]] as const) p.dot(BONE, x, y, r, r * 0.8);
    p.face(108, 104, { lash: true, brow: null });
  },
  Fenwick: (p, c) => {
    const s = '#FFD9B0', shell = '#D98B3A';
    p.line('#6B4326', 13, 'M94 204L90 244M114 204L120 244').dot('#4A2D18', 93, 250, 15, 7).dot('#4A2D18', 125, 250, 15, 7);
    p.dot(shell, 58, 166, 42, 42, 0, 8).line('#8A5220', 6, 'M58 166a8 8 0 1 1 10 8a18 18 0 1 1 8 -20a27 27 0 1 1 -40 -6');
    p.line(tone(c, -0.15), 14, 'M84 142Q66 160 76 184').cut('#F5E6BE', 'M80 132Q104 120 126 132L132 210Q104 220 76 210Z', 7).line('#6B4326', 5, 'M84 132L92 212').line(c, 14, 'M122 142Q146 156 140 182').dot(s, 77, 189, 8).dot(s, 140, 188, 8);
    p.cut(c, 'M74 124Q102 138 132 124L134 140Q102 152 74 140ZM118 138L130 178L112 180L108 142Z', 4);
    p.line(tone(c, 0.3), 5, 'M90 50Q80 28 70 22M116 48Q122 24 134 16').dot(GOLD, 68, 20, 8).dot(GOLD, 136, 14, 8);
    p.dot(s, 104, 92, 35, 32, 0, 6).cut('#2E8F57', 'M64 104Q52 62 90 48Q130 40 142 76Q144 88 140 96Q130 76 112 72Q104 84 88 82Q82 94 78 118Q66 116 64 104Z', 6);
    p.face(110, 96, { sleepy: true, mouth: 'flat', brow: null });
  },
  'Professor Oops': (p, c) => {
    const s = '#F2B27E', h = '#EEF1FB';
    p.line('#2B2F52', 14, 'M88 206L86 244M112 206L118 244').dot(INK, 88, 250, 15, 7).dot(INK, 123, 250, 15, 7);
    p.cut(c, 'M78 130H122L126 200H74Z', 0).block(GOLD, 96, 134, 9, 40, 3);
    p.cut('#FFFFFF', 'M70 134Q84 124 94 128L88 232Q70 236 52 226Q66 180 70 134Z', 5).cut('#FFFFFF', 'M130 134Q116 124 108 128L114 232Q134 236 150 226Q136 180 130 134Z', 5);
    p.line('#FFFFFF', 17, 'M74 142Q48 160 54 184').line('#E4E9F8', 17, 'M128 142Q156 142 164 116').dot('#F08A3C', 54, 190, 10).dot('#F08A3C', 166, 108, 10);
    p.dot(GOLD, 168, 78, 17).dot(INK, 168, 78, 6); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; p.block(GOLD, 164 + Math.cos(a) * 18, 74 + Math.sin(a) * 18, 8, 8, 1, a); }
    p.cut(h, 'M66 106Q36 118 24 100Q42 98 44 88Q20 84 20 62Q38 70 48 62Q36 42 50 26Q60 44 74 42Q78 20 100 12Q98 30 112 38Q130 18 150 26Q138 38 142 52Q162 50 176 64Q158 70 152 82Q164 98 156 112Q142 104 134 106Z', 7).dot(s, 102, 94, 35, 32, 0, 6);
    p.line(INK, 5, 'M68 74Q100 62 138 74').dot(GOLD, 90, 70, 15).dot('#8FDcff', 90, 70, 10).dot(GOLD, 120, 70, 15).dot('#8FDcff', 120, 70, 10).dot('#fff', 87, 66, 3).dot('#fff', 117, 66, 3);
    p.face(106, 100, { mouth: 'oh', brow: null });
  },
  Flask: (p, c) => {
    const s = '#FFE0D0', h = tone(c, 0.28);
    p.line('#E4EDFF', 12, 'M90 210L88 244M112 210L116 244').dot(c, 90, 250, 14, 7).dot(c, 121, 250, 14, 7);
    p.cut('#E4EDFF', 'M88 122H114V148Q126 176 148 202Q152 218 138 220H62Q48 218 52 202Q76 176 88 148Z', 7).cut(c, 'M72 180Q88 172 102 180Q118 188 130 178L146 202Q150 216 138 217H64Q50 216 55 202Z', 6).dot('#CFE9FF', 82, 200, 6).dot('#CFE9FF', 104, 194, 4).dot('#CFE9FF', 122, 206, 5);
    p.line('#E4EDFF', 12, 'M90 146Q64 150 56 172').line('#E4EDFF', 12, 'M112 146Q138 146 150 128').dot(s, 55, 177, 8).dot(s, 153, 122, 8).dot(tone(c, 0.5), 164, 102, 9).dot(tone(c, 0.5), 176, 86, 6).dot(tone(c, 0.5), 166, 74, 4);
    p.cut(h, 'M64 72Q22 66 20 112Q18 148 38 164Q36 150 48 140Q62 126 60 104Z', 6).cut(h, 'M138 72Q180 58 184 98Q188 122 170 140Q170 128 160 120Q146 110 144 98Z', 6).dot(GOLD, 62, 74, 8).dot(GOLD, 141, 74, 8);
    p.dot(h, 101, 84, 42, 39, 0, 7).dot(s, 105, 96, 32, 29, 0, 5).cut(h, 'M66 100Q64 64 104 62Q142 62 142 98Q128 88 124 76Q112 90 96 80Q84 96 66 100Z', 0);
    p.cut('#B98045', 'M84 22H120L116 50H88Z', 5).block('#8A5C30', 84, 44, 36, 7, 2).face(108, 100, { lash: true, brow: null, mouth: 'smile' });
  },
  Bit: (p, c) => {
    const st = '#A9B4DA';
    p.line(st, 11, 'M86 212V240M116 212V240').cut(c, 'M66 240H98V254H62Q60 244 66 240Z', 0).cut(c, 'M106 240H138Q144 244 142 254H106Z', 0);
    p.line(st, 10, 'M68 152Q42 164 46 190').line(st, 10, 'M134 152Q162 148 162 122').line(GOLD, 7, 'M36 196a10 10 0 1 1 20 0M152 116a10 10 0 1 0 20 0');
    p.cut(c, 'M66 138Q100 130 136 138V208Q100 218 66 208Z', 8).block(INK, 80, 152, 44, 26, 5).block('#7CF29A', 85, 160, 7, 13, 1).block('#4FE0FF', 96, 157, 7, 16, 1).block(GOLD, 107, 163, 7, 10, 1).dot('#FF6A5A', 86, 192, 5).dot(BONE, 101, 192, 5).dot(GOLD, 116, 192, 5);
    p.line(st, 5, 'M118 44Q122 26 134 18').dot('#FF6A5A', 136, 15, 9).block(c, 34, 74, 18, 34, 6).block(c, 150, 74, 18, 34, 6).block(st, 90, 126, 22, 14, 2);
    p.cut(BONE, 'M46 60Q46 42 64 42H138Q156 42 156 60V112Q156 130 138 130H64Q46 130 46 112Z', 7).block('#141832', 58, 55, 88, 62, 13).dot('#4FE0FF', 88, 82, 9, 12).dot('#4FE0FF', 124, 82, 9, 12).dot('#E9FBFF', 91, 78, 3.5).dot('#E9FBFF', 127, 78, 3.5).line('#4FE0FF', 4.5, 'M97 102Q106 110 115 102');
  },
  Zip: (p, c) => {
    const s = '#8A5636';
    p.cut(INK, 'M70 130Q44 120 34 134Q22 146 6 136Q18 156 40 152Q58 150 76 146Z', 0);
    p.line(INK, 14, 'M88 200Q64 212 46 232').line(INK, 14, 'M112 200Q140 206 136 242').cut(c, 'M36 224L54 240L40 250Q28 240 36 224Z', 0).dot(c, 143, 249, 17, 7);
    p.line(INK, 14, 'M76 142Q52 160 62 184').cut(c, 'M72 132Q100 120 130 132L126 206Q100 216 78 206Z', 8).line(tone(c, -0.12), 14, 'M124 142Q150 148 158 126').dot(INK, 62, 188, 10).dot(INK, 160, 120, 10).bolt(INK, 101, 166, 1.55).cut(INK, 'M74 126Q102 140 132 126V140Q102 152 74 140Z', 0);
    p.dot(s, 106, 98, 33, 30, 0, 5).cut(c, 'M64 100Q58 46 106 44Q148 46 144 86Q124 72 100 78Q90 82 90 104Q88 126 74 124Q66 116 64 100Z', 8).cut(INK, 'M86 70Q118 58 148 72L146 90Q116 78 88 90Z', 0).cut('#FF8A3D', 'M94 75Q118 66 142 76L141 85Q116 75 95 85Z', 0);
    p.bolt(BONE, 62, 52, 2, -0.5).face(114, 101, { mouth: 'grin', brow: null, cheek: '#B8493A' });
  },
  Tizzy: (p, c) => {
    const s = '#F2B27E', h = '#FF9A1F', r = '#E9573F';
    for (const x of [84, 118]) for (let i = 0; i < 4; i++) p.line(i % 2 ? '#8E98BE' : '#C9D0E6', 5, `M${x - 9} ${212 + i * 8}L${x + 9} ${216 + i * 8}`); p.dot(r, 80, 249, 19, 8).dot(r, 126, 249, 19, 8);
    p.line(c, 15, 'M80 146Q50 140 40 112').line(c, 15, 'M122 146Q152 140 162 112').dot(s, 38, 105, 9).dot(s, 164, 105, 9);
    p.cut(c, 'M76 134Q100 122 126 134Q134 176 146 204Q100 220 56 204Q70 176 76 134Z', 8).cut(r, 'M101 128Q114 122 126 134Q134 176 146 204Q124 211 101 212Z', 0).dot('#2FA6F6', 100, 158, 6).dot(BONE, 100, 178, 6).dot('#2FA6F6', 100, 198, 6).cut(BONE, 'M66 128Q74 116 84 124Q92 114 101 124Q110 114 120 124Q130 116 138 128Q134 144 120 138Q110 148 101 138Q90 148 82 138Q70 144 66 128Z', 3);
    for (const [x, y, q] of [[56, 88, 19], [148, 88, 19], [50, 64, 18], [154, 64, 18], [66, 44, 19], [138, 44, 19], [90, 32, 19], [115, 32, 19], [56, 108, 14], [148, 108, 14]] as const) p.dot((x + y) % 4 ? h : tone(h, 0.25), x, y, q, q, 0, 4).line(tone(h, -0.3), 2.5, `M${x - 6} ${y}a6 6 0 1 1 8 5`);
    p.dot(s, 102, 84, 37, 36, 0, 6).dot(h, 88, 50, 15).dot(tone(h, 0.25), 108, 48, 15).face(106, 82, { mouth: 'grin', brow: -2, gap: 15 }).dot(r, 107, 90, 7);
  },
  Volta: (p, c) => {
    const s = '#FFD9B8', n = '#23264A', y = '#6FE9FF';
    p.line(n, 13, 'M90 204L84 240M112 204L120 240').cut(c, 'M72 226H96V252H64Q66 240 72 226ZM108 226H132L140 252H108Z', 4);
    p.line(n, 13, 'M80 142Q52 150 50 176').line(n, 13, 'M122 142Q148 130 152 102').dot(c, 50, 183, 12, 12, 0, 3).dot(c, 154, 94, 12, 12, 0, 3).bolt(y, 164, 62, 1.7, 0.35);
    p.cut(n, 'M78 132Q100 122 124 132L130 208Q100 218 72 208Z', 0).cut(c, 'M76 164L126 160L127 172L75 176ZM74 186L128 182L129 194L73 198Z', 0).bolt(c, 101, 147, 0.85);
    p.cut(c, 'M66 62L16 58L36 84L10 92L38 116L22 140L70 100Z', 6).cut(c, 'M136 60L186 48L172 76L194 80L170 106L182 128L138 98Z', 6).dot(y, 64, 72, 9).dot(y, 139, 70, 9);
    p.dot(c, 101, 82, 41, 39, 0, 7).dot(s, 105, 95, 32, 29, 0, 5).cut(c, 'M62 96L70 58Q104 40 140 60L144 94L128 76L120 94L108 76L92 96L84 80Z', 0).face(109, 98, { lash: true, brow: 2, mouth: 'grin' });
  },
  'The Gatecrasher': (p, c) => {
    const s = '#E8A06B', d = '#2A2236';
    p.cut(d, 'M62 206H98L94 254H48Q60 236 62 206ZM104 206H140Q142 236 154 254H108Z', 0).line(s, 27, 'M50 142Q18 164 28 196').dot(s, 29, 202, 17, 16, 0, 5);
    p.cut(c, 'M40 134Q100 106 160 134L152 214Q100 230 50 214Z', 11).cut(BONE, 'M84 122H120L110 212H94Z', 0).cut(d, 'M102 126L92 136L100 178L104 178L112 136Z', 0).block(d, 48, 204, 106, 13, 3).block(GOLD, 91, 201, 22, 19, 4);
    p.block('#9A5B2E', 136, 122, 60, 118, 4, 0.06).block('#7A4522', 144, 130, 20, 40, 2, 0.06).block('#7A4522', 170, 132, 20, 40, 2, 0.06).block('#7A4522', 141, 184, 20, 42, 2, 0.06).block('#7A4522', 167, 186, 20, 42, 2, 0.06).dot(GOLD, 144, 180, 5).line(s, 24, 'M150 142Q162 158 150 176').dot(s, 146, 182, 14, 13, 0, 4);
    p.cut(s, 'M66 72H138V112Q136 134 102 134Q68 134 66 112Z', 6).block(d, 62, 70, 11, 42, 3).block(d, 132, 70, 11, 42, 3).face(106, 90, { brow: 5, mouth: 'none', cheek: null, size: 0.9 }).block('#ffffff', 90, 110, 36, 12, 4).line(INK, 2, 'M99 110V122M108 110V122M117 110V122M90 116H126').block(GOLD, 109, 110, 8, 6, 1);
    p.cut(d, 'M68 20Q102 10 136 20L132 62H72Z', 0).block(c, 70, 46, 64, 14, 1).block(d, 44, 60, 116, 12, 6).block(BONE, 122, 26, 18, 26, 2, 0.25).line(INK, 2, 'M127 34L136 36M126 40L135 42');
  },
  'Plus One': (p, c) => {
    const s = '#B9764A', pl = '#6B35B8';
    p.line(pl, 14, 'M88 206L84 244M112 206L118 244').dot(INK, 86, 250, 15, 7).dot(INK, 123, 250, 15, 7);
    p.cut(BONE, 'M22 128H40V108H60V128H78V148H60V168H40V148H22Z', 6).line(c, 15, 'M76 144Q58 160 54 158').dot(s, 50, 158, 10);
    p.cut(c, 'M72 132Q100 120 130 132L136 210Q100 220 66 210Z', 8).cut(BONE, 'M88 126H114L101 176Z', 0).cut(pl, 'M101 136L84 126V148ZM101 136L118 126V148Z', 0).dot(INK, 101, 186, 3.5).dot(INK, 101, 198, 3.5);
    p.line(c, 15, 'M126 142Q152 138 160 108').dot(s, 162, 101, 10).dot(GOLD, 176, 78, 5).dot('#2FA6F6', 160, 70, 4).dot('#FF7AE0', 182, 96, 4).block('#7CF29A', 170, 56, 9, 5, 1, 0.6);
    p.dot(pl, 98, 88, 42, 36, 0, 6).cut(pl, 'M60 92Q44 104 34 96Q38 114 62 114Z', 0).dot(s, 104, 96, 33, 30, 0, 5).cut(pl, 'M68 98Q66 64 104 62Q142 62 140 94Q124 90 118 76Q108 92 92 84Q82 98 68 98Z', 0);
    p.cut('#2FA6F6', 'M82 58L112 4L132 62Q106 70 82 58Z', 6).dot(GOLD, 112, 6, 8).dot(BONE, 104, 46, 5).dot(BONE, 116, 32, 4).dot(BONE, 119, 53, 4).cut(GOLD, 'M78 54Q106 68 136 58L137 66Q106 76 76 62Z', 0).face(108, 99, { mouth: 'grin', brow: -2 });
  },
};

interface Sheet { art: T.CanvasTexture; back: T.CanvasTexture }
const sheets = new Map<string, Sheet>();
function print(name: string, color: string): Sheet {
  const old = sheets.get(name);
  if (old) return old;
  const make = () => { const c = document.createElement('canvas'); c.width = W * SCALE + 40; c.height = H * SCALE + 40; return c; };
  const ink = make(), g = ink.getContext('2d')!;
  g.translate(20, 16);
  g.scale(SCALE, SCALE);
  (DRAW[name] ?? DRAW.Stoke!)(new Pen(g), color);
  // Paper grain.
  g.globalCompositeOperation = 'source-atop';
  let seed = name.length * 977 + 5;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 1500; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.13)' : 'rgba(20,16,50,0.09)'; g.fillRect(next() * W, next() * H, 0.8 + next() * 2, 0.7); }
  // The white edge that scissors leave: the picture's own outline, made fatter.
  const blank = make(), b = blank.getContext('2d')!;
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; b.drawImage(ink, Math.cos(a) * 11, Math.sin(a) * 11); }
  b.globalCompositeOperation = 'source-in';
  b.fillStyle = '#ffffff';
  b.fillRect(0, 0, blank.width, blank.height);
  const front = make(), f = front.getContext('2d')!;
  f.drawImage(blank, 0, 0);
  f.drawImage(ink, 0, 0);
  const tex = (c: HTMLCanvasElement) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
  const made = { art: tex(front), back: tex(blank) };
  sheets.set(name, made);
  return made;
}

const turnTo = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
function make(name: string, color: string): Figure {
  const { art, back } = print(name, color);
  const node = new T.Group(), card = new T.Group();
  const high = 1.02, wide = (high * (W * SCALE + 40)) / (H * SCALE + 40);
  const plane = new T.PlaneGeometry(wide, high).translate(0, high / 2 - 0.03, 0);
  const paper = new T.MeshBasicMaterial({ map: art, alphaTest: 0.5, color: '#f1f2f7' });
  const board = new T.MeshBasicMaterial({ map: back, alphaTest: 0.5, color: '#b9bccb', side: T.DoubleSide });
  for (const s of [1, -1]) {
    const m = new T.Mesh(plane, paper);
    m.position.z = s * 0.016;
    // Seen from behind, the picture is its own mirror image, so the hero looks the other way.
    if (s < 0) { m.scale.x = -1; m.rotation.y = Math.PI; m.scale.x = 1; m.geometry = plane.clone(); const uv = m.geometry.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); }
    m.castShadow = s > 0;
    card.add(m);
  }
  for (const z of [-0.011, -0.004, 0.004, 0.011]) { const m = new T.Mesh(plane, board); m.position.z = z; card.add(m); }
  const foot = new T.Mesh(new T.BoxGeometry(0.4, 0.05, 0.11), new T.MeshToonMaterial({ color: '#ffffff' }));
  foot.position.y = 0.025;
  node.add(card, foot);
  let yaw = 0, first = true;
  return {
    node, tall: 0.97, flat: true,
    tick(_, dt, { face, az, el }) {
      // Always shows its flat side. It flips when the hero looks the other way on the screen.
      const right = Math.sin(face - az) >= 0;
      const want = az + (right ? 0 : Math.PI);
      yaw = first ? want : turnTo(yaw, want, 1 - Math.exp(-dt * 11));
      first = false;
      node.rotation.y = yaw - face;
      const side = Math.cos(yaw - az) >= 0 ? 1 : -1;
      const lean = Math.max(0, el - 0.35) * 0.72;
      card.rotation.x = -side * lean;
      // Lying back this far, the picture would reach into the next square. So it slides down to the middle of its own.
      card.position.z = foot.position.z = side * Math.sin(lean) * high * 0.5 * T.MathUtils.smoothstep(el, 1.12, 1.45);
    },
  };
}
export const paper: Look = { id: 'paper', name: 'Paper cutouts', about: 'Printed cardboard figures that flip to turn around.', make };
