import { MetricsService } from '../monitoring/metrics.service';
import { DomainEvents } from './domain-events.service';

describe('DomainEvents', () => {
  it('runs handlers asynchronously and isolates failures', async () => {
    const metrics = new MetricsService();
    const events = new DomainEvents(metrics);
    let ran = false;
    events.on('x', () => {
      ran = true;
    });
    events.on('x', () => {
      throw new Error('boom');
    });

    events.emit('x', {});
    expect(ran).toBe(false); // not synchronous
    await new Promise((r) => setTimeout(r, 30));

    expect(ran).toBe(true);
    expect(metrics.counterValue('domain_events_total', { event: 'x', result: 'ok' })).toBe(1);
    expect(metrics.counterValue('domain_events_total', { event: 'x', result: 'error' })).toBe(1);
  });
});
