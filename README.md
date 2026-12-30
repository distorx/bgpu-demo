# bgpu demo: learn GPU programming with Blood

Three scenes that run on your graphics card, written in [Blood](https://github.com/anomalyco/blood) with
[bgpu](https://github.com/Joseluk/bgpu), a graphics library modeled on wgpu. The same code runs in a browser and in a
desktop window.

This page is a tutorial. You will run the demo, write the smallest useful GPU program, learn how a
million particles can move at once, and then add your own shape.

![A spiral galaxy made of particles](docs/galaxy.jpg)

| Growth | Metal |
|---|---|
| ![A glowing maze that grows by itself](docs/growth.jpg) | ![Shiny drops melting into each other](docs/metal.jpg) |

**You need** some programming experience in any language. You do not need to know Blood, graphics
programming or 3D math.

1. [Install and run it](#1-install-and-run-it)
2. [Your first GPU program](#2-your-first-gpu-program)
3. [How the demo is organized](#3-how-the-demo-is-organized)
4. [How the particles work](#4-how-the-particles-work)
5. [Add your own shape](#5-add-your-own-shape)
6. [Test it](#6-test-it)
7. [How the other two scenes work](#7-how-the-other-two-scenes-work)
8. [Ideas to try next](#8-ideas-to-try-next)

> Blood is an early pre-alpha and changes between releases. This code was written and tested with
> **Blood 0.0.26** and **bgpu 0.1.5** on 64-bit Linux with an AMD graphics card. Other systems and
> later versions may need changes.

## 1. Install and run it

### Blood

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh
sh install.sh --version 0.0.26
export PATH="$HOME/.blood/bin:$PATH"
```

### What else you need

- Clang, and `wasm-ld` for the browser version (it comes with LLVM's linker, LLD)
- Python 3, which serves the page on your computer
- For the browser: a current Chrome, Chromium, Brave or Edge
- For the desktop window: a working Vulkan driver, and Wayland or X11

### Get the code

```sh
git clone --recurse-submodules https://github.com/distorx/bgpu-demo.git
cd bgpu-demo
```

### In a browser

```sh
sh scripts/open-browser.sh
```

This builds the page the first time and opens it. The page uses two new browser features: **WebGPU**,
which lets a page use the graphics card, and **JSPI**, which lets WebAssembly wait for the browser.

On Linux, browsers often leave WebGPU off. The script switches it on in a window with its own
profile, so your normal browser stays as it is. If your browser already has WebGPU, you can use
`sh scripts/run-web.sh` and open `http://127.0.0.1:8090` yourself.

### In a desktop window

```sh
sh scripts/build-desktop.sh
dist/bgpu-demo
```

| Control | Does |
|---|---|
| Move the mouse | Push the particles, plant growth, or lead a drop |
| Hold the button | Stir, wipe clean, or make the drop bigger |
| `1` `2` `3` | Particles, Growth, Metal |
| `A` `S` `D` `F` `G` | Galaxy, ball, knot, sea, DNA |
| `Z` `X` `C` `V` | 65 thousand, 262 thousand, 524 thousand, 1 million particles |
| `Space` | Pause |
| `R` | Start over |
| `Esc` | Close the desktop window |

## 2. Your first GPU program

Before reading the demo, build the smallest useful GPU program: a window filled with colored waves.

A program like this has two halves. The **Blood** half runs on the processor and gives orders. The
**shader** half runs on the graphics card and is written in a small language called WGSL. The
graphics card runs the shader for every pixel, many at the same time.

Make a folder `tiny` inside `bgpu-demo`, and add it to the list in `workspace.blood`:

```blood
Workspace { members: ["tiny", "app", "desktop", "web", "vendor/bgpu/pkg/*"] }
```

Create `tiny/package.blood`:

```blood
Package {
    name: "tiny"
    src: "."
    entry: "tiny.main"
    deps: [
        Dep { name: "bgpu", allow_ffi: true, caps: [.Env] }
        Dep { name: "bgpu_types", caps: [.Env] }
        Dep { name: "bgpu_window", allow_ffi: true, caps: [.Env] }
    ]
    caps: [.Stdio, .Env]
    ffi: Ffi {}
}
```

Create `tiny/main.blood`:

```blood
namespace tiny

const SHADER: str = "
@vertex fn corner(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn color(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let wave = 0.5 + 0.5 * sin(at.x * 0.02 + 3.0 * sin(at.y * 0.01));
  return vec4f(wave, 0.2, 1.0 - wave, 1.0);
}
"

pub fn main() -> u8 needs { std.sys.Stdio, std.sys.Env } {
    provide { std.Unsafe } { provide { bgpu.Gpu, bgpu_window.System, std.Log.Null } {
        try {
            show()?
            0
        } catch {
            bgpu.Error { message, .. } => failed(message)
            bgpu_window.Error { message } => failed(message)
        }
    } }
}

fn failed(message: str) -> u8 needs { std.sys.Stdio } {
    std.sys.Stdio.eprintln(message)
    1
}

fn show() needs { bgpu.Gpu, bgpu_window.System, std.Log, std.sys.Env } fails { bgpu.Error, bgpu_window.Error } {
    // 1. A window, and the part of it the GPU can draw on.
    let window = bgpu_window.Window.open(title: "Tiny", width: 640, height: 400)?
    defer window.close()
    let instance = bgpu.Instance.from_env(window.handle().display)
    defer instance.close()
    let surface = instance.create_surface(window.handle())?
    defer surface.close()

    // 2. The graphics card.
    let adapter = instance.request_adapter(compatible_surface: .Some(surface))?
    defer adapter.close()
    let device = adapter.request_device()?
    defer device.close()
    let (w, h) = window.size()
    let .Some(config) = surface.get_default_config(adapter, w, h) else { return }
    surface.configure(device, config)

    // 3. The shader, made ready to draw.
    let module = device.create_shader_module(source: .Wgsl(SHADER))
    let pipeline = device.create_render_pipeline(
        vertex: .{ module: module },
        fragment: .Some(.{ module: module, targets: [.Some(.{ format: config.format })] }),
    )

    // 4. The same few lines for every frame.
    while window.is_open() {
        while window.next_event() is .Some(e) {
            if e is .Key { key: .Escape, .. } { return }
            if e is .Resized { width, height } {
                config.width = std.num.max(width, 1)
                config.height = std.num.max(height, 1)
                surface.configure(device, config)
            }
        }
        let frame = try { surface.get_current_texture(device)? } catch { _ => continue }
        let encoder = device.create_command_encoder()
        let pass = encoder.begin_render_pass(color_attachments: [.Some(.{ view: device.create_view(frame.texture()), ops: .{ load: .Clear(bgpu_types.Color.BLACK) } })])
        pass.set_pipeline(pipeline)
        pass.draw(0..3)
        pass.end(mut encoder)
        let _ = device.submit([encoder.finish()])
        frame.present(surface, device)
    }
}
```

```sh
BLOOD_TOOLCHAIN=local blood build tiny.main -o tinyapp
./tinyapp
```

Press `Esc` to close it. Six words cover almost everything in that file, and the demo uses the same six:

| Word | What it is |
|---|---|
| Adapter | Your graphics card |
| Device | Your connection to it. Everything is made through the device. |
| Surface | The part of the window the card can draw on |
| Pipeline | A shader made ready to run |
| Encoder | A list of orders you are writing |
| Submit | Sending that list to the card |

**Why three corners?** `pass.draw(0..3)` draws one triangle so large that it covers the whole window.
`corner` works out where its corners go, and `color` then runs once for each pixel.

**Three bits of Blood to notice**

- `?` after a call means: if this fails, stop here and pass the error on.
- `defer window.close()` runs when the function ends, however it ends.
- `needs { ... }` lists what a function may use, such as the GPU or the terminal. The compiler checks it.

**Try it:** change `0.02` in the shader to `0.1`, then build and run again. The waves get narrower.

## 3. How the demo is organized

| File | Read it for |
|---|---|
| [`app/main.blood`](app/main.blood) | Opening the window and the loop that draws each frame. **Start here.** |
| [`app/settings.blood`](app/settings.blood) | What each key does |
| [`app/stage.blood`](app/stage.blood) | Everything that lives on the graphics card, and the orders for one frame |
| [`app/shaders/`](app/shaders) | The shaders, one file for each scene |
| [`desktop/`](desktop) | The entry point for the desktop |
| [`web/`](web) | The entry point for the browser |
| [`site/`](site) | The page around the picture. Its buttons only press keys. |
| [`vendor/bgpu`](https://github.com/Joseluk/bgpu) | bgpu itself, unchanged |

### How the two halves talk

A shader cannot see your Blood variables, so you copy values to the card. `Stage.render` does it at
the start of every frame:

```blood
d.write_buffer(s.frame, 0, floats)
```

The shader reads the same bytes back as `frame`, declared in
[`shared.blood`](app/shaders/shared.blood). It holds the time, the pointer, the size of the picture
and the chosen shape. The order must be the same on both sides, because only bytes are sent.

## 4. How the particles work

![Particles pushed aside by the pointer](docs/pushed.jpg)

Moving 262,144 particles 60 times a second is too much for a simple loop on the processor. A
graphics card can do it because each particle can be worked out on its own. Each frame has five steps.

### Step 1: keep the particles on the card

```wgsl
struct Particle { at: vec4f, speed: vec4f }
@group(0) @binding(1) var<storage, read_write> particles: array<Particle>;
```

This is a **storage buffer**: a large array in the card's own memory. Blood creates it once and
never reads it back. The particles never travel between the processor and the card.

### Step 2: give each one a place to be

`place` in [`particles.blood`](app/shaders/particles.blood) answers one question: *where does this
particle belong?* It gets three random numbers, `a`, `b` and `c`, each from 0 to 1. A particle keeps
the same three numbers in every frame, so it always knows its own spot. This is the sea:

```wgsl
let p = vec2f(a * 2.0 - 1.0, b * 2.0 - 1.0) * 1.7;
let h = sin(p.x * 3.1 + frame.time * 1.3) * 0.16 + ...;
return vec3f(p.x, h + (c - 0.5) * 0.02, p.y);
```

`a` and `b` choose a spot on a flat square, and a few sine waves lift it up and down.

### Step 3: move them with a compute shader

A **compute shader** calculates without drawing. This one runs in groups of 256 particles:

```wgsl
@compute @workgroup_size(256) fn move_all(...)
```

For each particle it adds up the pushes and takes one small step:

```wgsl
var push = (place(frame.shape, a, b, c) - p) * grip;   // pulled home, like a spring
...
v = (v + push * dt) * exp(-dt * 3.4);                  // faster or slower, with some drag
p += v * dt;                                           // move
```

That is why the shapes flow into each other. Nothing plays an animation: `place` gives a new answer,
and the springs do the rest.

### Step 4: draw each one as a dot

Blood asks for four corners, once for every particle:

```blood
pass.draw(0..4, 0..how.count.to_u64())
```

The vertex shader looks up its particle and **divides by the distance**, so far dots land closer
together. The colors are **added** to what is already there, so crowded places glow.

### Step 5: make the light spill over

Many dots in one place add up to more light than a screen can show. The scene is therefore drawn into
a texture that can hold very bright values, and [`light.blood`](app/shaders/light.blood) finishes it:

1. Keep only the bright parts.
2. Blur them, first across and then down. That is far cheaper than blurring both ways at once.
3. Add the blur back, and squeeze the result into what a screen can show.

The glow is called **bloom**, and the squeezing is called **tone mapping**.

**Try it:** in `light.blood`, find `* 0.75` in `FINISH` and make it `* 3.0`. Everything glows.

## 5. Add your own shape

Now add a beating heart, on key `H`.

![Particles in the shape of a heart](docs/heart.jpg)

**1. Describe it.** In `app/shaders/particles.blood`, inside `place`, add this just above `default:`

```wgsl
    case 5u: { // a heart that beats
      let t = a * 2.0 * PI;
      let q = (b - 0.5) * PI;
      let x = 16.0 * pow(sin(t), 3.0);
      let y = 13.0 * cos(t) - 5.0 * cos(2.0 * t) - 2.0 * cos(3.0 * t) - cos(4.0 * t);
      let beat = 1.0 + 0.08 * pow(max(sin(frame.time * 3.0), 0.0), 6.0);
      return vec3f(x / 16.0 * cos(q), y / 16.0 * cos(q), 0.45 * sin(q)) * beat;
    }
```

`t` goes around the outline of the heart. `q` goes from the front to the back: `cos(q)` shrinks the
outline as `sin(q)` moves away from the middle, which makes it round. `beat` makes it a little larger
for a moment, again and again.

**2. Give it a key.** In `app/settings.blood`, below the line for `'G'`:

```blood
            'H' => s.shape = 5,
```

**3. Give it a button.** In `site/index.html`, below the DNA button:

```html
    <button data-key="h">Heart</button>
```

**4. Build and run it**, then press `H`:

```sh
sh scripts/build-web.sh
sh scripts/open-browser.sh
```

You did not touch the movement, the drawing, the light or the mouse. They work for any shape.

## 6. Test it

The keys are ordinary functions, so you can test them without a window or a graphics card. Add this
at the end of `app/settings.blood`:

```blood
test "H chooses the heart and nothing else" {
    let s = Settings {}
    s.press(.Char('H'))
    assert s == Settings { shape: 5 }
}
```

```sh
BLOOD_TOOLCHAIN=local blood test demo
```

### Take a picture without a window

The desktop program can draw without opening a window. This draws 240 frames and saves the last one as
raw pixels. ImageMagick can turn them into a PNG:

```sh
sh scripts/build-desktop.sh
dist/bgpu-demo particles 240 out.rgba
magick -size 1280x720 -depth 8 rgba:out.rgba out.png
```

Use `growth` or `metal` for the other scenes.

### Try the whole page by itself

With the page running, this opens it in a hidden Chromium, presses the buttons, moves the mouse, saves
pictures in `/tmp` and fails if the page reports an error. It needs Node 22 or newer:

```sh
node tools/check-page.mjs http://127.0.0.1:8090/ /tmp wide     # or: phone
```

## 7. How the other two scenes work

**Growth** is a grid of 960 by 540 cells holding two invented chemicals. One feeds on the other, and
both spread to their neighbors. That is all, and it makes spots and mazes like those on animal
skins. It is called *reaction-diffusion*. A cell needs its neighbors' **old** values, so there are two
grids: each step reads one and writes the other, then they swap. See
[`growth.blood`](app/shaders/growth.blood).

**Metal** has no triangles and no model. For each pixel, the shader walks along a line into the scene
and asks at each stop: *how far is the nearest drop?* It can safely step that far, and it has arrived
when the answer is almost zero. This is called *ray marching*. The drops melt together because the
shader blends their distances smoothly. See [`metal.blood`](app/shaders/metal.blood).

## 8. Ideas to try next

From easiest to hardest:

1. Change the colors: edit the numbers in `palette` in `shared.blood`.
2. Change `feed` and `kill` in `growth.blood`. Tiny changes give very different patterns, and some die out.
3. Add an eighth drop to the metal. You need to change the array, both loops and the pointer's place in it.
4. Make another shape, such as a cube or your initials.
5. Make the particles push each other apart. This is much harder, because each one then has to find its neighbors.

### If something goes wrong

| Problem | Likely reason |
|---|---|
| The page says WebGPU is switched off | Start it with `sh scripts/open-browser.sh`. Check that your graphics driver supports Vulkan. |
| The page says it cannot pause WebAssembly | The browser is too old or does not have JSPI. Use a current Chrome or Edge. |
| `vendor/bgpu` is empty | Run `git submodule update --init`. |
| `wasm-ld` is not found | Install LLD, for example the `lld` package. |
| A `Validation Error` when it starts | The shader and the Blood code disagree, often about the bindings. The message names the call. |
| Your change does not show up | Build again with `scripts/build-web.sh`, then reload the page. |
| It is slow | Choose fewer particles. The page also lowers its sharpness by itself when it stays under 40 frames a second. |

`blood guide` prints the language guide. bgpu has
[its own examples](https://github.com/Joseluk/bgpu/tree/v0.1.5/pkg/bgpu-examples).

## Known limits

- Tested on one computer: Linux, with an AMD graphics card built into the processor. There it draws about
  60 frames a second, and about 40 with a million particles.
- Not tested on a real phone, on Windows or on macOS.

## Sharing and license

Questions, fixes and pictures of your own shapes are welcome as issues and pull requests. If you liked
this, [Nebula](https://github.com/distorx/nebula) is a similar tutorial that builds a 3D dashboard.

This is an independent community project, not an official part of Blood or bgpu. It is free to use,
change and share under the [MIT license](LICENSE). bgpu has its own MIT license, and the build copies it
and its notices next to the page.
