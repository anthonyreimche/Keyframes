//#region src/marks.ts
var e = "keyframes", t = (e) => new Set(Array.isArray(e) ? e.filter((e) => typeof e == "string") : []);
function n(n) {
	let r = n.stores.create()(() => ({ ids: t(n.settings.get(e, [])) })), i = (t) => {
		r.setState({ ids: t }), n.settings.set(e, [...t]);
	}, a = n.settings.onChange((e, n) => {
		e === "keyframes" && r.setState({ ids: t(n) });
	}), o = /* @__PURE__ */ new Set(), s = () => {
		let e = new Set(r.getState().ids), t = !1;
		for (let n of o) t = e.delete(n) || t;
		o.clear(), t && i(e);
	};
	return {
		store: r,
		has: (e) => r.getState().ids.has(e),
		toggle(e) {
			if (e.length === 0) return;
			let t = new Set(r.getState().ids), n = e.every((e) => t.has(e));
			for (let r of e) n ? t.delete(r) : t.add(r);
			i(t);
		},
		forget(e) {
			o.size === 0 && queueMicrotask(s), o.add(e);
		},
		dispose() {
			s(), a();
		}
	};
}
//#endregion
//#region src/rt.ts
var r, i;
function a(e) {
	i = e, r = e.react;
}
//#endregion
//#region src/Panel.tsx
var o = (e, t) => `${e} ${t}${e === 1 ? "" : "s"}`, s = (e, t) => e.size === t.size && [...e].every((e) => t.has(e));
function c({ session: e, marks: t }) {
	let n = i.ui, { curve: a, evenSettings: c, busy: l, writing: u, progress: d, status: f, failures: p, statusFor: m } = e.store((e) => e), h = i.stores.useCatalogStore((e) => e.selectedIds), g = t.store((e) => e.ids), _ = [...h].filter((e) => g.has(e)).length, v = h.size - _, y = _ >= 2, b = l || s(m, h);
	return /* @__PURE__ */ r.createElement(n.Stack, {
		gap: 8,
		style: { padding: 12 }
	}, /* @__PURE__ */ r.createElement(n.SegmentedControl, {
		value: a,
		onChange: (t) => e.setCurve(t === "linear" ? "linear" : "smooth"),
		options: [{
			value: "smooth",
			label: "Smooth",
			title: "Ease through each keyframe without overshooting it"
		}, {
			value: "linear",
			label: "Linear",
			title: "Change at an even rate from one keyframe to the next"
		}]
	}), /* @__PURE__ */ r.createElement(n.Toggle, {
		checked: c,
		onChange: e.setEvenSettings,
		label: "Even out setting changes",
		ariaLabel: "Even out setting changes",
		title: "Smooth the jumps in brightness where the camera's shutter, aperture or ISO was changed during the sequence (a holy-grail time-lapse)"
	}), /* @__PURE__ */ r.createElement(n.Text, {
		tone: "muted",
		title: "Mark keyframes from the grid's menu"
	}, o(_, "keyframe"), " in ", h.size, " selected"), l ? /* @__PURE__ */ r.createElement(n.Row, { gap: 8 }, /* @__PURE__ */ r.createElement("div", { style: { flex: 1 } }, /* @__PURE__ */ r.createElement(n.ProgressBar, { value: d ? d.done / Math.max(1, d.total) : 0 })), /* @__PURE__ */ r.createElement(n.Button, {
		size: "sm",
		disabled: u,
		onClick: e.stop,
		title: u ? "Writing the blends. This can't be stopped" : "Stop and change nothing"
	}, "Stop")) : /* @__PURE__ */ r.createElement(n.Button, {
		full: !0,
		variant: "primary",
		disabled: !y || v === 0,
		onClick: () => void e.run(),
		title: "Frames in capture order take a blend of the keyframes either side, one undoable step each. Keyframes stay as they are"
	}, y ? `Blend ${o(v, "frame")}` : "Mark two or more keyframes"), b && f && /* @__PURE__ */ r.createElement(n.Text, {
		tone: "muted",
		role: "status"
	}, f), b && p.length > 0 && /* @__PURE__ */ r.createElement("ul", { style: {
		margin: 0,
		paddingLeft: 16,
		color: n.tokens.textMuted
	} }, p.map((e, t) => /* @__PURE__ */ r.createElement("li", { key: t }, /* @__PURE__ */ r.createElement(n.Text, { tone: "muted" }, e.filename, ": ", e.reason)))));
}
//#endregion
//#region src/blend.ts
var l = /* @__PURE__ */ new Set([
	"float",
	"vec2",
	"vec3",
	"vec4",
	"mat3",
	"mat4"
]), u = 16;
function d(e) {
	if (!l.has(e.glslType) || e.glslType === "float" && !e.length && !e.range) return !1;
	let t = e.range?.step ?? 0;
	return !(t >= 1 && e.range && (e.range.max - e.range.min) / t <= u);
}
var f = (e) => (String(e).split(".")[1] ?? "").length;
function p(e, t, n) {
	if (Array.isArray(e)) return e.map((e) => p(e, t, n));
	if (!g(e)) return e;
	let r = t + Math.round((e - t) / n) * n;
	return Number(r.toFixed(Math.max(f(t), f(n))));
}
function m(e) {
	return {
		bagRule(t) {
			let n = e(t);
			return !n || n.computed ? "own" : d(n) ? "blend" : "hold";
		},
		defaultOf: (t) => e(t)?.default,
		holdsNested(t) {
			let n = e(t);
			return n !== void 0 && (n.computed || !d(n));
		},
		snap(t, n) {
			let r = e(t)?.range;
			return r?.step && r.step > 0 ? p(n, r.min, r.step) : n;
		}
	};
}
var h = (e) => typeof e == "object" && !!e && !Array.isArray(e), g = (e) => typeof e == "number" && Number.isFinite(e), _ = (e) => h(e) && typeof e.id == "string" ? e.id : void 0;
function v(e, t, n, r) {
	if (e * n <= 0) return 0;
	let i = 2 * r + t, a = r + 2 * t;
	return (i + a) / (i / e + a / n);
}
function y(e, t, n, r, i) {
	if (e === t) return e;
	let { t: a } = i;
	if (i.curve === "linear") return e + (t - e) * a;
	let o = i.xB - i.xA, s = (t - e) / o, c = i.xPrev !== null && g(n) ? v((e - n) / (i.xA - i.xPrev), i.xA - i.xPrev, s, o) : 0, l = i.xNext !== null && g(r) ? v(s, o, (r - t) / (i.xNext - i.xB), i.xNext - i.xB) : 0, u = a * a, d = u * a;
	return (2 * d - 3 * u + 1) * e + (d - 2 * u + a) * o * c + (-2 * d + 3 * u) * t + (d - u) * o * l;
}
function b(e, t, n, r) {
	if (Array.isArray(e)) return r ? e.find((e) => _(e) === _(t[n])) : e.length === t.length ? e[n] : void 0;
}
function x(e, t, n, r, i, a) {
	if (g(e) && g(t)) return y(e, t, n, r, i);
	if (Array.isArray(e) && Array.isArray(t)) {
		if (e.length !== t.length) return e;
		let o = e.length > 0 && e.every((e) => _(e) !== void 0);
		return o && e.some((e, n) => _(e) !== _(t[n])) ? e : e.map((s, c) => x(s, t[c], b(n, e, c, o), b(r, e, c, o), i, a));
	}
	if (h(e) && h(t)) {
		let o = {};
		for (let [s, c] of Object.entries(e)) o[s] = s in t && !a.holdsNested(s) ? a.snap(s, x(c, t[s], h(n) ? n[s] : void 0, h(r) ? r[s] : void 0, i, a)) : c;
		return o;
	}
	return e;
}
function S(e, t, n, r, i = {}) {
	let a = Math.max(0, e.findIndex((n, r) => r === e.length - 1 || e[r + 1].index > t)), o = e[a], s = e[Math.min(a + 1, e.length - 1)], c = e[a - 1], l = e[a + 2], u = s.index === o.index ? 0 : Math.min(1, Math.max(0, (t - o.index) / (s.index - o.index))), d = {
		xPrev: c?.index ?? null,
		xA: o.index,
		xB: s.index,
		xNext: l?.index ?? null,
		t: u,
		curve: n
	}, f = x(o.look.params, s.look.params, c?.look.params, l?.look.params, d, r);
	delete f.processVersion;
	let p = /* @__PURE__ */ new Set([...e.flatMap((e) => Object.keys(e.look.paramBag)), ...Object.keys(i)]), m = {};
	for (let e of p) {
		let t = r.bagRule(e);
		if (t === "own") continue;
		let n = (t) => t ? t.look.paramBag[e] ?? r.defaultOf(e) : void 0;
		m[e] = t === "hold" ? n(o) : r.snap(e, x(n(o), n(s), n(c), n(l), d, r));
	}
	return {
		params: f,
		paramBag: m
	};
}
//#endregion
//#region src/holy-grail.ts
var C = .05, w = (e) => typeof e == "number" && Number.isFinite(e) && e > 0;
function T(e) {
	let t = e.some((e) => w(e.iso)), n = e.some((e) => w(e.aperture));
	return e.map((e) => {
		if (!w(e.seconds) || t && !w(e.iso) || n && !w(e.aperture)) return null;
		let r = Math.log2(e.seconds);
		return t && (r += Math.log2(e.iso)), n && (r -= 2 * Math.log2(e.aperture)), r;
	});
}
function E(e) {
	let t = [], n = null, r = () => n && t.push({
		middle: (n.first + n.last) / 2,
		stops: n.stops
	});
	e.forEach((e, t) => {
		e !== null && (n && Math.abs(e - n.stops) <= C ? n.last = t : (r(), n = {
			first: t,
			last: t,
			stops: e
		}));
	}), r();
	let i = (e) => {
		if (e <= t[0].middle) return t[0].stops;
		let n = t.findIndex((t) => t.middle >= e);
		if (n < 0) return t[t.length - 1].stops;
		let r = t[n - 1], i = t[n];
		return r.stops + (i.stops - r.stops) * (e - r.middle) / (i.middle - r.middle);
	};
	return {
		corrections: e.map((e, n) => e === null || t.length < 2 ? 0 : i(n) - e),
		steps: Math.max(0, t.length - 1),
		unread: e.filter((e) => e === null).length
	};
}
//#endregion
//#region src/order.ts
var D = new Intl.Collator(void 0, {
	numeric: !0,
	sensitivity: "base"
});
function O(e, t, n) {
	return e.map((e) => ({
		item: e,
		time: t(e) ?? Infinity,
		name: n(e)
	})).sort((e, t) => (e.time === t.time ? 0 : e.time - t.time) || D.compare(e.name, t.name)).map(({ item: e }) => e);
}
//#endregion
//#region src/engine.ts
var k = (e) => e instanceof Error ? e.message : String(e), A = 16, j = () => new Promise((e) => setTimeout(e, 0));
async function M(e, t) {
	let n = O(e.ids, t.timeOf, t.nameOf), r = n.filter(t.isKeyframe), i = {
		changed: 0,
		keyframes: r.length,
		steps: 0,
		unread: 0,
		failures: [],
		cancelled: !1
	};
	if (r.length < 2) return {
		...i,
		error: "Mark two or more keyframes in the selection."
	};
	let a = /* @__PURE__ */ new Map(), o = Date.now();
	for (let [r, s] of n.entries()) {
		if (Date.now() - o >= A && (await j(), o = Date.now()), e.signal?.aborted) return {
			...i,
			cancelled: !0
		};
		try {
			a.set(s, await t.getLook(s));
		} catch (e) {
			if (t.isKeyframe(s)) return {
				...i,
				error: `Couldn't read keyframe ${t.nameOf(s)}: ${k(e)}. Nothing was changed.`
			};
			i.failures.push({
				filename: t.nameOf(s),
				reason: k(e)
			});
		}
		e.onProgress?.(r + 1, n.length);
	}
	if (await j(), e.signal?.aborted) return {
		...i,
		cancelled: !0
	};
	let s = n.flatMap((e, n) => t.isKeyframe(e) ? [{
		index: n,
		look: a.get(e)
	}] : []), c = (e) => 0;
	if (e.evenSettings) {
		let r = E(T(n.map(t.exposureOf))), a = s.map((e) => ({
			index: e.index,
			look: {
				params: { exposure: r.corrections[e.index] },
				paramBag: {}
			}
		}));
		c = (n) => r.corrections[n] - (S(a, n, e.curve, t.rules).params.exposure ?? 0), i.steps = r.steps, i.unread = r.unread;
	}
	let l = n.flatMap((n, r) => {
		let i = a.get(n);
		if (t.isKeyframe(n) || !i) return [];
		let o = S(s, r, e.curve, t.rules, i.paramBag), l = o.params;
		return e.evenSettings && typeof l.exposure == "number" && (l.exposure += c(r)), [{
			photoId: n,
			params: l,
			paramBag: o.paramBag
		}];
	});
	return l.length > 0 && (e.onWriting?.(), i.changed = await t.commit(l, e.label)), i;
}
//#endregion
//#region src/session.ts
var N = "keyframes", P = "Blend keyframes", F = (e, t) => `${e} ${t}${e === 1 ? "" : "s"}`;
function I(e) {
	if (e.error) return e.error;
	if (e.cancelled) return "Stopped. Nothing was changed.";
	let t = [e.changed === 0 ? "Every frame already has its keyframes' blend." : `Blended ${F(e.changed, "frame")} between ${F(e.keyframes, "keyframe")}.`];
	return e.steps && t.push(`Evened out ${F(e.steps, "setting change")}.`), e.unread && t.push(`${F(e.unread, "frame")} had no exposure settings.`), e.failures.length && t.push(`${e.failures.length} couldn't be read.`), t.join(" ");
}
function L(e, t) {
	let n = e.stores.useCatalogStore, r = e.stores.create()(() => ({
		curve: e.settings.get("curve", "smooth") === "linear" ? "linear" : "smooth",
		evenSettings: e.settings.get("evenSettings", !1) === !0,
		busy: !1,
		writing: !1,
		progress: null,
		status: "",
		failures: [],
		statusFor: /* @__PURE__ */ new Set()
	})), i = null, a = (e) => n.getState().photos.find((t) => t.id === e), o = {
		getLook: (t) => e.catalog.getLook(t),
		commit: (t, n) => e.catalog.applyParamPatches(t, n),
		isKeyframe: (e) => t.has(e),
		nameOf: (e) => a(e)?.filename ?? e,
		timeOf: (t) => {
			let n = a(t);
			return n ? e.library.captureTimeMs(n.exif) : null;
		},
		exposureOf: (t) => {
			let n = a(t)?.exif;
			return {
				seconds: n ? e.library.shutterSeconds(n) : null,
				iso: n?.iso,
				aperture: n?.aperture
			};
		},
		rules: m((t) => e.params.get(t))
	};
	return {
		store: r,
		async run() {
			if (r.getState().busy) return;
			i = new AbortController();
			let e = [...n.getState().selectedIds];
			r.setState({
				busy: !0,
				progress: null,
				status: "",
				failures: [],
				statusFor: new Set(e)
			});
			try {
				let t = await M({
					ids: e,
					curve: r.getState().curve,
					evenSettings: r.getState().evenSettings,
					label: P,
					signal: i.signal,
					onProgress: (e, t) => r.setState({ progress: {
						done: e,
						total: t
					} }),
					onWriting: () => r.setState({ writing: !0 })
				}, o);
				r.setState({
					status: I(t),
					failures: t.failures
				});
			} catch (e) {
				r.setState({ status: `The run failed: ${e instanceof Error ? e.message : String(e)}` });
			} finally {
				i = null, r.setState({
					busy: !1,
					writing: !1,
					progress: null
				});
			}
		},
		stop: () => i?.abort(),
		setCurve(t) {
			r.setState({ curve: t }), e.settings.set("curve", t);
		},
		setEvenSettings(t) {
			r.setState({ evenSettings: t }), e.settings.set("evenSettings", t);
		}
	};
}
//#endregion
//#region src/index.tsx
var R = `${N}.panel`, z = `${N}.badge`, B = `${N}.toggle`, V = `${N}.toggle-keyframe`, H = null;
function U(e) {
	a(e);
	let t = n(e);
	H = t;
	let i = L(e, t);
	function o({ photo: n }) {
		if (!t.store((e) => e.ids.has(n.id))) return null;
		let { ThumbnailBadge: i } = e.components;
		return /* @__PURE__ */ r.createElement(i, { title: "Keyframe" }, "◆");
	}
	e.registerPanel({
		id: R,
		title: "Keyframes",
		component: () => /* @__PURE__ */ r.createElement(c, {
			session: i,
			marks: t
		}),
		defaultDock: {
			module: "library",
			direction: "right",
			order: 6,
			width: 300,
			height: 200
		}
	}), e.registerThumbnailBadge({
		id: z,
		component: o,
		order: 125
	}), e.registerGridMenuItem({
		id: B,
		label: (e) => e.length > 0 && e.every((e) => t.has(e)) ? "Unmark keyframe" : "Mark as keyframe",
		order: 220,
		enabled: (e) => e.length > 0,
		onClick: (e) => t.toggle(e)
	}), e.registerKeybinding({
		id: V,
		label: "Toggle keyframe",
		category: "Library",
		defaultCombo: "",
		handler: () => t.toggle(e.catalog.targetIds())
	}), e.registerCatalogHooks({
		id: `${N}.marks`,
		async onPhotoRemove({ photo: e }) {
			t.forget(e.id);
		}
	});
}
function W() {
	H?.dispose(), H = null;
}
//#endregion
export { z as BADGE_ID, V as KEYBINDING_ID, B as MENU_ID, R as PANEL_ID, U as activate, W as deactivate };

//# sourceMappingURL=index.js.map