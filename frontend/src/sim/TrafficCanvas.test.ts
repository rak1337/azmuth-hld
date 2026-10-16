import { expect, it } from 'vitest';
import { particlePoint } from './TrafficCanvas';
import type { FrameParticle } from './frame';
const layout={ source:{ x:0,y:0 },target:{ x:300,y:100 } };
const particle:FrameParticle={ request:1,stationId:'source',stationIndex:0,toStationId:'target',toStationIndex:1,dwellMs:20,sinceMs:0,untilMs:20,progress:0.5,stage:'routing',elapsedMs:10,onEdge:true };
it('does not put traffic on a guessed diagonal or back at its caller when route geometry is missing', () => {
  expect(particlePoint(particle,layout,new Map(),false)).toBeNull();
  expect(particlePoint(particle,layout,new Map([['source->target',[{ x:0,y:0 }]]]),false)).toBeNull();
});
it('follows the actual wire and preserves a real component position for work still at a station', () => {
  const route=[{ x:0,y:0 },{ x:100,y:0 },{ x:100,y:100 }];
  expect(particlePoint(particle,layout,new Map([['source->target',route]]),false)).toEqual({ x:100,y:0 });
  expect(particlePoint({ ...particle,onEdge:false,toStationId:null },layout,new Map(),false)).not.toBeNull();
});
