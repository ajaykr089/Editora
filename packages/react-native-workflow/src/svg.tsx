import { forwardRef, memo, useEffect, useImperativeHandle, useMemo, useRef, useState, type ForwardedRef } from 'react';
import { PixelRatio, Platform, View } from 'react-native';
import { Path, Svg, SvgXml } from 'react-native-svg';
import type { RenderWorkflowCurve } from './canvas';
import type { RenderWorkflowIcon } from './card';
import { PATHS } from './icons';
import { workflowToSvg, type WorkflowPictureOptions } from './picture';
import type { Size } from './geometry';
import type { WorkflowGraph } from './types';

const Icon = memo(function Icon({ inner, size, color }: { inner: string; size: number; color: string }) {
  const xml = `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner.replace(/currentColor/g, color)}</svg>`;
  return <SvgXml xml={xml} width={size} height={size} />;
});
/** For `renderIcon`: the icons of the web builder. Needs `react-native-svg`. */
export const renderWorkflowIcon: RenderWorkflowIcon = (icon, { size, color }) => {
  const inner = typeof icon === 'object' ? icon.svg : PATHS[icon];
  return inner ? <Icon inner={inner} size={size} color={color} /> : null;
};
/** For `renderCurve`: round lines. Keep it as it is, not in a function of your own that is new with each render. */
export const renderWorkflowCurve: RenderWorkflowCurve = ({ path, box: { x, y, width, height }, color, thickness, isDashed }) => (
  <Svg width={width} height={height} viewBox={`${x} ${y} ${width} ${height}`}>
    {/* Dashes that are taken away stay on an iPhone, so without them it is another path. */}
    <Path key={isDashed ? 'dashed' : 'whole'} d={path} fill="none" stroke={color} strokeWidth={thickness} strokeLinecap="butt" strokeDasharray={isDashed ? '6 4' : undefined} />
  </Svg>
);

export interface WorkflowPictureProps extends WorkflowPictureOptions {
  graph: WorkflowGraph;
  /** What a screen reader says of it: its title, for instance. */
  accessibilityLabel?: string;
  /** How wide it is on the screen; its height follows. Default 300. */
  width?: number;
}
export interface WorkflowPictureRef {
  /** The picture as a PNG in Base64, so many pixels wide. Default 2000, and less when it would get too large for a phone. */
  toPng(width?: number): Promise<string>;
}
/** More pixels than this do not fit into the memory of every phone. */
const PIXELS = 12_000_000;
interface Drawing {
  toDataURL(done: (data: string) => void, options: Size): void;
}
interface Job extends Size {
  id: number;
  done: (png: string) => void;
  fail: (error: Error) => void;
}
const take = (drawing: Drawing | null, { width, height, done, fail }: Omit<Job, 'id'>): void => {
  if (!drawing) fail(new Error('The picture is not on the screen.'));
  // Android puts line breaks into it.
  else drawing.toDataURL((data) => (data ? done(data.replace(/\s/g, '')) : fail(new Error('The picture could not be made.'))), { width, height });
};
/** Not seen, and only there until the picture is made of it. */
function Hidden({ xml, job }: { xml: string; job: Job }) {
  const own = useRef<Drawing | null>(null);
  const { width, height } = job;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', opacity: 0 }}>
      <View collapsable={false} onLayout={() => take(own.current, job)} style={{ position: 'absolute', width, height }}>
        <SvgXml xml={xml} override={{ ref: own, width, height }} />
      </View>
    </View>
  );
}
/** A workflow as a picture: to look at, and to save or share as a PNG. Set `opacity: 0` around it to only save it. */
export const WorkflowPicture = forwardRef(function WorkflowPicture({ graph, width = 300, accessibilityLabel, ...options }: WorkflowPictureProps, ref: ForwardedRef<WorkflowPictureRef>) {
  const xml = workflowToSvg(graph, options);
  const [, across, down] = useMemo(() => /viewBox="\S+ \S+ (\S+) (\S+)"/.exec(xml)!, [xml]).map(Number);
  const height = (width * down) / across;
  const own = useRef<Drawing | null>(null);
  const [jobs, setJobs] = useState<readonly Job[]>([]);
  const waiting = useRef(new Set<Job>());
  const last = useRef(0);
  useEffect(() => () => waiting.current.forEach(({ fail }) => fail(new Error('The picture is no longer on the screen.'))), []);
  useImperativeHandle(
    ref,
    () => ({
      toPng: (wish = 2000) =>
        new Promise((resolve, reject) => {
          const wide = Math.max(1, Math.round(Math.min(wish, Math.sqrt((PIXELS * across) / down))));
          const size = { width: wide, height: Math.max(1, Math.round((wide * down) / across)) };
          if (Platform.OS !== 'ios') {
            take(own.current, { ...size, done: resolve, fail: reject });
            return;
          }
          // An iPhone draws it as large as its view, with as many pixels for each point as the screen has.
          const ratio = PixelRatio.get();
          const end = () => {
            waiting.current.delete(job);
            setJobs((all) => all.filter((one) => one !== job));
          };
          const job: Job = {
            id: (last.current += 1), width: size.width / ratio, height: size.height / ratio,
            done: (png) => { end(); resolve(png); },
            fail: (error) => { end(); reject(error); },
          };
          waiting.current.add(job);
          setJobs((all) => [...all, job]);
        }),
    }),
    [across, down],
  );
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel} style={{ width, height }}>
      <SvgXml xml={xml} override={{ ref: own, width, height }} />
      {jobs.map((job) => (
        <Hidden key={job.id} xml={xml} job={job} />
      ))}
    </View>
  );
});
