import React from 'react';
import { Box, ChevronRight } from 'lucide-react';
import * as THREE from 'three';

interface AxisGizmoWidgetProps {
  cameraQuat: [number, number, number, number];
  onSelectAxis: (axis: 'px' | 'nx' | 'py' | 'pz' | 'nz' | 'iso') => void;
  onFocusOrReset: () => void;
}

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

export const AxisGizmoWidget: React.FC<AxisGizmoWidgetProps> = ({
  cameraQuat,
  onSelectAxis,
  onFocusOrReset,
}) => {
  _q.set(cameraQuat[0], cameraQuat[1], cameraQuat[2], cameraQuat[3]).invert();

  const projectAxis = (x: number, y: number, z: number) => {
    _v.set(x, y, z).applyQuaternion(_q);
    return {
      x: 34 + _v.x * 22,
      y: 34 - _v.y * 22,
      z: _v.z,
    };
  };

  const axes: {
    id: 'px' | 'nx' | 'py' | 'pz' | 'nz';
    label: string;
    color: string;
    pos: { x: number; y: number; z: number };
    primary: boolean;
  }[] = [
    { id: 'px', label: 'X', color: '#ef4444', pos: projectAxis(1, 0, 0), primary: true },
    { id: 'py', label: 'Y', color: '#22c55e', pos: projectAxis(0, 1, 0), primary: true },
    { id: 'pz', label: 'Z', color: '#3b82f6', pos: projectAxis(0, 0, 1), primary: true },
    { id: 'nx', label: '-X', color: '#475569', pos: projectAxis(-1, 0, 0), primary: false },
    { id: 'nz', label: '-Z', color: '#475569', pos: projectAxis(0, 0, -1), primary: false },
  ];

  axes.sort((a, b) => a.pos.z - b.pos.z);

  return (
    <div className="flex flex-col items-end gap-1.5 select-none pointer-events-auto">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onSelectAxis('iso')}
          className="w-8 h-8 rounded-lg bg-[#161922]/92 hover:bg-[#1e2330] border border-white/12 text-slate-200 flex items-center justify-center shadow-lg cursor-pointer"
          title="3D Iso Camera View"
        >
          <Box className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onFocusOrReset}
          className="w-8 h-8 rounded-lg bg-[#161922]/92 hover:bg-[#1e2330] border border-white/12 text-slate-200 flex items-center justify-center shadow-lg cursor-pointer"
          title="Focus Selected Object"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="w-[68px] h-[68px] rounded-2xl bg-[#161922]/92 border border-white/12 shadow-xl relative overflow-hidden">
        <svg viewBox="0 0 68 68" className="w-full h-full">
          {axes
            .filter((a) => a.primary)
            .map((a) => (
              <line
                key={`line-${a.id}`}
                x1="34"
                y1="34"
                x2={a.pos.x}
                y2={a.pos.y}
                stroke={a.color}
                strokeWidth="2"
                strokeLinecap="round"
              />
            ))}
          <circle cx="34" cy="34" r="2.5" fill="#94a3b8" />
          {axes.map((a) => (
            <g
              key={a.id}
              onClick={() => onSelectAxis(a.id)}
              className="cursor-pointer"
            >
              <circle
                cx={a.pos.x}
                cy={a.pos.y}
                r={a.primary ? 6.5 : 4.5}
                fill={a.color}
                opacity={a.primary ? 0.96 : 0.72}
              />
              {a.primary && (
                <text
                  x={a.pos.x}
                  y={a.pos.y + 2.8}
                  textAnchor="middle"
                  fontSize="7.5"
                  fontWeight="700"
                  fill="#0b0d11"
                >
                  {a.label}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
};
