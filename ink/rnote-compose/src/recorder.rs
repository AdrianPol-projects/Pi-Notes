// Pi Notes: a piet RenderContext that records what it is asked to draw (fills and strokes, as SVG
// path data in page coordinates, colours as RGBA), for the browser to draw on its canvas. It takes
// the place of the Cairo context Rnote draws its previews with, so this crate builds for
// WebAssembly. Text and images are not drawn (no shape of rnote-compose uses them).

use piet::kurbo::{Affine, BezPath, Point, Rect, Shape};
use piet::{
    Color, Error, FixedGradient, Image, ImageFormat, InterpolationMode, IntoBrush, LineCap, LineJoin,
    NullImage, NullText, NullTextLayout, RenderContext, StrokeStyle,
};
use std::borrow::Cow;

#[derive(Clone, Debug)]
pub struct RecBrush(pub Color);

impl IntoBrush<Recorder> for RecBrush {
    fn make_brush<'a>(&'a self, _piet: &mut Recorder, _bbox: impl FnOnce() -> Rect) -> Cow<'a, RecBrush> {
        Cow::Borrowed(self)
    }
}

/// One recorded drawing operation.
#[derive(Clone, Debug)]
pub enum Op {
    Fill { d: String, rgba: (u8, u8, u8, u8), even_odd: bool },
    Stroke { d: String, rgba: (u8, u8, u8, u8), width: f64, cap: u8, join: u8, dash: Vec<f64> },
}

pub struct Recorder {
    pub ops: Vec<Op>,
    tf: Affine,
    stack: Vec<Affine>,
    text: NullText,
}

impl Default for Recorder {
    fn default() -> Self { Self::new() }
}

impl Recorder {
    pub fn new() -> Self {
        Self { ops: vec![], tf: Affine::IDENTITY, stack: vec![], text: NullText }
    }
    fn path(&self, shape: impl Shape) -> String {
        let mut p: BezPath = shape.to_path(0.05);
        p.apply_affine(self.tf);
        p.to_svg()
    }
    fn scale(&self) -> f64 {
        let c = self.tf.as_coeffs();
        (c[0] * c[3] - c[1] * c[2]).abs().sqrt()
    }
}

impl RenderContext for Recorder {
    type Brush = RecBrush;
    type Text = NullText;
    type TextLayout = NullTextLayout;
    type Image = NullImage;

    fn status(&mut self) -> Result<(), Error> { Ok(()) }
    fn solid_brush(&mut self, color: Color) -> RecBrush { RecBrush(color) }
    fn gradient(&mut self, gradient: impl Into<FixedGradient>) -> Result<RecBrush, Error> {
        // no gradients here: the first colour
        let c = match gradient.into() {
            FixedGradient::Linear(l) => l.stops.first().map(|s| s.color),
            FixedGradient::Radial(r) => r.stops.first().map(|s| s.color),
        };
        Ok(RecBrush(c.unwrap_or(Color::BLACK)))
    }
    fn clear(&mut self, _region: impl Into<Option<Rect>>, _color: Color) {}
    fn stroke(&mut self, shape: impl Shape, brush: &impl IntoBrush<Self>, width: f64) {
        self.stroke_styled(shape, brush, width, &StrokeStyle::new());
    }
    fn stroke_styled(&mut self, shape: impl Shape, brush: &impl IntoBrush<Self>, width: f64, style: &StrokeStyle) {
        let b = brush.make_brush(self, || shape.bounding_box()).into_owned();
        let cap = match style.line_cap { LineCap::Butt => 0, LineCap::Round => 1, LineCap::Square => 2 };
        let join = match style.line_join { LineJoin::Miter { .. } => 0, LineJoin::Round => 1, LineJoin::Bevel => 2 };
        let s = self.scale();
        let d = self.path(shape);
        self.ops.push(Op::Stroke {
            d, rgba: b.0.as_rgba8(), width: width * s, cap, join,
            dash: style.dash_pattern.iter().map(|x| x * s).collect(),
        });
    }
    fn fill(&mut self, shape: impl Shape, brush: &impl IntoBrush<Self>) {
        let b = brush.make_brush(self, || shape.bounding_box()).into_owned();
        let d = self.path(shape);
        self.ops.push(Op::Fill { d, rgba: b.0.as_rgba8(), even_odd: false });
    }
    fn fill_even_odd(&mut self, shape: impl Shape, brush: &impl IntoBrush<Self>) {
        let b = brush.make_brush(self, || shape.bounding_box()).into_owned();
        let d = self.path(shape);
        self.ops.push(Op::Fill { d, rgba: b.0.as_rgba8(), even_odd: true });
    }
    fn clip(&mut self, _shape: impl Shape) {}
    fn text(&mut self) -> &mut NullText { &mut self.text }
    fn draw_text(&mut self, _layout: &NullTextLayout, _pos: impl Into<Point>) {}
    fn save(&mut self) -> Result<(), Error> { self.stack.push(self.tf); Ok(()) }
    fn restore(&mut self) -> Result<(), Error> {
        if let Some(t) = self.stack.pop() { self.tf = t; }
        Ok(())
    }
    fn finish(&mut self) -> Result<(), Error> { Ok(()) }
    fn transform(&mut self, transform: Affine) { self.tf *= transform; }
    fn make_image_with_stride(&mut self, _w: usize, _h: usize, _stride: usize, _buf: &[u8], _format: ImageFormat) -> Result<NullImage, Error> {
        Ok(NullImage)
    }
    fn draw_image(&mut self, _image: &NullImage, _dst: impl Into<Rect>, _interp: InterpolationMode) {}
    fn draw_image_area(&mut self, _image: &NullImage, _src: impl Into<Rect>, _dst: impl Into<Rect>, _interp: InterpolationMode) {}
    fn capture_image_area(&mut self, _src: impl Into<Rect>) -> Result<NullImage, Error> { Ok(NullImage) }
    fn blurred_rect(&mut self, rect: Rect, _blur_radius: f64, brush: &impl IntoBrush<Self>) { self.fill(rect, brush); }
    fn current_transform(&self) -> Affine { self.tf }
}

#[allow(dead_code)]
fn _image_size(i: &NullImage) -> piet::kurbo::Size { i.size() }
