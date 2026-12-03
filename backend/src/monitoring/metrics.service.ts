import { Injectable } from '@nestjs/common';

type Labels = Record<string, string>;

const BUCKETS_SECONDS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

const key = (labels: Labels): string =>
  Object.keys(labels)
    .sort()
    .map((k) => `${k}="${labels[k].replace(/["\\\n]/g, '_')}"`)
    .join(',');

interface Histogram {
  buckets: number[];
  sum: number;
  count: number;
}

/**
 * Tiny dependency-free metrics registry that renders the Prometheus text exposition format.
 * (In production swap for prom-client / OpenTelemetry - the call sites stay the same.)
 * Labels must be LOW-CARDINALITY and PII-free (route templates, status codes, outcomes).
 */
@Injectable()
export class MetricsService {
  private readonly counters = new Map<string, Map<string, number>>();
  private readonly histograms = new Map<string, Map<string, Histogram>>();
  private readonly help = new Map<string, string>();
  private readonly startedAt = Date.now();

  describe(name: string, help: string): void {
    this.help.set(name, help);
  }

  inc(name: string, labels: Labels = {}, by = 1): void {
    const series = this.counters.get(name) ?? new Map<string, number>();
    const k = key(labels);
    series.set(k, (series.get(k) ?? 0) + by);
    this.counters.set(name, series);
  }

  observe(name: string, seconds: number, labels: Labels = {}): void {
    const series = this.histograms.get(name) ?? new Map<string, Histogram>();
    const k = key(labels);
    const h = series.get(k) ?? { buckets: BUCKETS_SECONDS.map(() => 0), sum: 0, count: 0 };
    BUCKETS_SECONDS.forEach((le, i) => {
      if (seconds <= le) h.buckets[i] += 1;
    });
    h.sum += seconds;
    h.count += 1;
    series.set(k, h);
    this.histograms.set(name, series);
  }

  /** Test helper / health detail. */
  counterValue(name: string, labels: Labels = {}): number {
    return this.counters.get(name)?.get(key(labels)) ?? 0;
  }

  render(): string {
    const out: string[] = [];
    const braces = (k: string, extra = '') => {
      const all = [k, extra].filter(Boolean).join(',');
      return all ? `{${all}}` : '';
    };

    for (const [name, series] of this.counters) {
      if (this.help.has(name)) out.push(`# HELP ${name} ${this.help.get(name)}`);
      out.push(`# TYPE ${name} counter`);
      for (const [k, v] of series) out.push(`${name}${braces(k)} ${v}`);
    }
    for (const [name, series] of this.histograms) {
      if (this.help.has(name)) out.push(`# HELP ${name} ${this.help.get(name)}`);
      out.push(`# TYPE ${name} histogram`);
      for (const [k, h] of series) {
        BUCKETS_SECONDS.forEach((le, i) => out.push(`${name}_bucket${braces(k, `le="${le}"`)} ${h.buckets[i]}`));
        out.push(`${name}_bucket${braces(k, 'le="+Inf"')} ${h.count}`);
        out.push(`${name}_sum${braces(k)} ${h.sum}`);
        out.push(`${name}_count${braces(k)} ${h.count}`);
      }
    }

    const mem = process.memoryUsage();
    out.push('# TYPE process_uptime_seconds gauge', `process_uptime_seconds ${(Date.now() - this.startedAt) / 1000}`);
    out.push('# TYPE process_resident_memory_bytes gauge', `process_resident_memory_bytes ${mem.rss}`);
    out.push('# TYPE nodejs_heap_used_bytes gauge', `nodejs_heap_used_bytes ${mem.heapUsed}`);
    return out.join('\n') + '\n';
  }
}
