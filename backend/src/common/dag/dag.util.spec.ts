import { hasDependencyCycle } from './dag.util';

describe('DAG Cycle Detector for Gantt Task Dependencies', () => {
  it('rejects self-dependency (A -> A)', () => {
    expect(hasDependencyCycle([], 't1', [{ predecessorId: 't1', type: 'FS' }])).toBe(true);
  });

  it('allows valid parallel & integration DAG (PRD -> API Review -> [FE || BE (SS)] -> Integration (FF))', () => {
    const existing = [
      { predecessorId: 't-prd', successorId: 't-api' },
      { predecessorId: 't-api', successorId: 't-be' },
      { predecessorId: 't-api', successorId: 't-fe' },
      { predecessorId: 't-be', successorId: 't-fe' }, // SS parallel sync
    ];
    expect(
      hasDependencyCycle(existing, 't-int', [
        { predecessorId: 't-be', type: 'FF' },
        { predecessorId: 't-fe', type: 'FF' },
      ]),
    ).toBe(false);
  });

  it('detects direct 2-node cycle (A -> B and B -> A)', () => {
    const existing = [{ predecessorId: 'A', successorId: 'B' }];
    expect(hasDependencyCycle(existing, 'A', [{ predecessorId: 'B', type: 'FS' }])).toBe(true);
  });

  it('detects multi-hop cycle (A -> B -> C -> D -> A)', () => {
    const existing = [
      { predecessorId: 'A', successorId: 'B' },
      { predecessorId: 'B', successorId: 'C' },
      { predecessorId: 'C', successorId: 'D' },
    ];
    expect(hasDependencyCycle(existing, 'A', [{ predecessorId: 'D', type: 'SS' }])).toBe(true);
  });
});
