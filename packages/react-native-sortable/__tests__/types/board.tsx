import { SortableBoard } from '../../src';
interface Job { id: string; hours: number }
interface Col { id: string; title: string; items: Job[]; limit: number }
export const Check = ({ columns }: { columns: Col[] }) => (
  <SortableBoard
    columns={columns}
    keyExtractor={(job) => job.id}
    canDrag={(job) => job.hours > 1}
    onChange={(next, move) => { next[0].limit.toFixed(); move.item.hours.toFixed(); }}
    onColumnMove={(next) => { next[0].items[0].hours.toFixed(); }}
    renderColumnHeader={(column) => `${column.limit}`}
    renderItem={({ item, column }) => <>{item.hours + column.limit}</>}
  />
);
