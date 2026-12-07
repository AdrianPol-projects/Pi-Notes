# Pi Notes ink: Rnote's stroke engine for the browser

`rnote-compose/` is [Rnote](https://github.com/flxzt/rnote)'s stroke engine (GPL-3.0-or-later, by The Rnote
Authors): its pens, the stroke modeler, the Smooth, Rough and Textured styles, and its shapes. The only
change: Rnote draws its previews with Cairo, which doesn't exist in the browser; here they go to a
recorder (`rnote-compose/src/recorder.rs`), and its clock is `web-time`. `src/lib.rs` is the bridge the
page uses (`Ink`, `render`, `bounds`, `points`, `split`, `transform`, `make_shape`).

Build (Rust, `rustup target add wasm32-unknown-unknown`, `cargo install wasm-bindgen-cli --version 0.2.130`):

    cargo build --target wasm32-unknown-unknown --release
    wasm-bindgen --target web --no-typescript --out-dir ../static/ink target/wasm32-unknown-unknown/release/pinotes_ink.wasm

Because it includes Rnote's code, Pi Notes is GPL-3.0-or-later.
