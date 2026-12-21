const ALPHA_CUTOFF = 16;
const MIN_HOLE_PIXELS = 8;
const MIN_HOLE_FRACTION = 0.01;

/**
 * Returns true when a PNG-like RGBA image contains substantial transparent
 * regions enclosed by visible artwork. Transparent pixels connected to the
 * image edge are the normal outside background and do not count.
 */
export function hasEnclosedTransparency(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): boolean {
  const pixelCount = width * height;
  if (width <= 0 || height <= 0 || rgba.length < pixelCount * 4) {
    return false;
  }

  const isTransparent = (index: number) => rgba[index * 4 + 3]! < ALPHA_CUTOFF;
  const outside = new Uint8Array(pixelCount);
  const queue = new Int32Array(pixelCount);
  let head = 0;
  let tail = 0;

  const enqueueIfTransparent = (index: number) => {
    if (!outside[index] && isTransparent(index)) {
      outside[index] = 1;
      queue[tail++] = index;
    }
  };

  for (let x = 0; x < width; x++) {
    enqueueIfTransparent(x);
    enqueueIfTransparent((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    enqueueIfTransparent(y * width);
    enqueueIfTransparent(y * width + width - 1);
  }

  // Eight-way connectivity makes this conservative: a diagonal gap in an
  // outline still connects its transparent interior to the outside.
  while (head < tail) {
    const index = queue[head++]!;
    const x = index % width;
    const y = Math.floor(index / width);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
          enqueueIfTransparent(ny * width + nx);
        }
      }
    }
  }

  const visited = outside;
  const minimumTotal = Math.max(MIN_HOLE_PIXELS, pixelCount * MIN_HOLE_FRACTION);
  let enclosedPixels = 0;

  for (let start = 0; start < pixelCount; start++) {
    if (visited[start] || !isTransparent(start)) continue;

    head = 0;
    tail = 0;
    queue[tail++] = start;
    visited[start] = 1;
    let componentPixels = 0;

    while (head < tail) {
      const index = queue[head++]!;
      componentPixels++;
      const x = index % width;
      const y = Math.floor(index / width);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
          const next = ny * width + nx;
          if (!visited[next] && isTransparent(next)) {
            visited[next] = 1;
            queue[tail++] = next;
          }
        }
      }
    }

    if (componentPixels >= MIN_HOLE_PIXELS) {
      enclosedPixels += componentPixels;
      if (enclosedPixels >= minimumTotal) return true;
    }
  }

  return false;
}
