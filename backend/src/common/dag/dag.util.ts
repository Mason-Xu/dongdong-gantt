export interface DepEdge {
  predecessorId: string;
  successorId: string;
}

/**
 * Checks whether replacing `targetTaskId`'s predecessor list with `newPredecessors`
 * introduces any directed cycle in the task dependency graph.
 */
export function hasDependencyCycle(
  existingEdges: DepEdge[],
  targetTaskId: string,
  newPredecessors: Array<{ predecessorId: string; type?: string }>,
): boolean {
  const adj = new Map<string, Set<string>>();

  const addEdge = (u: string, v: string) => {
    if (!adj.has(u)) adj.set(u, new Set());
    adj.get(u)!.add(v);
  };

  for (const edge of existingEdges) {
    if (edge.successorId === targetTaskId) continue; // replaced by newPredecessors
    addEdge(edge.predecessorId, edge.successorId);
  }

  for (const pred of newPredecessors) {
    if (pred.predecessorId === targetTaskId) return true;
    addEdge(pred.predecessorId, targetTaskId);
  }

  // Standard 3-color DFS cycle detection (0=unvisited, 1=visiting, 2=visited)
  const color = new Map<string, number>();
  const nodes = new Set<string>([...adj.keys()]);
  for (const targets of adj.values()) {
    for (const v of targets) nodes.add(v);
  }

  const dfs = (u: string): boolean => {
    color.set(u, 1);
    const neighbors = adj.get(u);
    if (neighbors) {
      for (const v of neighbors) {
        const c = color.get(v) ?? 0;
        if (c === 1) return true;
        if (c === 0 && dfs(v)) return true;
      }
    }
    color.set(u, 2);
    return false;
  };

  for (const node of nodes) {
    if ((color.get(node) ?? 0) === 0) {
      if (dfs(node)) return true;
    }
  }

  return false;
}
