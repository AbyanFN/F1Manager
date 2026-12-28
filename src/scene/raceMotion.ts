// With a target moving at v, the steady following distance is v / rate:
// (v / rate + v * dt) * (1 - gain) = v / rate. This stays true even
// when a long frame is immediately followed by a short one.
export function followGain(dt: number, rate: number): number {
  const step = dt * rate;
  return step / (1 + step);
}
