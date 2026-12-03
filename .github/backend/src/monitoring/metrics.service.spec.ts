import { MetricsService } from './metrics.service';

describe('MetricsService', () => {
  it('counts and renders Prometheus text', () => {
    const m = new MetricsService();
    m.inc('checkout_total', { outcome: 'success' });
    m.inc('checkout_total', { outcome: 'success' });
    m.observe('http_request_duration_seconds', 0.03, { route: '/x' });
    const text = m.render();
    expect(m.counterValue('checkout_total', { outcome: 'success' })).toBe(2);
    expect(text).toContain('checkout_total{outcome="success"} 2');
    expect(text).toContain('http_request_duration_seconds_count{route="/x"} 1');
    expect(text).toContain('le="+Inf"');
  });
});
