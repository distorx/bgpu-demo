# bgpu demo

Three GPU scenes written in [Blood](https://github.com/anomalyco/blood) with [bgpu](https://github.com/Joseluk/bgpu), a graphics
and compute API modeled on wgpu. The same code runs in a browser (WebGPU) and in a desktop window (Vulkan on Linux).

![The three scenes](docs/preview.jpg)

| Scene | What it shows |
|---|---|
| **Particles** | A compute shader moves up to 1,048,576 particles between five shapes. The pointer pushes them; hold to stir. |
| **Growth** | A reaction-diffusion simulation on 518,400 cells, 16 steps a frame. The pointer plants; hold to wipe clean. |
| **Metal** | Liquid drops drawn in one fragment shader by ray marching. One drop follows the pointer. |

Every scene is drawn in high dynamic range, with bloom and tone mapping.

## Run it in a browser

```sh
git clone --recurse-submodules <this repo>
sh scripts/open-browser.sh     # builds the first time, then opens a window
```

Chromium browsers on Linux may leave WebGPU off. `open-browser.sh` switches it on in a window with its own profile, so your
normal browser stays as it is. To only serve the page at `http://127.0.0.1:8090`, use `sh scripts/run-web.sh`.

Use a current Chrome or Edge. The page needs WebGPU and JSPI (pausing WebAssembly), and says so when they are missing.
WebGPU only works on `localhost` or HTTPS.

## Run it on the desktop

```sh
sh scripts/build-desktop.sh
dist/bgpu-demo
dist/bgpu-demo particles 240 out.rgba   # no window: draws 240 frames and saves the last, 1280 x 720 RGBA
```

## Keys

| Keys | Action |
|---|---|
| `1` `2` `3` | Particles, Growth, Metal |
| `A` `S` `D` `F` `G` | Galaxy, Ball, Knot, Sea, DNA |
| `Z` `X` `C` `V` | 65 thousand, 262 thousand, 524 thousand, 1 million particles |
| `Space`, `R` | Pause, start over |
| `Escape` | Close the desktop window |

## Where things are

| Folder | What |
|---|---|
| `app/` | The demo: settings, the GPU stage and the desktop program. The WGSL is in `app/shaders/`. |
| `web/` | The WebAssembly entry point |
| `site/` | The page around the canvas |
| `vendor/bgpu` | bgpu v0.1.4 as a submodule, unchanged |

## Build and test

Needs Blood 0.0.25, and Clang with `wasm-ld` for the page. The scripts use the installed Blood (`BLOOD_TOOLCHAIN=local`).

```sh
BLOOD_TOOLCHAIN=local blood test demo
node tools/check-page.mjs http://127.0.0.1:8090/ /tmp wide    # or phone; needs Chromium and a GPU
```

The page lowers its resolution when it stays under 40 frames a second, and goes back to full at the next choice.

bgpu is under the MIT license. The build copies its license and notices into `dist/`.
