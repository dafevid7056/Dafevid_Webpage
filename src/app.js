// See if the page already loaded
window.addEventListener('load', (event) => {
    console.log('Page is fully loaded');
});
// Open: each button names its dialog in data-target
document.querySelectorAll('[data-target]').forEach((button) => {
    button.addEventListener('click', () => {
        document.getElementById(button.dataset.target).showModal();
    });
});
// Close: the × button closes the dialog it lives inside
document.querySelectorAll('[data-close]').forEach((button) => {
    button.addEventListener('click', () => {
        button.closest('dialog').close();
    });
});

// Close when clicking the dimmed area outside the dialog
document.querySelectorAll('dialog').forEach((dialog) => {
    dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
    });
});

// DITHERING EFFECT ON PLOT CANVAS

const BAYER_2 = [
    [0, 2],
    [3, 1],
];

function makeBayer(n) {
    if (n === 2) return BAYER_2;
    const half = n / 2;
    const prev = makeBayer(half);
    const matrix = [];
    for (let y = 0; y < n; y++) {
        matrix.push([]);
        for (let x = 0; x < n; x++) {
            const quadrantOffset = BAYER_2[Math.floor(y / half)][Math.floor(x / half)];
            matrix[y].push(4 * prev[y % half][x % half] + quadrantOffset);
        }
    }
    return matrix;
}

const BAYER = makeBayer(8); // try 2, 4, 8, 16
const N = BAYER.length;

function drawDither(canvas, plot, { dark, light, pixelSize = 4, shade }, mouse = null) {
    const w = Math.ceil(plot.clientWidth / pixelSize);
    const h = Math.ceil(plot.clientHeight / pixelSize);
    if (w === 0 || h === 0) return;   // closed dialog: nothing to draw yet
    canvas.width = w;
    canvas.height = h;

    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(w, h);

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const brightness = shade(x, y, w, h, mouse);
            const threshold = (BAYER[y % N][x % N] + 0.5) / (N * N);
            const color = brightness > threshold ? light : dark;

            const i = (y * w + x) * 4;
            image.data[i] = color[0];
            image.data[i + 1] = color[1];
            image.data[i + 2] = color[2];
            image.data[i + 3] = 255;
        }
    }
    ctx.putImageData(image, 0, 0);
}

// A small library of patterns. Each one is a function that BUILDS the
// brightness function, so every plot can pass its own number.
const shades = {
    diagonal: () => (x, y, w, h) => (x + y) / (w + h),
    vertical: () => (x, y, w, h) => y / h,
    waves: (freq) => (x, y) => (Math.sin(x * freq) * Math.cos(y * freq) + 1) / 2,
    ripples: (freq) => (x, y, w, h) =>
        (Math.sin(Math.hypot(x - w / 2, y - h / 2) * freq) + 1) / 2,
};

// Wraps any pattern and brightens the area around the cursor
function withCursor(base, { radius = 25, strength = 0.6 } = {}) {
    return (x, y, w, h, mouse) => {
        const b = base(x, y, w, h);
        if (!mouse) return b;

        const distance = Math.hypot(x - mouse.x, y - mouse.y);
        const glow = Math.max(0, 1 - distance / radius) * mouse.presence;
        return Math.min(1, b + glow * strength);
    };
}

// Sets up one plot: creates its canvas, paints it, repaints on resize
function ditherPlot(selector, options) {
    const plot = document.querySelector(selector);
    const canvas = document.createElement('canvas');
    canvas.className = 'dither-canvas';
    plot.prepend(canvas);

    // followTime / fadeTime are in milliseconds; bigger = slower and floatier
    const { pixelSize = 4, followTime = 120, fadeTime = 250 } = options;

    const target = { x: 0, y: 0 };                 // where the pointer really is
    const current = { x: 0, y: 0, presence: 0 };   // what we actually draw
    let inside = false;
    let frame = null;
    let last = 0;

    const tick = (now) => {
        const dt = Math.min(now - last, 50);       // ms since last frame (capped)
        last = now;

        // Fraction of the remaining distance to cover this frame
        const follow = 1 - Math.exp(-dt / followTime);
        const fade = 1 - Math.exp(-dt / fadeTime);
        const goal = inside ? 1 : 0;

        current.x += (target.x - current.x) * follow;
        current.y += (target.y - current.y) * follow;
        current.presence += (goal - current.presence) * fade;

        drawDither(canvas, plot, options, current.presence > 0.01 ? current : null);

        const settled =
            Math.abs(target.x - current.x) < 0.05 &&
            Math.abs(target.y - current.y) < 0.05 &&
            Math.abs(goal - current.presence) < 0.01;

        // Keep looping only while something is still moving
        frame = settled ? null : requestAnimationFrame(tick);
    };

    const start = () => {
        if (frame === null) {
            last = performance.now();
            frame = requestAnimationFrame(tick);
        }
    };

    plot.addEventListener('pointermove', (event) => {
        if (event.target.closest('dialog')) return;
        const rect = plot.getBoundingClientRect();
        target.x = (event.clientX - rect.left - plot.clientLeft) / pixelSize;
        target.y = (event.clientY - rect.top - plot.clientTop) / pixelSize;

        if (!inside) {
            // On entering, appear under the cursor instead of flying in from the old spot
            if (current.presence < 0.05) {
                current.x = target.x;
                current.y = target.y;
            }
            inside = true;
        }
        start();
    });

    plot.addEventListener('pointerleave', () => {
        inside = false;
        start();   // runs the fade-out
    });

    start();       // initial paint
    new ResizeObserver(start).observe(plot);
}

// One block per plot: this is your control panel
ditherPlot('.work', {
    dark: [19, 42, 19],
    light: [236, 243, 158],
    pixelSize: 4,
    shade: withCursor(shades.diagonal(), { radius: 25, strength: 0.5 }),
});
ditherPlot('.art', {
    dark: [19, 42, 19],
    light: [144, 169, 85],
    pixelSize: 3,
    shade: withCursor(shades.vertical(), { radius: 25, strength: 0.5 }),
});
ditherPlot('.about', {
    dark: [79, 119, 45],
    light: [144, 169, 85],
    pixelSize: 6,
    shade: withCursor(shades.ripples(0.25), { radius: 25, strength: 0.5 }),
});
ditherPlot('.writing', {
    dark: [144, 169, 85],
    light: [236, 243, 158],
    pixelSize: 2,
    shade: withCursor(shades.waves(0.2), { radius: 25, strength: 0.5 }),
});
ditherPlot('.socials', {
    dark: [49, 87, 44],
    light: [79, 119, 45],
    pixelSize: 4,
    shade: withCursor(shades.diagonal(), { radius: 25, strength: 0.5 }),
});
ditherPlot('.cv', {
    dark: [19, 42, 19],
    light: [144, 169, 85],
    pixelSize: 5,
    shade: withCursor(shades.ripples(0.15), { radius: 25, strength: 0.5 }),
});
ditherPlot('.excited', {
    dark: [144, 169, 85],
    light: [236, 243, 158],
    pixelSize: 6,
    shade: withCursor(shades.diagonal(0.15), { radius: 25, strength: 0.5 }),
});
ditherPlot('.thank-you', {
    dark: [79, 119, 45],
    light: [144, 169, 85],
    pixelSize: 3,
    shade: withCursor(shades.vertical(), { radius: 25, strength: 0.5 }),
});
ditherPlot('#about-dialog', {
    dark: [144, 169, 85],
    light: [79, 119, 45],
    pixelSize: 6,
    shade: shades.vertical(0.25),
});