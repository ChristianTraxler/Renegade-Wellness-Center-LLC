/* ============================================================
   WINTER SCENE PAINTER
   Paints the snowy landscape that sits at the bottom of featured.html
   while <body> carries .season-winter (it stands in for the fall leaf
   pile). Plain Canvas 2D with a seeded random generator, so every run
   paints exactly the same picture. Regenerate the image files with:

       python3 tools/winter-scene/render.py

   The scene is W x H units (2160 x 320). js/seasonal-leaves.js
   (SEASONS.winter.pile) and css/seasonal.css rely on that size and on
   SNOW_LINE: change them together.
   ============================================================ */
(function (root) {
	'use strict';

	var W = 2160;
	var H = 320;
	/* Where falling snow should finish dissolving, in scene units from the top */
	var SNOW_LINE = 250;

	/* ---------------------------------------------------------------- helpers */
	function mulberry32(a) {
		return function () {
			a |= 0; a = (a + 0x6D2B79F5) | 0;
			var t = Math.imul(a ^ (a >>> 15), 1 | a);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}
	function noise1D(seed) {
		var r = mulberry32(seed), p = [];
		for (var i = 0; i < 1024; i++) p.push(r() * 2 - 1);
		return function (x) {
			var i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
			var a = p[((i % 1024) + 1024) % 1024], b = p[(((i + 1) % 1024) + 1024) % 1024];
			return a + (b - a) * u;
		};
	}
	function fbm(n, x, oct) {
		var s = 0, a = 0.5, f = 1;
		for (var i = 0; i < (oct || 4); i++) { s += a * n(x * f + i * 17.3); f *= 2; a *= 0.5; }
		return s;
	}
	function mix(a, b, t) {
		return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
	}
	function rgba(c, a) {
		return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' +
			(a == null ? 1 : Math.max(0, Math.min(1, a)).toFixed(3)) + ')';
	}
	function bez(p, u) {
		var v = 1 - u;
		return [
			v * v * v * p[0] + 3 * v * v * u * p[2] + 3 * v * u * u * p[4] + u * u * u * p[6],
			v * v * v * p[1] + 3 * v * v * u * p[3] + 3 * v * u * u * p[5] + u * u * u * p[7]
		];
	}
	/* Catmull-Rom through pts, as Bezier segments */
	function smooth(ctx, pts, closed) {
		var n = pts.length;
		function P(i) { return closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]; }
		ctx.moveTo(pts[0][0], pts[0][1]);
		var last = closed ? n : n - 1;
		for (var i = 0; i < last; i++) {
			var p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
			ctx.bezierCurveTo(
				p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
				p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6,
				p2[0], p2[1]);
		}
		if (closed) ctx.closePath();
	}

	/* ---------------------------------------------------------------- palettes
	   Day: soft overcast-to-low-sun light. Highlights run faintly warm and
	   every shadow runs blue, which is what makes snow read as snow.
	   Night: the same scene under moonlight for the site's dark mode. */
	var DAY = {
		haze: [222, 231, 240], mist: [236, 242, 247], far: [134, 156, 176], farSnow: [216, 226, 236],
		snowLit: [255, 254, 251], sunLit: [255, 246, 232], snowMid: [236, 242, 248],
		snowShade: [192, 208, 224], snowDeep: [146, 170, 196], shadow: [160, 186, 212],
		needleDark: [21, 44, 35], needleMid: [38, 70, 54], needleLit: [78, 112, 84], bark: [58, 44, 34],
		twig: [72, 56, 42], twigHi: [130, 110, 90], stem: [124, 46, 40], stemHi: [178, 92, 76],
		wood: [102, 89, 77], woodHi: [148, 133, 117], woodLo: [58, 50, 43],
		rock: [96, 98, 102], rockHi: [146, 147, 149], rockLo: [54, 57, 63],
		grass: [152, 128, 90], grassLo: [98, 80, 54], grassHead: [168, 144, 102],
		coal: [24, 24, 27], coalHi: [122, 122, 128],
		carrot: [232, 116, 30], carrotHi: [251, 168, 78], carrotLo: [170, 74, 14],
		wool: [182, 36, 40], woolLo: [112, 18, 24], woolStripe: [238, 228, 208],
		knit: [40, 78, 62], knitHi: [70, 112, 92], knitLo: [20, 44, 34], pom: [244, 238, 226], pomLo: [190, 182, 166],
		bird: [206, 30, 26], birdLo: [122, 14, 14], birdHi: [240, 78, 60], beak: [238, 124, 60], mask: [24, 16, 16],
		sparkle: [255, 255, 255], grain: 2.4
	};
	function nightOf(d) {
		var n = {};
		Object.keys(d).forEach(function (k) {
			if (!Array.isArray(d[k])) { n[k] = d[k]; return; }
			var c = d[k];
			n[k] = [c[0] * 0.4 + 6, c[1] * 0.42 + 9, c[2] * 0.46 + 18];
		});
		n.haze = [40, 54, 76]; n.mist = [34, 48, 70]; n.far = [30, 42, 60]; n.farSnow = [74, 92, 122];
		n.snowLit = [184, 202, 228]; n.sunLit = [196, 210, 234]; n.snowMid = [150, 172, 204];
		n.snowShade = [102, 124, 160]; n.snowDeep = [70, 90, 126]; n.shadow = [96, 114, 152];
		n.sparkle = [226, 236, 255]; n.grain = 2.0;
		return n;
	}
	var PALETTES = { day: DAY, night: nightOf(DAY) };

	/* ================================================================ paint */
	function paint(canvas, opts) {
		opts = opts || {};
		var S = opts.scale || 2;
		var P = PALETTES[opts.palette || 'day'];
		var seed = opts.seed || 1202;
		canvas.width = W * S;
		canvas.height = H * S;
		var main = canvas.getContext('2d');
		main.setTransform(S, 0, 0, S, 0, 0);

		var rng = mulberry32(seed);
		function R(a, b) { return a + (b - a) * rng(); }
		var nA = noise1D(seed + 11), nB = noise1D(seed + 23), nD = noise1D(seed + 37),
			nF = noise1D(seed + 41), nL = noise1D(seed + 53);

		function layer() {
			var c = document.createElement('canvas');
			c.width = W * S; c.height = H * S;
			var x = c.getContext('2d');
			x.setTransform(S, 0, 0, S, 0, 0);
			return { c: c, x: x };
		}
		function put(l, o) {
			o = o || {};
			main.save();
			main.setTransform(1, 0, 0, 1, 0, 0);
			if (o.blur) main.filter = 'blur(' + (o.blur * S).toFixed(2) + 'px)';
			if (o.alpha != null) main.globalAlpha = o.alpha;
			if (o.op) main.globalCompositeOperation = o.op;
			main.drawImage(l.c, 0, 0);
			main.restore();
		}

		/* ------------------------------------------------------------ terrain */
		function bump(x, c, w, h) { var d = (x - c) / w; return h * Math.exp(-d * d); }
		function yFar(x) { return 176 + 10 * fbm(nA, x / 240) + 6 * Math.sin(x / 430 + 1.3); }
		function yMid(x) {
			return 217 + 14 * fbm(nB, x / 320) + 5 * Math.sin(x / 610 + 0.4) -
				bump(x, 600, 230, 7) - bump(x, 1530, 260, 6);
		}
		function yFront(x) {
			return 268 + 8 * fbm(nD, x / 230) - bump(x, 220, 150, 9) - bump(x, 1260, 170, 9) -
				bump(x, 1900, 190, 8) - bump(x, 1015, 90, 3);
		}
		function yLip(x) { return 309 + 9 * fbm(nL, x / 150) - bump(x, 1015, 120, 3); }

		/* Paints one band of snow-covered ground whose top edge is yf(x).
		   Slopes facing away from the light (to the right) pick up blue shade,
		   slopes facing it a faint warm light, so the ground has form. */
		function terrain(ctx, yf, o) {
			var hz = o.haze || 0, x, i;
			var pts = [];
			for (x = -12; x <= W + 12; x += 4) pts.push([x, yf(x)]);
			ctx.beginPath();
			ctx.moveTo(-12, H + 4);
			for (i = 0; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
			ctx.lineTo(W + 12, H + 4);
			ctx.closePath();
			var g = ctx.createLinearGradient(0, o.top, 0, o.top + o.depth);
			g.addColorStop(0, rgba(mix(P.snowLit, P.haze, hz)));
			g.addColorStop(0.28, rgba(mix(P.snowMid, P.haze, hz)));
			g.addColorStop(1, rgba(mix(mix(P.snowMid, P.snowShade, o.base == null ? 0.6 : o.base), P.haze, hz)));
			ctx.fillStyle = g;
			ctx.fill();
			ctx.save();
			ctx.clip();
			for (x = -12; x <= W + 12; x += 2) {
				var y = yf(x), sl = (yf(x + 5) - yf(x - 5)) / 10;
				if (Math.abs(sl) < 0.01) continue;
				var col = sl > 0 ? mix(P.snowShade, P.haze, hz) : mix(P.sunLit, P.haze, hz);
				var a = sl > 0 ? Math.min(0.6, sl * 2.6) : Math.min(0.45, -sl * 1.8);
				var gg = ctx.createLinearGradient(0, y, 0, y + o.shadeDepth);
				gg.addColorStop(0, rgba(col, a));
				gg.addColorStop(1, rgba(col, 0));
				ctx.fillStyle = gg;
				ctx.fillRect(x - 1, y - 1, 2.4, o.shadeDepth + 1);
			}
			ctx.restore();
			/* a crisp lit lip along the crest */
			ctx.lineWidth = 0.6;
			ctx.strokeStyle = rgba(mix(P.snowLit, P.haze, hz), 0.55);
			ctx.beginPath();
			for (i = 0; i < pts.length; i++) {
				if (i === 0) ctx.moveTo(pts[i][0], pts[i][1] + 0.3); else ctx.lineTo(pts[i][0], pts[i][1] + 0.3);
			}
			ctx.stroke();
		}

		/* ------------------------------------------------------------ snow */
		/* A pad of snow lying along a surface. pts run left to right along the
		   top of whatever holds the snow; load is the thickest point. Drawn as
		   one continuous mass with rounded ends, lit on top and shaded beneath,
		   because real snow settles in pads, never in rows of beads.
		   o.cool: x beyond which the pad faces away from the light. */
		function pad(ctx, pts, load, o) {
			o = o || {};
			var hz = o.haze || 0, lit = o.lit == null ? 1 : o.lit, rr = o.rand || rng;
			function C(c, a) { return rgba(mix(c, P.haze, hz), a); }
			var n = pts.length - 1, i, q;
			if (n < 1 || load < 0.12) return;
			var top = [], bot = [];
			for (i = 0; i <= n; i++) {
				var a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)];
				var tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty) || 1;
				var nx = ty / tl, ny = -tx / tl;
				if (ny > 0) { nx = -nx; ny = -ny; }
				var u = i / n, prof = Math.pow(Math.sin(u * Math.PI), 0.35);
				var th = load * (0.4 + 0.6 * prof) * (0.82 + 0.36 * rr());
				top.push([pts[i][0] + nx * th, pts[i][1] + ny * th]);
				bot.push([pts[i][0] - nx * th * 0.14, pts[i][1] - ny * th * 0.14]);
			}
			for (var k = 0; k < 2; k++) {
				for (i = 1; i < n; i++) {
					top[i] = [(top[i - 1][0] + top[i][0] * 2 + top[i + 1][0]) / 4, (top[i - 1][1] + top[i][1] * 2 + top[i + 1][1]) / 4];
				}
			}
			var t0x = pts[1][0] - pts[0][0], t0y = pts[1][1] - pts[0][1], l0 = Math.hypot(t0x, t0y) || 1;
			var t1x = pts[n][0] - pts[n - 1][0], t1y = pts[n][1] - pts[n - 1][1], l1 = Math.hypot(t1x, t1y) || 1;
			var cap = load * 0.6;
			ctx.save();
			ctx.beginPath();
			ctx.moveTo(bot[0][0], bot[0][1]);
			ctx.quadraticCurveTo(pts[0][0] - t0x / l0 * cap, pts[0][1] - t0y / l0 * cap - load * 0.2, top[0][0], top[0][1]);
			for (i = 1; i <= n; i++) {
				var p0 = top[i - 1], p1 = top[i];
				ctx.quadraticCurveTo(p0[0], p0[1], (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
			}
			ctx.lineTo(top[n][0], top[n][1]);
			ctx.quadraticCurveTo(pts[n][0] + t1x / l1 * cap, pts[n][1] + t1y / l1 * cap - load * 0.2, bot[n][0], bot[n][1]);
			for (i = n - 1; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
			ctx.closePath();
			ctx.fillStyle = C(mix(P.snowMid, P.snowShade, (1 - lit) * 0.5));
			ctx.fill();
			ctx.clip();
			ctx.lineJoin = 'round';
			ctx.lineCap = 'round';
			ctx.strokeStyle = C(P.snowLit, 0.45 + 0.55 * lit);
			ctx.lineWidth = load * 0.95;
			ctx.beginPath();
			for (i = 0; i <= n; i++) { q = top[i]; if (i) ctx.lineTo(q[0], q[1] + load * 0.08); else ctx.moveTo(q[0], q[1] + load * 0.08); }
			ctx.stroke();
			ctx.strokeStyle = C(mix(P.snowShade, P.snowDeep, 0.35), 0.8);
			ctx.lineWidth = load * 0.6;
			ctx.beginPath();
			for (i = 0; i <= n; i++) { q = bot[i]; if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }
			ctx.stroke();
			if (o.cool != null) {
				var cg = ctx.createLinearGradient(o.cool, 0, o.cool + load * 12, 0);
				cg.addColorStop(0, C(P.snowShade, 0));
				cg.addColorStop(1, C(P.snowShade, 0.32));
				ctx.fillStyle = cg;
				ctx.fillRect(o.cool, -10, W, H + 20);
			}
			ctx.restore();
			ctx.lineCap = 'butt';
			ctx.lineJoin = 'miter';
		}
		/* A low, soft heap of snow banked around the foot of something. Blurred
		   so it melts into the ground instead of reading as a white dome. */
		function mound(ctx, cx, gy, w, hgt, r, shade) {
			var sh = shade || 0;
			var pts = [], n = 14, i;
			for (i = 0; i <= n; i++) {
				var u = i / n;
				pts.push([cx - w + u * w * 2, gy - Math.pow(Math.sin(u * Math.PI), 1.4) * hgt * (0.8 + r() * 0.4)]);
			}
			ctx.save();
			ctx.filter = 'blur(' + (0.7 * S).toFixed(2) + 'px)';
			ctx.beginPath();
			ctx.moveTo(cx - w, gy + hgt * 0.6);
			for (i = 0; i <= n; i++) ctx.lineTo(pts[i][0], pts[i][1]);
			ctx.lineTo(cx + w, gy + hgt * 0.6);
			ctx.closePath();
			var g = ctx.createLinearGradient(0, gy - hgt, 0, gy + hgt * 0.6);
			g.addColorStop(0, rgba(mix(P.snowLit, P.snowShade, sh)));
			g.addColorStop(0.55, rgba(mix(P.snowMid, P.snowShade, sh), 0.85));
			g.addColorStop(1, rgba(P.snowMid, 0));
			ctx.fillStyle = g;
			ctx.fill();
			var s2 = ctx.createLinearGradient(cx - w, 0, cx + w, 0);
			s2.addColorStop(0, rgba(P.snowShade, 0));
			s2.addColorStop(0.55, rgba(P.snowShade, 0));
			s2.addColorStop(1, rgba(P.snowShade, 0.45));
			ctx.fillStyle = s2;
			ctx.fill();
			ctx.restore();
		}

		/* ------------------------------------------------------------ spruce
		   A snow-laden spruce reads as stacked, drooping skirts of near-black
		   needles, each carrying a flat pad of snow, with ragged needle fringe
		   hanging beneath. Drawn bottom-up so every layer droops over the one
		   below it. haze pushes the colours toward the distance. */
		function spruce(ctx, x, gy, h, o) {
			var r = mulberry32(o.seed);
			function Rr(a, b) { return a + (b - a) * r(); }
			var hz = o.haze || 0;
			var snow = o.snow == null ? 1 : o.snow;
			function C(c, a) { return rgba(mix(c, P.haze, hz), a); }
			var top = gy - h, i;
			var baseHW = h * (o.width || Rr(0.2, 0.25));

			ctx.fillStyle = C(P.bark);
			ctx.beginPath();
			ctx.moveTo(x - h * 0.006, top + h * 0.06);
			ctx.lineTo(x + h * 0.006, top + h * 0.06);
			ctx.lineTo(x + h * 0.026, gy + 2);
			ctx.lineTo(x - h * 0.026, gy + 2);
			ctx.closePath();
			ctx.fill();

			var n = Math.round(8 + h / 8.5), tiers = [];
			var gap = h * 0.93 / (n - 1);
			for (i = 0; i < n; i++) {
				var t = i / (n - 1);
				var hw = baseHW * (0.07 + 0.93 * Math.pow(t, 0.9));
				var odd = r();
				var k1 = Rr(0.62, 1.15), k2 = Rr(0.62, 1.15);
				if (odd < 0.12) k1 *= 1.25; else if (odd < 0.24) k2 *= 1.25; else if (odd < 0.32) { k1 *= 0.6; k2 *= 0.75; }
				tiers.push({
					t: t,
					y: top + h * 0.06 + t * h * 0.93 + Rr(-0.35, 0.35) * gap,
					L1: hw * k1,
					L2: hw * k2,
					dl: 0, dr: 0
				});
			}
			tiers.forEach(function (T) {
				T.dl = T.L1 * Rr(0.26, 0.46) + gap * 0.3;
				T.dr = T.L2 * Rr(0.26, 0.46) + gap * 0.3;
			});
			/* dense dark interior, so gaps between layers look deep, not see-through */
			ctx.fillStyle = C(mix(P.needleDark, [0, 0, 0], 0.22));
			ctx.beginPath();
			ctx.moveTo(x, top + h * 0.05);
			for (i = 0; i < n; i++) ctx.lineTo(x + tiers[i].L2 * 0.72, tiers[i].y + tiers[i].dr * 0.45 + gap * 0.4);
			ctx.lineTo(x + tiers[n - 1].L2 * 0.5, gy + 1);
			ctx.lineTo(x - tiers[n - 1].L1 * 0.5, gy + 1);
			for (i = n - 1; i >= 0; i--) ctx.lineTo(x - tiers[i].L1 * 0.72, tiers[i].y + tiers[i].dl * 0.45 + gap * 0.4);
			ctx.closePath();
			ctx.fill();
			for (i = n - 1; i >= 0; i--) skirt(tiers[i]);

			ctx.strokeStyle = C(P.needleDark);
			ctx.lineWidth = Math.max(0.4, h * 0.006);
			ctx.beginPath();
			ctx.moveTo(x, top + h * 0.08);
			ctx.lineTo(x + h * 0.002, top - h * 0.015);
			ctx.stroke();
			var capL = h * 0.012 * snow;
			pad(ctx, [[x - capL * 0.9, top + capL * 1.4], [x, top - capL * 0.2], [x + capL * 0.9, top + capL * 1.6]], capL, { haze: hz, rand: r, lit: 0.9 });

			function skirt(T) {
				var th = gap * Rr(0.55, 0.75) * (0.85 + 0.35 * T.t);
				var dl = T.dl, dr = T.dr;
				var N = Math.max(8, Math.round((T.L1 + T.L2) / 1.8)), s, p;
				var e = [];
				for (s = 0; s <= N; s++) {
					var xx = x - T.L1 + (s / N) * (T.L1 + T.L2);
					var side = xx < x ? (x - xx) / T.L1 : (xx - x) / T.L2;
					var droop = (xx < x ? dl : dr) * Math.pow(side, 1.6);
					e.push([xx, T.y + droop - gap * 0.3 * (1 - side) + Rr(-0.08, 0.08) * gap, side]);
				}
				/* needles */
				ctx.beginPath();
				ctx.moveTo(e[0][0], e[0][1]);
				for (s = 1; s <= N; s++) ctx.lineTo(e[s][0], e[s][1]);
				for (s = N; s >= 0; s--) {
					p = e[s];
					var dep = th * (1 - 0.6 * p[2] * p[2]) * (s % 2 ? Rr(0.4, 0.8) : Rr(0.8, 1.35));
					ctx.lineTo(p[0] + Rr(-0.5, 0.5), p[1] + dep);
				}
				ctx.closePath();
				var g = ctx.createLinearGradient(x - T.L1, 0, x + T.L2, 0);
				g.addColorStop(0, C(P.needleMid));
				g.addColorStop(0.45, C(P.needleDark));
				g.addColorStop(1, C(mix(P.needleDark, [0, 0, 0], 0.25)));
				ctx.fillStyle = g;
				ctx.fill();
				ctx.lineWidth = Math.max(0.26, h * 0.0024);
				ctx.strokeStyle = C(P.needleDark, 0.9);
				ctx.beginPath();
				for (s = 0; s <= N; s++) {
					p = e[s];
					var d2 = th * (1 - 0.6 * p[2] * p[2]);
					for (var q = 0; q < 2; q++) {
						var bx = p[0] + Rr(-0.9, 0.9), by = p[1] + d2 * Rr(0.6, 1.0), len = th * Rr(0.3, 0.75);
						var dir = (p[0] < x ? -1 : 1) * Rr(0, 0.45);
						ctx.moveTo(bx, by);
						ctx.lineTo(bx + dir * len, by + len);
					}
				}
				ctx.stroke();
				ctx.strokeStyle = C(P.needleLit, 0.5);
				ctx.beginPath();
				for (s = 0; s < N * 0.45; s++) {
					if (r() < 0.55) continue;
					p = e[s];
					ctx.moveTo(p[0], p[1] + th * 0.35);
					ctx.lineTo(p[0] - Rr(0.3, 1.2), p[1] + th * Rr(0.55, 0.9));
				}
				ctx.stroke();
				/* flecks of snow caught in the needles */
				ctx.fillStyle = C(P.snowMid, 0.8);
				for (s = 0; s < N * 0.25; s++) {
					p = e[Math.floor(r() * (N + 1))];
					ctx.fillRect(p[0] + Rr(-1, 1), p[1] + th * Rr(0.3, 0.8), Rr(0.4, 0.9), Rr(0.3, 0.6));
				}
				/* the snow pad, sometimes broken where some has slid off */
				var load = snow * gap * Rr(0.48, 0.95) * (0.8 + 0.4 * T.t);
				if (r() < 0.1) load *= 0.45;
				if (load < 0.2) return;
				var s0 = Math.round(N * Rr(0, 0.1)), s1 = Math.round(N * Rr(0.86, 1)), segs = [], cuts = 0;
				var roll = r();
				if (N > 14) cuts = roll < 0.15 ? 2 : roll < 0.6 ? 1 : 0;
				var marks = [s0];
				for (var c2 = 0; c2 < cuts; c2++) marks.push(Math.round(s0 + (s1 - s0) * (c2 + Rr(0.3, 0.7)) / (cuts + 0.0 + 1) ));
				marks.push(s1);
				for (c2 = 0; c2 < marks.length - 1; c2++) {
					var w2 = c2 ? Math.max(1, Math.round(N * Rr(0.03, 0.08))) : 0;
					segs.push([marks[c2] + w2, marks[c2 + 1] - (c2 < marks.length - 2 ? 1 : 0)]);
				}
				segs.forEach(function (sg) {
					if (sg[1] - sg[0] < 2) return;
					pad(ctx, e.slice(sg[0], sg[1] + 1).map(function (pt) { return [pt[0], pt[1] + gap * 0.05]; }),
						load, { haze: hz, rand: r, lit: 0.95, cool: x + T.L2 * 0.15 });
				});
			}
		}

		/* ------------------------------------------------------------ far forest */
		function farForest(ctx) {
			var r = mulberry32(seed + 101);
			function Rr(a, b) { return a + (b - a) * r(); }
			for (var x = -20; x < W + 20; x += Rr(2.2, 5.5)) {
				var dens = 0.5 + 0.9 * fbm(nF, x / 170, 3);
				if (dens < 0.32 && r() < 0.8) continue;
				var h = (7 + 20 * Math.max(0.2, dens)) * Rr(0.6, 1.25);
				var base = yFar(x) + Rr(1, 5);
				var col = mix(P.far, P.haze, Rr(0, 0.35));
				var hw = h * Rr(0.16, 0.23), tiers = 3 + Math.floor(h / 5), i;
				ctx.fillStyle = rgba(col);
				ctx.beginPath();
				ctx.moveTo(x, base - h);
				for (i = 1; i <= tiers; i++) {
					var t = i / tiers;
					ctx.lineTo(x + hw * t * Rr(0.95, 1.2), base - h + h * t);
					if (i < tiers) ctx.lineTo(x + hw * t * 0.55, base - h + h * t + h * 0.03);
				}
				for (i = tiers; i >= 1; i--) {
					var t2 = i / tiers;
					if (i < tiers) ctx.lineTo(x - hw * t2 * 0.55, base - h + h * t2 + h * 0.03);
					ctx.lineTo(x - hw * t2 * Rr(0.95, 1.2), base - h + h * t2);
				}
				ctx.closePath();
				ctx.fill();
				/* flecks of snow caught on the far branches */
				ctx.fillStyle = rgba(P.farSnow, 0.75);
				for (i = 0; i < h / 3; i++) {
					var tt = Rr(0.15, 0.95);
					ctx.fillRect(x + Rr(-hw, hw) * tt, base - h + h * tt, Rr(0.7, 1.6), 0.55);
				}
			}
		}

		/* ------------------------------------------------------------ snowman */
		function snowman(ctx, x, gy, s, sd) {
			var r = mulberry32(sd);
			function Rr(a, b) { return a + (b - a) * r(); }
			var r1 = 27 * s, r2 = 19.5 * s, r3 = 14.5 * s;
			var c1 = [x, gy - r1 * 0.9];
			var c2 = [x + 1.5 * s, c1[1] - (r1 * 0.82 + r2 * 0.8)];
			var c3 = [x + 2.2 * s, c2[1] - (r2 * 0.82 + r3 * 0.85)];
			twig(ctx, c2[0] - r2 * 0.72, c2[1] - r2 * 0.05, Math.PI + 0.5, 36 * s, 2.3 * s, r, 0);
			twig(ctx, c2[0] + r2 * 0.72, c2[1] - r2 * 0.12, -0.36, 32 * s, 2.1 * s, r, 0);
			ball(ctx, c1, r1, r, 0.9);
			contact(ctx, c1, r1, c2, r2);
			ball(ctx, c2, r2, r);
			for (var i = 0; i < 3; i++) coal(ctx, c2[0] + Rr(-0.7, 0.7) * s, c2[1] - r2 * 0.4 + i * r2 * 0.36, 2.1 * s, r);
			contact(ctx, c2, r2, c3, r3);
			ball(ctx, c3, r3, r);
			coal(ctx, c3[0] - r3 * 0.36, c3[1] - r3 * 0.2, 1.7 * s, r);
			coal(ctx, c3[0] + r3 * 0.3, c3[1] - r3 * 0.22, 1.7 * s, r);
			for (i = 0; i < 5; i++) {
				var a = Math.PI * (0.27 + i * 0.115 + Rr(-0.02, 0.02));
				coal(ctx, c3[0] + Math.cos(a) * r3 * 0.52 - r3 * 0.02, c3[1] + Math.sin(a) * r3 * 0.44 + r3 * 0.1 + Rr(-0.3, 0.3) * s, 0.85 * s, r);
			}
			carrot(ctx, c3[0] + r3 * 0.02, c3[1] + r3 * 0.08, 13 * s, 2.5 * s, 0.16, c3, r3);
			scarf(ctx, c3, r3, s, r);
			hat(ctx, c3, r3, s, r);
		}
		function ball(ctx, c, rad, r, squash) {
			var pts = [], n = 44, ph = [r() * 6.28, r() * 6.28, r() * 6.28], i, sq = squash || 0.95;
			for (i = 0; i < n; i++) {
				var a = i / n * Math.PI * 2;
				var rr = rad * (1 + 0.045 * Math.sin(a * 2 + ph[0]) + 0.025 * Math.sin(a * 3 + ph[1]) +
					0.012 * Math.sin(a * 9 + ph[2]) + (r() - 0.5) * 0.022);
				pts.push([c[0] + Math.cos(a) * rr, c[1] + Math.sin(a) * rr * sq]);
			}
			ctx.save();
			ctx.beginPath();
			smooth(ctx, pts, true);
			var g = ctx.createRadialGradient(c[0] - rad * 0.42, c[1] - rad * 0.48, rad * 0.04, c[0] - rad * 0.1, c[1] - rad * 0.08, rad * 1.16);
			g.addColorStop(0, rgba(P.snowLit));
			g.addColorStop(0.38, rgba(P.snowMid));
			g.addColorStop(0.74, rgba(mix(P.snowMid, P.snowShade, 0.75)));
			g.addColorStop(1, rgba(P.snowDeep));
			ctx.fillStyle = g;
			ctx.fill();
			ctx.clip();
			/* light bounced up off the ground onto the underside */
			var b = ctx.createRadialGradient(c[0] + rad * 0.1, c[1] + rad * 1.3, rad * 0.2, c[0], c[1] + rad * 1.15, rad * 0.9);
			b.addColorStop(0, rgba(P.snowMid, 0.5));
			b.addColorStop(1, rgba(P.snowMid, 0));
			ctx.fillStyle = b;
			ctx.fillRect(c[0] - rad * 1.3, c[1] - rad * 1.3, rad * 2.6, rad * 2.6);
			/* rolled, packed snow: soft hollows, faint rolling arcs, and clumps
			   that catch the light with a sliver of shade beneath */
			for (i = 0; i < rad * 2.4; i++) {
				var ang = r() * 6.283, d = Math.sqrt(r()) * rad * 0.95, sz = rad * (0.03 + r() * 0.1);
				ctx.fillStyle = rgba(P.snowShade, 0.07 + r() * 0.12);
				ctx.beginPath();
				ctx.ellipse(c[0] + Math.cos(ang) * d, c[1] + Math.sin(ang) * d, sz * 1.6, sz, r() * 3, 0, Math.PI * 2);
				ctx.fill();
			}
			ctx.lineWidth = rad * 0.025;
			for (i = 0; i < 5; i++) {
				ctx.strokeStyle = rgba(P.snowShade, 0.12 + r() * 0.12);
				ctx.beginPath();
				ctx.ellipse(c[0] + (r() - 0.5) * rad * 0.2, c[1] + (r() - 0.5) * rad * 0.3, rad * (0.55 + r() * 0.4),
					rad * (0.12 + r() * 0.3), (r() - 0.5) * 0.5, r() * 3, 3 + r() * 3);
				ctx.stroke();
			}
			for (i = 0; i < rad * 0.22; i++) {
				var a2 = r() * 6.283, d2 = Math.sqrt(r()) * rad * 0.85, s3 = rad * (0.025 + r() * 0.045);
				var px = c[0] + Math.cos(a2) * d2, py = c[1] + Math.sin(a2) * d2;
				var litK = Math.max(0, -(Math.cos(a2) * 0.6 + Math.sin(a2) * 0.8));
				ctx.fillStyle = rgba(P.snowDeep, 0.1);
				ctx.beginPath();
				ctx.ellipse(px + s3 * 0.4, py + s3 * 0.6, s3 * 1.2, s3 * 0.8, 0, 0, Math.PI * 2);
				ctx.fill();
				ctx.fillStyle = rgba(mix(P.snowMid, P.snowLit, 0.4 + 0.6 * litK), 0.4);
				ctx.beginPath();
				ctx.ellipse(px, py, s3 * 1.2, s3 * 0.85, r(), 0, Math.PI * 2);
				ctx.fill();
			}
			ctx.restore();
			/* odd lumps stuck to the outline, so the silhouette is not a perfect curve */
			for (i = 0; i < 0; i++) {
				var a3 = Math.PI + r() * Math.PI;
				var ex = c[0] + Math.cos(a3) * rad * 0.98, ey = c[1] + Math.sin(a3) * rad * sq * 0.98, s4 = rad * (0.03 + r() * 0.04);
				ctx.fillStyle = rgba(mix(P.snowMid, P.snowLit, Math.cos(a3) < 0 ? 0.6 : 0.1));
				ctx.beginPath();
				ctx.ellipse(ex, ey, s4 * 1.4, s4, a3 + Math.PI / 2, 0, Math.PI * 2);
				ctx.fill();
			}
		}
		function contact(ctx, lower, lr, upper, ur) {
			var y = upper[1] + ur * 0.8;
			ctx.save();
			ctx.beginPath();
			ctx.arc(lower[0], lower[1], lr, 0, Math.PI * 2);
			ctx.clip();
			var g = ctx.createRadialGradient(upper[0] + ur * 0.12, y, ur * 0.1, upper[0] + ur * 0.12, y, ur * 1.05);
			g.addColorStop(0, rgba(P.snowDeep, 0.85));
			g.addColorStop(0.6, rgba(P.snowDeep, 0.35));
			g.addColorStop(1, rgba(P.snowDeep, 0));
			ctx.fillStyle = g;
			ctx.beginPath();
			ctx.ellipse(upper[0] + ur * 0.12, y, ur * 1.05, ur * 0.42, 0, 0, Math.PI * 2);
			ctx.fill();
			ctx.restore();
		}
		function coal(ctx, x, y, rr, r) {
			ctx.fillStyle = rgba(P.snowDeep, 0.5);
			ctx.beginPath();
			ctx.ellipse(x + rr * 0.35, y + rr * 0.45, rr * 1.05, rr * 0.8, 0, 0, Math.PI * 2);
			ctx.fill();
			var pts = [], n = 7, i;
			for (i = 0; i < n; i++) {
				var a = (i + r() * 0.6) / n * Math.PI * 2, q = rr * (0.75 + r() * 0.4);
				pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q]);
			}
			ctx.fillStyle = rgba(P.coal);
			ctx.beginPath();
			ctx.moveTo(pts[0][0], pts[0][1]);
			for (i = 1; i < n; i++) ctx.lineTo(pts[i][0], pts[i][1]);
			ctx.closePath();
			ctx.fill();
			ctx.fillStyle = rgba(P.coalHi, 0.7);
			ctx.beginPath();
			ctx.arc(x - rr * 0.3, y - rr * 0.35, rr * 0.28, 0, Math.PI * 2);
			ctx.fill();
		}
		function carrot(ctx, bx, by, len, w, ang, head, hr) {
			ctx.save();
			ctx.beginPath();
			ctx.arc(head[0], head[1], hr, 0, Math.PI * 2);
			ctx.clip();
			ctx.fillStyle = rgba(P.snowDeep, 0.45);
			ctx.beginPath();
			ctx.ellipse(bx + len * 0.32, by + w * 1.7, len * 0.45, w * 0.7, ang + 0.15, 0, Math.PI * 2);
			ctx.fill();
			ctx.restore();
			ctx.save();
			ctx.translate(bx, by);
			ctx.rotate(ang);
			ctx.beginPath();
			ctx.moveTo(0, -w);
			ctx.quadraticCurveTo(len * 0.5, -w * 0.75, len, -w * 0.05);
			ctx.quadraticCurveTo(len * 1.02, w * 0.05, len * 0.98, w * 0.12);
			ctx.quadraticCurveTo(len * 0.5, w * 0.85, 0, w);
			ctx.closePath();
			var g = ctx.createLinearGradient(0, -w, 0, w);
			g.addColorStop(0, rgba(P.carrotHi));
			g.addColorStop(0.45, rgba(P.carrot));
			g.addColorStop(1, rgba(P.carrotLo));
			ctx.fillStyle = g;
			ctx.fill();
			ctx.strokeStyle = rgba(P.carrotLo, 0.8);
			ctx.lineWidth = Math.max(0.3, w * 0.14);
			for (var i = 1; i <= 4; i++) {
				var u = i / 5.2, hw = w * (1 - u * 0.9);
				ctx.beginPath();
				ctx.moveTo(len * u - hw * 0.2, -hw * 0.9);
				ctx.quadraticCurveTo(len * u + hw * 0.25, 0, len * u - hw * 0.1, hw * 0.9);
				ctx.stroke();
			}
			ctx.restore();
		}
		function scarf(ctx, c3, r3, s, r) {
			var jy = c3[1] + r3 * 0.86, hw = r3 * 1.0, x0 = c3[0] - hw, x1 = c3[0] + hw;
			var top = 2.6 * s, bot = 3.4 * s, sag = 2.0 * s, i;
			ctx.save();
			ctx.beginPath();
			ctx.moveTo(x0, jy - top);
			ctx.quadraticCurveTo(c3[0], jy - top + sag * 2, x1, jy - top);
			ctx.lineTo(x1 + 0.6 * s, jy + bot);
			ctx.quadraticCurveTo(c3[0], jy + bot + sag * 2, x0 - 0.6 * s, jy + bot);
			ctx.closePath();
			var g = ctx.createLinearGradient(0, jy - top, 0, jy + bot + sag * 2);
			g.addColorStop(0, rgba(P.wool));
			g.addColorStop(1, rgba(P.woolLo));
			ctx.fillStyle = g;
			ctx.fill();
			ctx.clip();
			ctx.strokeStyle = rgba(P.woolLo, 0.35);
			ctx.lineWidth = 0.35 * s;
			for (var xx = x0; xx < x1; xx += 1.3 * s) {
				var off = sag * 2 * (1 - Math.pow((xx - c3[0]) / hw, 2));
				ctx.beginPath();
				ctx.moveTo(xx, jy - top + off * 0.5);
				ctx.lineTo(xx + 0.5 * s, jy + bot + off * 0.5);
				ctx.stroke();
			}
			var sh = ctx.createLinearGradient(x0, 0, x1, 0);
			sh.addColorStop(0, rgba(P.wool, 0));
			sh.addColorStop(1, rgba(P.woolLo, 0.55));
			ctx.fillStyle = sh;
			ctx.fillRect(x0 - 2, jy - top - 2, hw * 2 + 4, top + bot + sag * 2 + 4);
			ctx.restore();

			/* the knot and the tail hanging down the chest */
			var tx = c3[0] + hw * 0.38, ty = jy + bot * 0.4, tl = 21 * s, tw = 4.2 * s;
			ctx.fillStyle = rgba(P.snowDeep, 0.35);
			ctx.beginPath();
			ctx.ellipse(tx + tw * 0.9, ty + tl * 0.5, tw * 0.7, tl * 0.48, -0.08, 0, Math.PI * 2);
			ctx.fill();
			ctx.beginPath();
			ctx.moveTo(tx - tw * 0.5, ty);
			ctx.bezierCurveTo(tx - tw * 0.2, ty + tl * 0.35, tx - tw * 0.9, ty + tl * 0.7, tx - tw * 0.4, ty + tl);
			ctx.lineTo(tx + tw * 0.65, ty + tl * 0.97);
			ctx.bezierCurveTo(tx + tw * 0.2, ty + tl * 0.68, tx + tw * 0.95, ty + tl * 0.35, tx + tw * 0.55, ty);
			ctx.closePath();
			var tg = ctx.createLinearGradient(tx - tw, 0, tx + tw, 0);
			tg.addColorStop(0, rgba(P.wool));
			tg.addColorStop(1, rgba(P.woolLo));
			ctx.fillStyle = tg;
			ctx.fill();
			ctx.save();
			ctx.clip();
			ctx.strokeStyle = rgba(P.woolLo, 0.35);
			ctx.lineWidth = 0.35 * s;
			for (i = -3; i <= 3; i++) {
				ctx.beginPath();
				ctx.moveTo(tx + i * tw * 0.28, ty);
				ctx.lineTo(tx + i * tw * 0.28 - tw * 0.1, ty + tl);
				ctx.stroke();
			}
			ctx.restore();
			ctx.strokeStyle = rgba(P.wool);
			ctx.lineWidth = 0.45 * s;
			ctx.beginPath();
			for (i = 0; i <= 5; i++) {
				var fx = tx - tw * 0.4 + i * tw * 0.21, fy = ty + tl * 0.985 - i * 0.04 * s;
				ctx.moveTo(fx, fy);
				ctx.lineTo(fx + (r() - 0.5) * 0.6 * s, fy + 2.4 * s);
			}
			ctx.stroke();
			var kg = ctx.createRadialGradient(tx - 0.6 * s, ty - 0.6 * s, 0.2 * s, tx, ty, 3 * s);
			kg.addColorStop(0, rgba(P.wool));
			kg.addColorStop(1, rgba(P.woolLo));
			ctx.fillStyle = kg;
			ctx.beginPath();
			ctx.ellipse(tx, ty, 2.8 * s, 2.3 * s, 0.3, 0, Math.PI * 2);
			ctx.fill();
		}
		function hat(ctx, c3, r3, s, r) {
			ctx.save();
			ctx.translate(c3[0] + r3 * 0.05, c3[1] - r3 * 0.56);
			ctx.rotate(-0.13);
			var w = r3 * 0.98, i;
			ctx.beginPath();
			ctx.moveTo(-w, 0);
			ctx.bezierCurveTo(-w * 1.04, -r3 * 1.3, w * 1.04, -r3 * 1.3, w, 0);
			ctx.closePath();
			var g = ctx.createLinearGradient(-w, 0, w, 0);
			g.addColorStop(0, rgba(P.knitHi));
			g.addColorStop(0.5, rgba(P.knit));
			g.addColorStop(1, rgba(P.knitLo));
			ctx.fillStyle = g;
			ctx.fill();
			ctx.save();
			ctx.clip();
			ctx.strokeStyle = rgba(P.knitLo, 0.5);
			ctx.lineWidth = 0.45 * s;
			for (i = -6; i <= 6; i++) {
				ctx.beginPath();
				ctx.moveTo(i * w / 6.5, 0);
				ctx.quadraticCurveTo(i * w / 9, -r3 * 0.6, i * w / 30, -r3 * 0.98);
				ctx.stroke();
			}
			ctx.restore();
			ctx.beginPath();
			ctx.moveTo(-w * 1.05, 0.8 * s);
			ctx.quadraticCurveTo(0, 2.6 * s, w * 1.05, 0.8 * s);
			ctx.lineTo(w * 1.03, -3.6 * s);
			ctx.quadraticCurveTo(0, -2.0 * s, -w * 1.03, -3.6 * s);
			ctx.closePath();
			var cg = ctx.createLinearGradient(-w, 0, w, 0);
			cg.addColorStop(0, rgba(mix(P.knitHi, [255, 255, 255], 0.08)));
			cg.addColorStop(0.5, rgba(P.knit));
			cg.addColorStop(1, rgba(P.knitLo));
			ctx.fillStyle = cg;
			ctx.fill();
			ctx.strokeStyle = rgba(P.knitLo, 0.6);
			ctx.lineWidth = 0.4 * s;
			for (i = -9; i <= 9; i++) {
				var rx = i * w / 9;
				ctx.beginPath();
				ctx.moveTo(rx, -3.2 * s + Math.abs(i) * 0.02 * s);
				ctx.lineTo(rx, 1.4 * s - Math.abs(i) * 0.08 * s);
				ctx.stroke();
			}
			var py = -r3 * 1.0;
			for (i = 0; i < 170; i++) {
				var a = r() * 6.283, l = (2.4 + r() * 2.2) * s;
				var low = Math.sin(a) > 0.2 || Math.cos(a) > 0.5;
				ctx.strokeStyle = rgba(low && r() < 0.6 ? P.pomLo : P.pom, 0.9);
				ctx.lineWidth = 0.5 * s;
				ctx.beginPath();
				ctx.moveTo(Math.cos(a) * l * 0.2, py + Math.sin(a) * l * 0.2);
				ctx.lineTo(Math.cos(a) * l, py + Math.sin(a) * l);
				ctx.stroke();
			}
			ctx.restore();
		}
		function twig(ctx, x, y, ang, len, w, r, depth, col, colHi) {
			col = col || P.twig;
			colHi = colHi || P.twigHi;
			var pts = [[x, y]], n = 6, a = ang, i;
			for (i = 1; i <= n; i++) {
				a += (r() - 0.5) * 0.35;
				var p = pts[i - 1];
				pts.push([p[0] + Math.cos(a) * len / n, p[1] + Math.sin(a) * len / n]);
			}
			ctx.lineCap = 'round';
			for (i = 0; i < n; i++) {
				ctx.strokeStyle = rgba(col);
				ctx.lineWidth = w * (1 - (i / n) * 0.75);
				ctx.beginPath();
				ctx.moveTo(pts[i][0], pts[i][1]);
				ctx.lineTo(pts[i + 1][0], pts[i + 1][1]);
				ctx.stroke();
			}
			ctx.strokeStyle = rgba(colHi, 0.5);
			ctx.lineWidth = w * 0.28;
			ctx.beginPath();
			ctx.moveTo(pts[0][0], pts[0][1] - w * 0.25);
			for (i = 1; i <= n; i++) ctx.lineTo(pts[i][0], pts[i][1] - w * 0.25 * (1 - i / n));
			ctx.stroke();
			ctx.lineCap = 'butt';
			if (depth < 2) {
				var k = depth === 0 ? 3 : 1;
				for (i = 0; i < k; i++) {
					var at = 2 + Math.floor(r() * (n - 2)), side = r() < 0.5 ? -1 : 1;
					twig(ctx, pts[at][0], pts[at][1], ang + side * (0.5 + r() * 0.5), len * (0.28 + r() * 0.2), w * 0.5, r, depth + 1, col, colHi);
				}
			}
		}

		/* ------------------------------------------------------------ fence */
		function post(ctx, x, gy, h, w, r) {
			function Rr(a, b) { return a + (b - a) * r(); }
			var top = gy - h, i;
			var pts = [[x - w * 0.5, gy + 3], [x - w * 0.47, top + w * 0.35], [x - w * 0.3, top + w * 0.06],
				[x + w * 0.05, top], [x + w * 0.38, top + w * 0.12], [x + w * 0.5, top + w * 0.4], [x + w * 0.52, gy + 3]];
			ctx.save();
			ctx.beginPath();
			ctx.moveTo(pts[0][0], pts[0][1]);
			for (i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
			ctx.closePath();
			var g = ctx.createLinearGradient(x - w * 0.5, 0, x + w * 0.5, 0);
			g.addColorStop(0, rgba(P.woodHi));
			g.addColorStop(0.35, rgba(P.wood));
			g.addColorStop(1, rgba(P.woodLo));
			ctx.fillStyle = g;
			ctx.fill();
			ctx.clip();
			for (i = 0; i < 8; i++) {
				var gx = x - w * 0.45 + r() * w * 0.9;
				ctx.strokeStyle = rgba(r() < 0.6 ? P.woodLo : P.woodHi, 0.25 + r() * 0.3);
				ctx.lineWidth = 0.25 + r() * 0.45;
				ctx.beginPath();
				ctx.moveTo(gx, top);
				ctx.bezierCurveTo(gx + Rr(-1, 1), top + h * 0.3, gx + Rr(-1.2, 1.2), top + h * 0.7, gx + Rr(-1, 1), gy + 3);
				ctx.stroke();
			}
			ctx.fillStyle = rgba(P.woodLo, 0.35);
			ctx.beginPath();
			ctx.ellipse(x + Rr(-w * 0.2, w * 0.2), top + h * Rr(0.3, 0.6), w * 0.12, w * 0.2, 0, 0, Math.PI * 2);
			ctx.fill();
			ctx.restore();
			var cw = w * 0.64;
			pad(ctx, [[x - cw, top + w * 0.34], [x - w * 0.3, top + w * 0.03], [x + w * 0.05, top - w * 0.02],
				[x + w * 0.35, top + w * 0.08], [x + cw, top + w * 0.38]], w * 0.66, { rand: r, lit: 0.95, cool: x });
		}
		function rail(ctx, a, b, th, r) {
			var sag = Math.abs(b[0] - a[0]) * 0.022, n = 16, top = [], bot = [], i;
			for (i = 0; i <= n; i++) {
				var u = i / n, x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u + Math.sin(u * Math.PI) * sag;
				var t = th * (1 + (u * (b[2] - 1))) * (1 + (r() - 0.5) * 0.1);
				top.push([x, y - t * 0.5]);
				bot.push([x, y + t * 0.5]);
			}
			ctx.beginPath();
			ctx.moveTo(top[0][0], top[0][1]);
			for (i = 1; i <= n; i++) ctx.lineTo(top[i][0], top[i][1]);
			for (i = n; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
			ctx.closePath();
			var g = ctx.createLinearGradient(0, a[1] - th * 0.6, 0, a[1] + th * 0.6);
			g.addColorStop(0, rgba(P.woodHi));
			g.addColorStop(0.45, rgba(P.wood));
			g.addColorStop(1, rgba(P.woodLo));
			ctx.fillStyle = g;
			ctx.fill();
			ctx.strokeStyle = rgba(P.woodLo, 0.4);
			ctx.lineWidth = 0.3;
			ctx.beginPath();
			for (var k = 0; k < 3; k++) {
				var f = 0.3 + k * 0.2;
				for (i = 0; i <= n; i++) {
					var px = top[i][0], py = top[i][1] + (bot[i][1] - top[i][1]) * f;
					if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
				}
			}
			ctx.stroke();
			var line = top.map(function (q) { return [q[0], q[1] + th * 0.06]; }), cut = Math.round(n * (0.3 + r() * 0.4));
			if (r() < 0.5) {
				pad(ctx, line.slice(0, cut - 1), th * 0.66, { rand: r, lit: 0.9 });
				pad(ctx, line.slice(cut + 1), th * 0.6, { rand: r, lit: 0.9 });
			} else {
				pad(ctx, line, th * 0.66, { rand: r, lit: 0.9 });
			}
		}
		function cardinal(ctx, x, y, s) {
			ctx.save();
			ctx.translate(x, y);
			ctx.scale(s, s);
			/* tail */
			ctx.fillStyle = rgba(P.birdLo);
			ctx.beginPath();
			ctx.moveTo(3, -5);
			ctx.quadraticCurveTo(9, -2, 12.5, 4.5);
			ctx.lineTo(10.2, 5.4);
			ctx.quadraticCurveTo(6.5, 0.5, 1.5, -2.5);
			ctx.closePath();
			ctx.fill();
			/* body */
			var g = ctx.createRadialGradient(-2.5, -8, 0.5, -1, -6, 7.5);
			g.addColorStop(0, rgba(P.birdHi));
			g.addColorStop(0.55, rgba(P.bird));
			g.addColorStop(1, rgba(P.birdLo));
			ctx.fillStyle = g;
			ctx.beginPath();
			ctx.ellipse(-0.5, -6, 6.2, 4.6, -0.35, 0, Math.PI * 2);
			ctx.fill();
			/* head and crest */
			ctx.beginPath();
			ctx.arc(-5, -10.4, 3.4, 0, Math.PI * 2);
			ctx.fill();
			ctx.beginPath();
			ctx.moveTo(-6.6, -12.6);
			ctx.quadraticCurveTo(-4.5, -17.5, -1.6, -16.2);
			ctx.quadraticCurveTo(-2.6, -13.5, -2.3, -11.2);
			ctx.closePath();
			ctx.fill();
			/* wing */
			ctx.fillStyle = rgba(P.birdLo, 0.85);
			ctx.beginPath();
			ctx.moveTo(-2.5, -7.5);
			ctx.quadraticCurveTo(3, -8.5, 5.5, -3.5);
			ctx.quadraticCurveTo(1, -2.5, -2.5, -7.5);
			ctx.fill();
			ctx.strokeStyle = rgba(P.birdHi, 0.5);
			ctx.lineWidth = 0.35;
			ctx.beginPath();
			ctx.moveTo(-1, -6.6); ctx.lineTo(4, -4.4);
			ctx.moveTo(0, -7.4); ctx.lineTo(4.6, -5.2);
			ctx.stroke();
			/* black mask and the stout orange beak */
			ctx.fillStyle = rgba(P.mask);
			ctx.beginPath();
			ctx.moveTo(-8.6, -11.6);
			ctx.quadraticCurveTo(-6.4, -12.4, -4.8, -10.8);
			ctx.quadraticCurveTo(-5.6, -8.2, -7.6, -8.4);
			ctx.closePath();
			ctx.fill();
			ctx.fillStyle = rgba(P.beak);
			ctx.beginPath();
			ctx.moveTo(-7.8, -11.4);
			ctx.lineTo(-10.6, -10.2);
			ctx.lineTo(-7.8, -9.1);
			ctx.closePath();
			ctx.fill();
			ctx.fillStyle = rgba([255, 255, 255], 0.7);
			ctx.beginPath();
			ctx.arc(-6.1, -10.9, 0.28, 0, Math.PI * 2);
			ctx.fill();
			ctx.restore();
		}

		/* ------------------------------------------------------------ rocks, grass */
		/* A buried shrub: red-osier dogwood stems poking out of a heap of snow */
		function bush(ctx, x, gy, w, r) {
			var stems = 8 + Math.round(w / 5);
			for (var i = 0; i < stems; i++) {
				var bx = x + (r() - 0.5) * w * 0.75;
				twig(ctx, bx, gy - w * 0.04, -Math.PI / 2 + (r() - 0.5) * 1.6, w * (0.3 + r() * 0.45), 0.7 + r() * 0.5, r, 1, P.stem, P.stemHi);
			}
			mound(ctx, x, gy + 1, w * 0.8, w * 0.2, r);
		}
		function grass(ctx, x, gy, n, r) {
			for (var i = 0; i < n; i++) {
				var bx = x + (r() - 0.5) * 20, by = gy + r() * 3, hh = 6 + r() * 18, lean = (r() - 0.5) * 7;
				ctx.strokeStyle = rgba(mix(P.grass, P.grassLo, r()), 0.9);
				ctx.lineWidth = 0.4 + r() * 0.4;
				ctx.beginPath();
				ctx.moveTo(bx, by);
				ctx.quadraticCurveTo(bx + lean * 0.3, by - hh * 0.6, bx + lean, by - hh);
				ctx.stroke();
				if (r() < 0.45) {
					ctx.fillStyle = rgba(P.grassHead);
					ctx.beginPath();
					ctx.ellipse(bx + lean, by - hh - 1.3, 0.7, 2.0, lean * 0.06, 0, Math.PI * 2);
					ctx.fill();
					if (r() < 0.5) {
						ctx.fillStyle = rgba(P.snowLit);
						ctx.beginPath();
						ctx.arc(bx + lean, by - hh - 2.6, 0.9, 0, Math.PI * 2);
						ctx.fill();
					}
				}
			}
		}

		/* ================================================================ compose */
		/* 1. distant forest on a far ridge, softened by haze */
		var far = layer();
		far.x.fillStyle = rgba(P.farSnow);
		far.x.beginPath();
		far.x.moveTo(-10, H);
		for (var fx = -10; fx <= W + 10; fx += 6) far.x.lineTo(fx, yFar(fx) + 4);
		far.x.lineTo(W + 10, H);
		far.x.closePath();
		far.x.fill();
		farForest(far.x);
		put(far, { blur: 0.9, alpha: 0.92 });

		/* 2. mist settling at the foot of the far forest */
		var mg = main.createLinearGradient(0, 150, 0, 228);
		mg.addColorStop(0, rgba(P.mist, 0));
		mg.addColorStop(0.55, rgba(P.mist, 0.5));
		mg.addColorStop(1, rgba(P.mist, 0.9));
		main.fillStyle = mg;
		main.fillRect(0, 150, W, 80);

		/* 3. middle distance: rolling snowfield with stands of spruce */
		terrain(main, yMid, { top: 200, depth: 70, haze: 0.18, base: 0.75, shadeDepth: 26 });
		var mids = [], clusters = [[30, 170, 5], [500, 700, 7], [1380, 1530, 6], [1640, 1700, 2], [1990, 2150, 5]];
		clusters.forEach(function (cl, ci) {
			for (var k = 0; k < cl[2]; k++) {
				var mx = R(cl[0], cl[1]);
				mids.push({ x: mx, y: yMid(mx) + R(2, 9), h: R(26, 66), sd: seed + 500 + ci * 31 + k });
			}
		});
		mids.sort(function (a, b) { return a.y - b.y; });
		var mid = layer();
		mids.forEach(function (t) {
			spruce(mid.x, t.x, t.y, t.h, { haze: 0.42, seed: t.sd, snow: 1.15 });
			mound(mid.x, t.x + 1, t.y + 1, t.h * 0.2, t.h * 0.03, mulberry32(t.sd + 7), 0.4);
		});
		put(mid, { blur: 0.35 });

		/* 4. foreground */
		terrain(main, yFront, { top: 255, depth: 70, haze: 0, base: 0.55, shadeDepth: 30 });

		var objs = [
			{ k: 'tree', x: 118, d: 16, h: 84 },
			{ k: 'tree', x: 212, d: 30, h: 162 },
			{ k: 'tree', x: 302, d: 22, h: 110 },
			{ k: 'grass', x: 58, d: 34, n: 14 },
			{ k: 'fence', d: 6 },
			{ k: 'bush', x: 772, d: 36, w: 40 },
			{ k: 'grass', x: 836, d: 38, n: 12 },
			{ k: 'snowman', x: 1012, d: 26, s: 1.0 },
			{ k: 'tree', x: 1160, d: 32, h: 58 },
			{ k: 'tree', x: 1248, d: 22, h: 210 },
			{ k: 'tree', x: 1350, d: 15, h: 134 },
			{ k: 'grass', x: 1442, d: 36, n: 16 },
			{ k: 'bush', x: 1594, d: 30, w: 32 },
			{ k: 'grass', x: 1690, d: 38, n: 10 },
			{ k: 'tree', x: 1838, d: 24, h: 172 },
			{ k: 'tree', x: 1926, d: 15, h: 118 },
			{ k: 'tree', x: 1998, d: 9, h: 70 },
			{ k: 'tree', x: 2068, d: 28, h: 146 },
			{ k: 'grass', x: 2128, d: 36, n: 12 }
		];
		/* fence posts run from near (left, big) to far (right, small) */
		var fencePosts = [];
		var fp = [[470, 40, 54, 7.6], [556, 33, 47, 6.8], [632, 27, 41, 6.1], [698, 22, 36, 5.5], [756, 17, 32, 5.0], [806, 13, 28.5, 4.6], [850, 10, 26, 4.3]];
		fp.forEach(function (p) { fencePosts.push({ x: p[0], gy: yFront(p[0]) + p[1], h: p[2], w: p[3] }); });
		objs.forEach(function (o, i) {
			if (o.k === 'fence') o.gy = fencePosts[fencePosts.length - 1].gy;
			else o.gy = yFront(o.x) + o.d;
			o.sd = seed + 900 + i * 13;
		});

		/* cast shadows: low sun from the left, so they fall to the right */
		var sh = layer();
		sh.x.fillStyle = rgba(P.shadow);
		objs.forEach(function (o) {
			var c = sh.x;
			c.beginPath();
			if (o.k === 'tree') {
				var hw = o.h * 0.13;
				c.moveTo(o.x - hw, o.gy);
				c.quadraticCurveTo(o.x + o.h * 0.5, o.gy - o.h * 0.02, o.x + o.h * 1.25, o.gy + o.h * 0.05);
				c.quadraticCurveTo(o.x + o.h * 0.5, o.gy + o.h * 0.09, o.x - hw * 0.6, o.gy + 3);
				c.closePath();
			} else if (o.k === 'snowman') {
				c.ellipse(o.x + 30 * o.s, o.gy + 1.5, 52 * o.s, 6 * o.s, 0.03, 0, Math.PI * 2);
			} else if (o.k === 'bush') {
				c.ellipse(o.x + o.w * 0.55, o.gy + 1, o.w * 0.8, o.w * 0.09, 0, 0, Math.PI * 2);
			} else if (o.k === 'fence') {
				fencePosts.forEach(function (p) {
					c.moveTo(p.x - p.w * 0.4, p.gy);
					c.lineTo(p.x + p.h * 1.1, p.gy + p.h * 0.05);
					c.lineTo(p.x + p.h * 1.1, p.gy + p.h * 0.1);
					c.lineTo(p.x - p.w * 0.4, p.gy + 2.5);
					c.closePath();
				});
			}
			c.fill();
		});
		put(sh, { blur: 2.6, op: 'multiply', alpha: 0.6 });
		/* tighter contact shadow right at the foot of each object */
		var ao = layer();
		ao.x.fillStyle = rgba(P.snowDeep);
		objs.forEach(function (o) {
			var w = o.k === 'tree' ? o.h * 0.16 : o.k === 'snowman' ? 26 * o.s : 0;
			if (!w) return;
			ao.x.beginPath();
			ao.x.ellipse(o.x + w * 0.15, o.gy + 1, w, w * 0.12, 0, 0, Math.PI * 2);
			ao.x.fill();
		});
		put(ao, { blur: 1.6, op: 'multiply', alpha: 0.55 });

		objs.sort(function (a, b) { return a.gy - b.gy; });
		objs.forEach(function (o) {
			var r = mulberry32(o.sd);
			if (o.k === 'tree') {
				spruce(main, o.x, o.gy, o.h, { seed: o.sd, snow: 1 });
				mound(main, o.x + 4, o.gy + 2, o.h * 0.2, o.h * 0.022, r, 0.55);
			} else if (o.k === 'snowman') {
				snowman(main, o.x, o.gy, o.s, o.sd);
				mound(main, o.x + 3, o.gy + 1.5, 38 * o.s, 4 * o.s, r);
			} else if (o.k === 'bush') {
				bush(main, o.x, o.gy, o.w, r);
			} else if (o.k === 'grass') {
				grass(main, o.x, o.gy, o.n, r);
			} else if (o.k === 'fence') {
				for (var i = fencePosts.length - 1; i >= 0; i--) {
					var p = fencePosts[i];
					post(main, p.x, p.gy, p.h, p.w, r);
					if (i > 0) {
						var q = fencePosts[i - 1];
						var scale = p.h / q.h;
						rail(main, [q.x + q.w * 0.3, q.gy - q.h * 0.36, 1], [p.x - p.w * 0.2, p.gy - p.h * 0.36, scale], q.w * 0.8, r);
						rail(main, [q.x + q.w * 0.3, q.gy - q.h * 0.72, 1], [p.x - p.w * 0.2, p.gy - p.h * 0.72, scale], q.w * 0.76, r);
					}
				}
				for (i = 0; i < fencePosts.length; i++) {
					var pp = fencePosts[i];
					mound(main, pp.x + 1, pp.gy + 1.5, pp.w * 1.8, pp.h * 0.06, r, 0.35);
				}
				var c0 = fencePosts[1];
				cardinal(main, c0.x - 0.5, c0.gy - c0.h - c0.w * 0.15, 0.95);
			}
		});

		/* 5. foreground drift lip */
		var lipR = mulberry32(seed + 77);
		main.beginPath();
		main.moveTo(-10, H + 4);
		for (var lx = -10; lx <= W + 10; lx += 4) main.lineTo(lx, yLip(lx));
		main.lineTo(W + 10, H + 4);
		main.closePath();
		var lg = main.createLinearGradient(0, 296, 0, H);
		lg.addColorStop(0, rgba(P.snowLit));
		lg.addColorStop(0.5, rgba(P.snowMid));
		lg.addColorStop(1, rgba(mix(P.snowMid, P.snowShade, 0.35)));
		main.fillStyle = lg;
		main.fill();
		main.strokeStyle = rgba(P.snowShade, 0.55);
		main.lineWidth = 1.4;
		main.save();
		main.clip();
		main.beginPath();
		for (lx = -10; lx <= W + 10; lx += 4) {
			if (lx === -10) main.moveTo(lx, yLip(lx) + 1.4); else main.lineTo(lx, yLip(lx) + 1.4);
		}
		main.filter = 'blur(' + (1.2 * S) + 'px)';
		main.stroke();
		main.restore();

		/* 6. wind ripples and glints in the near snow */
		for (var k = 0; k < 70; k++) {
			var rx = lipR() * W, ry = yFront(rx) + 8 + lipR() * (H - yFront(rx) - 10), rl = 30 + lipR() * 120;
			main.strokeStyle = rgba(P.snowShade, 0.1 + lipR() * 0.1);
			main.lineWidth = 0.5 + lipR() * 0.7;
			main.beginPath();
			main.moveTo(rx, ry);
			main.quadraticCurveTo(rx + rl * 0.5, ry - 1.5 - lipR() * 2, rx + rl, ry + lipR() * 1.5);
			main.stroke();
		}
		for (k = 0; k < 520; k++) {
			var gx = lipR() * W, gy2 = yFront(gx) + 2 + lipR() * (H - yFront(gx) - 2);
			main.fillStyle = rgba(P.sparkle, 0.55 + lipR() * 0.45);
			main.beginPath();
			main.arc(gx, gy2, 0.22 + lipR() * 0.3, 0, Math.PI * 2);
			main.fill();
			if (lipR() < 0.06) {
				main.strokeStyle = rgba(P.sparkle, 0.6);
				main.lineWidth = 0.2;
				main.beginPath();
				main.moveTo(gx - 1.8, gy2); main.lineTo(gx + 1.8, gy2);
				main.moveTo(gx, gy2 - 1.8); main.lineTo(gx, gy2 + 1.8);
				main.stroke();
			}
		}

		/* 7. film grain, so nothing reads as flat vector fill */
		var img = main.getImageData(0, 0, canvas.width, canvas.height), d = img.data, gr = mulberry32(seed + 99);
		for (var p = 0; p < d.length; p += 4) {
			if (d[p + 3] < 8) continue;
			var nz = (gr() + gr() + gr() - 1.5) * P.grain * 2;
			d[p] = d[p] + nz; d[p + 1] = d[p + 1] + nz; d[p + 2] = d[p + 2] + nz;
		}
		main.putImageData(img, 0, 0);
		return { width: W, height: H, snowLine: SNOW_LINE };
	}

	root.WinterScene = { paint: paint, W: W, H: H, SNOW_LINE: SNOW_LINE };
})(typeof window !== 'undefined' ? window : this);
