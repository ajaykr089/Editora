import * as React from 'react';
import { WorkflowBuilder as Builder } from './builder';
import type { WorkflowBuilderOptions, WorkflowGraph } from './types';

export interface WorkflowBuilderProps extends Omit<WorkflowBuilderOptions, 'value'> {
  /** Controlled value: the builder follows it, and `onChange` reports each edit. */
  value?: WorkflowGraph;
  /** Starting value when you do not control it. */
  defaultValue?: WorkflowGraph;
  className?: string;
  style?: React.CSSProperties;
  id?: string;
}

const OPTION_KEYS = [
  'stepTypes', 'mode', 'run', 'theme', 'header', 'palette', 'inspector', 'minimap', 'readOnly', 'snap', 'nodeSize', 'labels',
  'validation', 'issues', 'errorHandling', 'expressions', 'values',
] as const;

/**
 * The workflow builder for React. The ref gives the builder itself (`undo()`, `fitView()`, `tidy()`, `addStep()`…).
 * It renders a `<div>` that fills its parent's height: give the parent one.
 */
export const WorkflowBuilder = React.forwardRef<Builder | null, WorkflowBuilderProps>(function WorkflowBuilder(props, ref) {
  const hostRef = React.useRef<HTMLDivElement>(null);
  const [builder, setBuilder] = React.useState<Builder | null>(null);
  const latest = React.useRef(props);
  latest.current = props;

  React.useLayoutEffect(() => {
    const p = latest.current;
    const instance = new Builder(hostRef.current!, {
      ...Object.fromEntries(OPTION_KEYS.filter((k) => p[k] !== undefined).map((k) => [k, p[k]])),
      value: p.value ?? p.defaultValue,
      selected: p.selected,
      nonce: p.nonce,
      onChange: (graph, change) => latest.current.onChange?.(graph, change),
      onSelect: (id) => latest.current.onSelect?.(id),
      onAction: (detail) => latest.current.onAction?.(detail),
      onIssues: (issues) => latest.current.onIssues?.(issues),
    });
    setBuilder(instance);
    return () => {
      instance.destroy();
      setBuilder(null);
    };
  }, []);

  React.useImperativeHandle(ref, () => builder as Builder, [builder]);

  React.useEffect(() => {
    if (!builder || !props.value) return;
    if (JSON.stringify(props.value) !== JSON.stringify(builder.getValue())) builder.setValue(props.value);
  }, [builder, props.value]);

  const deps = OPTION_KEYS.map((k) => props[k]);
  React.useEffect(() => {
    if (!builder) return;
    const p = latest.current;
    builder.setOptions(Object.fromEntries(OPTION_KEYS.filter((k) => k in p).map((k) => [k, p[k]])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [builder, ...deps]);

  return React.createElement('div', {
    ref: hostRef,
    id: props.id,
    className: props.className,
    style: { height: '100%', ...props.style },
  });
});

export type { WorkflowBuilderOptions, WorkflowGraph } from './types';
export type * from './types';
