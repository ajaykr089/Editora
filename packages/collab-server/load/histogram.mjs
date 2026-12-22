// Latencies in milliseconds, counted in buckets: 1 ms wide up to 100 ms, 10 ms up to 1 s, 100 ms up to 10 s, then
// one bucket for anything slower. Small enough to send between processes every few seconds.
const edges = [];
for (let ms = 1; ms <= 100; ms++) edges.push(ms);
for (let ms = 110; ms <= 1000; ms += 10) edges.push(ms);
for (let ms = 1100; ms <= 10_000; ms += 100) edges.push(ms);

export class Histogram {
  constructor(buckets = new Array(edges.length + 1).fill(0)) {
    this.buckets = buckets;
  }
  add(ms) {
    let low = 0;
    let high = edges.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (ms <= edges[mid]) high = mid;
      else low = mid + 1;
    }
    this.buckets[low]++;
  }
  merge(buckets) {
    buckets.forEach((count, i) => (this.buckets[i] += count));
  }
  /** The buckets so far, starting again from empty. */
  drain() {
    const out = this.buckets;
    this.buckets = new Array(edges.length + 1).fill(0);
    return out;
  }
  get count() {
    return this.buckets.reduce((a, b) => a + b, 0);
  }
  /** The upper edge of the bucket holding the p-th percentile (Infinity: slower than 10 s). */
  percentile(p) {
    const total = this.count;
    if (!total) return null;
    let seen = 0;
    for (let i = 0; i < this.buckets.length; i++) {
      seen += this.buckets[i];
      if (seen >= total * (p / 100)) return i < edges.length ? edges[i] : Infinity;
    }
    return Infinity;
  }
}
