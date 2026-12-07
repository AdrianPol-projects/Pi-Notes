// Pi Notes ink: Rnote's stroke engine (rnote-compose, GPL-3.0-or-later, by The Rnote Authors) for the
// browser. The page asks for a pen stroke or a shape, gives it the pen's events, and gets back what to
// draw: while drawing (a preview) and when done (strokes to keep, as Rnote's own JSON, so they can be
// drawn again exactly). Drawing comes back as a list of fills and strokes of SVG paths (see draw ops).

use parry2d_f64::math::Vector2;
use rnote_compose::builders::buildable::{Buildable, BuilderCreator, BuilderProgress};
use rnote_compose::builders::*;
use rnote_compose::penevent::{KeyboardKey, ModifierKey, PenEvent};
use rnote_compose::penpath::{Element, Segment};
use rnote_compose::recorder::{Op, Recorder};
use rnote_compose::style::Composer;
use rnote_compose::{Constraints, PenPath, Shape, Style};
use std::collections::HashSet;
use wasm_bindgen::prelude::*;
use web_time::Instant;

enum Builder {
    Path(Box<dyn Buildable<Emit = Segment>>),
    Shape(Box<dyn Buildable<Emit = Shape>>),
}

/// A stroke or shape being drawn.
#[wasm_bindgen]
pub struct Ink {
    builder: Builder,
    style: Style,
    constraints: Constraints,
    start: Element,
    segments: Vec<Segment>,
    shapes: Vec<Shape>,
    done: bool,
}

fn element(x: f64, y: f64, pressure: f64) -> Element {
    Element::new(Vector2::new(x, y), pressure.clamp(0.0, 1.0))
}

fn mods(shift: bool) -> HashSet<ModifierKey> {
    let mut m = HashSet::new();
    if shift {
        m.insert(ModifierKey::KeyboardShift);
    }
    m
}

fn json_err(e: impl std::fmt::Display) -> JsValue {
    JsValue::from_str(&e.to_string())
}

/// The draw ops as JSON: ["f", d, r, g, b, a, evenOdd] and ["s", d, r, g, b, a, width, cap, join, [dash]].
fn ops_json(ops: &[Op]) -> String {
    let v: Vec<serde_json::Value> = ops
        .iter()
        .map(|op| match op {
            Op::Fill { d, rgba, even_odd } => serde_json::json!(["f", d, rgba.0, rgba.1, rgba.2, rgba.3, even_odd]),
            Op::Stroke { d, rgba, width, cap, join, dash } => {
                serde_json::json!(["s", d, rgba.0, rgba.1, rgba.2, rgba.3, width, cap, join, dash])
            }
        })
        .collect();
    serde_json::Value::Array(v).to_string()
}

#[wasm_bindgen]
impl Ink {
    /// kind: "path:simple" | "path:curved" | "path:modeled" | "shape:<line|arrow|rectangle|grid|
    /// coord_system_2d|coord_system_3d|quadrant_coord_system_2d|ellipse|foci_ellipse|quadbez|cubbez|
    /// polyline|polygon>". style: Rnote's Style JSON. constraints: Rnote's Constraints JSON (or "").
    #[wasm_bindgen(constructor)]
    pub fn new(kind: &str, style: &str, constraints: &str, x: f64, y: f64, pressure: f64) -> Result<Ink, JsValue> {
        let style: Style = serde_json::from_str(style).map_err(json_err)?;
        let constraints: Constraints = if constraints.is_empty() {
            Constraints::default()
        } else {
            serde_json::from_str(constraints).map_err(json_err)?
        };
        let el = element(x, y, pressure);
        let now = Instant::now();
        let builder = match kind {
            "path:simple" => Builder::Path(Box::new(PenPathSimpleBuilder::start(el, now))),
            "path:curved" => Builder::Path(Box::new(PenPathCurvedBuilder::start(el, now))),
            "path:modeled" | "path" => Builder::Path(Box::new(PenPathModeledBuilder::start(el, now))),
            _ => {
                let t = kind.strip_prefix("shape:").unwrap_or(kind);
                Builder::Shape(match t {
                    "line" => Box::new(LineBuilder::start(el, now)),
                    "arrow" => Box::new(ArrowBuilder::start(el, now)),
                    "rectangle" => Box::new(RectangleBuilder::start(el, now)),
                    "grid" => Box::new(GridBuilder::start(el, now)),
                    "coord_system_2d" => Box::new(CoordSystem2DBuilder::start(el, now)),
                    "coord_system_3d" => Box::new(CoordSystem3DBuilder::start(el, now)),
                    "quadrant_coord_system_2d" => Box::new(QuadrantCoordSystem2DBuilder::start(el, now)),
                    "ellipse" => Box::new(EllipseBuilder::start(el, now)),
                    "foci_ellipse" => Box::new(FociEllipseBuilder::start(el, now)),
                    "quadbez" => Box::new(QuadBezBuilder::start(el, now)),
                    "cubbez" => Box::new(CubBezBuilder::start(el, now)),
                    "polyline" => Box::new(PolylineBuilder::start(el, now)),
                    "polygon" => Box::new(PolygonBuilder::start(el, now)),
                    _ => return Err(JsValue::from_str("unknown kind")),
                })
            }
        };
        Ok(Ink { builder, style, constraints, start: el, segments: vec![], shapes: vec![], done: false })
    }

    /// A pen event: 0 down (touching, moving), 1 up, 2 proximity (hovering), 3 cancel, 4 Enter, 5 Escape.
    /// Returns true when the stroke or shape is finished.
    pub fn event(&mut self, kind: u8, x: f64, y: f64, pressure: f64, shift: bool) -> bool {
        if self.done {
            return true;
        }
        let el = element(x, y, pressure);
        let ev = match kind {
            0 => PenEvent::Down { element: el, modifier_keys: mods(shift) },
            1 => PenEvent::Up { element: el, modifier_keys: mods(shift) },
            2 => PenEvent::Proximity { element: el, modifier_keys: mods(shift) },
            4 => PenEvent::KeyPressed { keyboard_key: KeyboardKey::CarriageReturn, modifier_keys: mods(shift) },
            5 => PenEvent::KeyPressed { keyboard_key: KeyboardKey::Escape, modifier_keys: mods(shift) },
            _ => PenEvent::Cancel,
        };
        let mut constraints = self.constraints.clone();
        // Shift held: the constraints (straight lines, squares...) as in Rnote
        if shift {
            constraints.enabled = !constraints.enabled;
        }
        let now = Instant::now();
        match &mut self.builder {
            Builder::Path(b) => match b.handle_event(ev, now, constraints).progress {
                BuilderProgress::InProgress => {}
                BuilderProgress::EmitContinue(s) => self.segments.extend(s),
                BuilderProgress::Finished(s) => {
                    self.segments.extend(s);
                    self.done = true;
                }
            },
            Builder::Shape(b) => match b.handle_event(ev, now, constraints).progress {
                BuilderProgress::InProgress => {}
                BuilderProgress::EmitContinue(s) => self.shapes.extend(s),
                BuilderProgress::Finished(s) => {
                    self.shapes.extend(s);
                    self.done = true;
                }
            },
        }
        self.done
    }

    /// What to draw now: the part already made, and the builder's own preview.
    pub fn preview(&self, zoom: f64) -> String {
        let mut cx = Recorder::new();
        match &self.builder {
            Builder::Path(b) => {
                if !self.segments.is_empty() {
                    PenPath::new_w_segments(self.start, self.segments.clone()).draw_composed(&mut cx, &self.style);
                }
                b.draw_styled(&mut cx, &self.style, zoom);
            }
            Builder::Shape(b) => {
                for s in &self.shapes {
                    s.draw_composed(&mut cx, &self.style);
                }
                b.draw_styled(&mut cx, &self.style, zoom);
            }
        }
        ops_json(&cx.ops)
    }

    /// The finished strokes, as JSON: [{"path": PenPath, "style": Style}] or [{"shape": Shape, "style": Style}, ...].
    pub fn result(&self) -> String {
        let style = serde_json::to_value(&self.style).unwrap_or_default();
        let v: Vec<serde_json::Value> = match &self.builder {
            Builder::Path(_) => {
                if self.segments.is_empty() {
                    // a dot
                    let p = PenPath::new_w_segments(self.start, vec![Segment::LineTo { end: self.start }]);
                    vec![serde_json::json!({ "path": p, "style": style })]
                } else {
                    let p = PenPath::new_w_segments(self.start, self.segments.clone());
                    vec![serde_json::json!({ "path": p, "style": style })]
                }
            }
            Builder::Shape(_) => self.shapes.iter().map(|s| serde_json::json!({ "shape": s, "style": style })).collect(),
        };
        serde_json::Value::Array(v).to_string()
    }
}

/// Draw ops of a kept stroke ({"path"|"shape", "style"}).
#[wasm_bindgen]
pub fn render(stroke: &str) -> Result<String, JsValue> {
    let v: serde_json::Value = serde_json::from_str(stroke).map_err(json_err)?;
    let style: Style = serde_json::from_value(v["style"].clone()).map_err(json_err)?;
    let mut cx = Recorder::new();
    if v.get("path").is_some() {
        let p: PenPath = serde_json::from_value(v["path"].clone()).map_err(json_err)?;
        let style = match style {
            Style::Rough(_) => Style::default(), // Rnote doesn't draw pen paths rough
            s => s,
        };
        p.draw_composed(&mut cx, &style);
    } else {
        let s: Shape = serde_json::from_value(v["shape"].clone()).map_err(json_err)?;
        let style = match style {
            Style::Textured(_) => Style::default(), // nor shapes textured
            s => s,
        };
        s.draw_composed(&mut cx, &style);
    }
    Ok(ops_json(&cx.ops))
}

/// Rnote's default options of a style ("smooth" | "rough" | "textured"), as JSON to change and pass back.
#[wasm_bindgen]
pub fn default_style(name: &str) -> String {
    let s = match name {
        "rough" => Style::Rough(Default::default()),
        "textured" => Style::Textured(Default::default()),
        _ => Style::Smooth(Default::default()),
    };
    serde_json::to_string(&s).unwrap_or_default()
}

/// A stroke moved and scaled (selections): x' = x * k + dx, y' = y * k + dy around (ox, oy).
#[wasm_bindgen]
pub fn transform(stroke: &str, dx: f64, dy: f64, k: f64, ox: f64, oy: f64) -> Result<String, JsValue> {
    use rnote_compose::Transformable;
    let mut v: serde_json::Value = serde_json::from_str(stroke).map_err(json_err)?;
    let apply = |t: &mut dyn Transformable| {
        if (k - 1.0).abs() > 1e-9 {
            t.translate(Vector2::new(-ox, -oy));
            t.scale(Vector2::new(k, k));
            t.translate(Vector2::new(ox, oy));
        }
        t.translate(Vector2::new(dx, dy));
    };
    if v.get("path").is_some() {
        let mut p: PenPath = serde_json::from_value(v["path"].clone()).map_err(json_err)?;
        apply(&mut p);
        v["path"] = serde_json::to_value(&p).map_err(json_err)?;
    } else {
        let mut s: Shape = serde_json::from_value(v["shape"].clone()).map_err(json_err)?;
        apply(&mut s);
        v["shape"] = serde_json::to_value(&s).map_err(json_err)?;
    }
    Ok(v.to_string())
}

// ---- for the eraser and the lasso -------------------------------------------------------------

use parry2d_f64::bounding_volume::{Aabb, BoundingVolume};
use rnote_compose::shapes::Shapeable;

fn parse_stroke(stroke: &str) -> Result<(serde_json::Value, Style), JsValue> {
    let v: serde_json::Value = serde_json::from_str(stroke).map_err(json_err)?;
    let style: Style = serde_json::from_value(v["style"].clone()).map_err(json_err)?;
    Ok((v, style))
}

/// The bounds of a kept stroke as it is drawn: [minX, minY, maxX, maxY].
#[wasm_bindgen]
pub fn bounds(stroke: &str) -> Result<Vec<f64>, JsValue> {
    let (v, style) = parse_stroke(stroke)?;
    let b: Aabb = if v.get("path").is_some() {
        let p: PenPath = serde_json::from_value(v["path"].clone()).map_err(json_err)?;
        let style = if matches!(style, Style::Rough(_)) { Style::default() } else { style };
        p.composed_bounds(&style)
    } else {
        let s: Shape = serde_json::from_value(v["shape"].clone()).map_err(json_err)?;
        let style = if matches!(style, Style::Textured(_)) { Style::default() } else { style };
        s.composed_bounds(&style)
    };
    Ok(vec![b.mins.x, b.mins.y, b.maxs.x, b.maxs.y])
}

/// Points along a kept stroke (x, y, x, y, ...), a few page units apart: for hitting it.
#[wasm_bindgen]
pub fn points(stroke: &str) -> Result<Vec<f64>, JsValue> {
    let (v, _) = parse_stroke(stroke)?;
    let path: kurbo::BezPath = if v.get("path").is_some() {
        let p: PenPath = serde_json::from_value(v["path"].clone()).map_err(json_err)?;
        p.to_kurbo_flattened(0.5)
    } else {
        let s: Shape = serde_json::from_value(v["shape"].clone()).map_err(json_err)?;
        s.outline_path()
    };
    let mut out = vec![];
    let mut last: Option<kurbo::Point> = None;
    kurbo::flatten(path.iter(), 0.5, |el| {
        let p = match el {
            kurbo::PathEl::MoveTo(p) | kurbo::PathEl::LineTo(p) => p,
            _ => return,
        };
        // fill in long lines (a rectangle's sides)
        if let Some(l) = last {
            let n = ((p - l).hypot() / 4.0).floor() as usize;
            for i in 1..n {
                let q = l.lerp(p, i as f64 / n as f64);
                out.push(q.x);
                out.push(q.y);
            }
        }
        out.push(p.x);
        out.push(p.y);
        last = Some(p);
    });
    Ok(out)
}

/// The eraser over a pen stroke, only where it goes: the pieces that are left (JSON array; empty: gone,
/// the stroke itself: not touched). Shapes go whole.
#[wasm_bindgen]
pub fn split(stroke: &str, x: f64, y: f64, r: f64) -> Result<String, JsValue> {
    let (v, _) = parse_stroke(stroke)?;
    let hit = Aabb::from_half_extents(Vector2::new(x, y), Vector2::new(r, r));
    if v.get("path").is_none() {
        return Ok("[]".into());
    }
    let p: PenPath = serde_json::from_value(v["path"].clone()).map_err(json_err)?;
    let hits = p.hittest(&hit, 0.0);
    if hits.is_empty() {
        return Ok(format!("[{}]", stroke));
    }
    let hits: HashSet<usize> = hits.into_iter().collect();
    let mut pieces = vec![];
    let mut start = p.start;
    let mut segs: Vec<Segment> = vec![];
    for (i, seg) in p.segments.iter().enumerate() {
        let end = match seg {
            Segment::LineTo { end } | Segment::QuadBezTo { end, .. } | Segment::CubBezTo { end, .. } => *end,
        };
        if hits.contains(&i) {
            if !segs.is_empty() {
                pieces.push(PenPath::new_w_segments(start, std::mem::take(&mut segs)));
            }
            start = end;
        } else {
            segs.push(seg.clone());
        }
    }
    if !segs.is_empty() {
        pieces.push(PenPath::new_w_segments(start, segs));
    }
    let out: Vec<serde_json::Value> = pieces
        .into_iter()
        .map(|pp| serde_json::json!({ "path": pp, "style": v["style"].clone() }))
        .collect();
    Ok(serde_json::Value::Array(out).to_string())
}

#[allow(dead_code)]
fn _merge(a: &Aabb, b: &Aabb) -> Aabb { a.merged(b) }

// ---- shapes from handwriting ----------------------------------------------------------------------

/// A shape made from numbers (the page recognises a held stroke and asks for the clean shape):
/// "line" | "arrow": [x1, y1, x2, y2]; "rectangle": [cx, cy, half_w, half_h, angle];
/// "ellipse": [cx, cy, rx, ry, angle]; "polygon" | "polyline": [x0, y0, x1, y1, ...].
/// Returns {"shape": Shape, "style": Style}.
#[wasm_bindgen]
pub fn make_shape(kind: &str, p: Vec<f64>, style: &str) -> Result<String, JsValue> {
    use parry2d_f64::glamx::DAffine2;
    use parry2d_f64::shape::Cuboid;
    use rnote_compose::shapes::{Arrow, Ellipse, Line, Polygon, Polyline, Rectangle};
    let style: Style = serde_json::from_str(style).map_err(json_err)?;
    let need = |n: usize| if p.len() < n { Err(JsValue::from_str("not enough numbers")) } else { Ok(()) };
    let v = |i: usize| Vector2::new(p[i], p[i + 1]);
    let shape = match kind {
        "line" => {
            need(4)?;
            Shape::Line(Line::new(v(0), v(2)))
        }
        "arrow" => {
            need(4)?;
            Shape::Arrow(Arrow::new(v(0), v(2)))
        }
        "rectangle" => {
            need(5)?;
            Shape::Rectangle(Rectangle {
                cuboid: Cuboid::new(Vector2::new(p[2].abs().max(0.5), p[3].abs().max(0.5))),
                affine: DAffine2::from_angle_translation(p[4], v(0)),
            })
        }
        "ellipse" => {
            need(5)?;
            Shape::Ellipse(Ellipse {
                radii: Vector2::new(p[2].abs().max(0.5), p[3].abs().max(0.5)),
                affine: DAffine2::from_angle_translation(p[4], v(0)),
            })
        }
        "polygon" | "polyline" => {
            need(6)?;
            let rest: Vec<Vector2> = (1..p.len() / 2).map(|i| v(i * 2)).collect();
            if kind == "polygon" {
                let mut g = Polygon::new(v(0));
                g.extend(rest);
                Shape::Polygon(g)
            } else {
                let mut g = Polyline::new(v(0));
                g.extend(rest);
                Shape::Polyline(g)
            }
        }
        _ => return Err(JsValue::from_str("unknown shape")),
    };
    Ok(serde_json::json!({ "shape": shape, "style": style }).to_string())
}
