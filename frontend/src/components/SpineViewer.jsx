import { Canvas } from "@react-three/fiber";
import { OrbitControls, Text, Environment } from "@react-three/drei";
import { useMemo } from "react";
import * as THREE from "three";

/* ── palette ──────────────────────────────────────────────────── */
const SEVERITY_COLOR = {
  normal: "#00e676", mild: "#ffd740", moderate: "#ff6d00", severe: "#ff1744",
};

function discColor(grade) {
  if (grade <= 2) return "#00e676";
  if (grade === 3) return "#ffd740";
  if (grade === 4) return "#ff6d00";
  return "#ff1744";
}

/* ── geometry constants ───────────────────────────────────────── */
// disc height shrinks / radius bulges with degeneration (index = grade-1)
const DISC_H_SCALE = [1.00, 1.00, 0.84, 0.66, 0.46];
const DISC_R_SCALE = [1.00, 1.00, 1.04, 1.08, 1.12];
const BASE_DISC_H  = 0.22;

const VERT_SIZES = [
  { r: 0.36, h: 0.52 }, // L1
  { r: 0.38, h: 0.54 }, // L2
  { r: 0.40, h: 0.56 }, // L3
  { r: 0.42, h: 0.58 }, // L4
  { r: 0.44, h: 0.55 }, // L5
];

// lordosis per level: z = anterior bow, rx = sagittal tilt
const LORDOSIS = [
  { z: 0.04, rx:  0.05 },
  { z: 0.14, rx:  0.03 },
  { z: 0.24, rx:  0.00 },
  { z: 0.22, rx: -0.07 },
  { z: 0.10, rx: -0.13 },
  { z: 0.00, rx: -0.16 },
];

const BONE_BASE  = "#c6b488";
const BONE_LIGHT = "#d9cba8";
const BONE_DARK  = "#ae9d70";

/* ── vertebral-body lathe profile ─────────────────────────────── */
// bottom → top ordering gives outward normals after revolution
function vertebralProfile(r, h) {
  return [
    new THREE.Vector2(r * 0.80, -h * 0.50), // bottom rim
    new THREE.Vector2(r * 1.03, -h * 0.43), // bottom endplate outer edge
    new THREE.Vector2(r * 0.97, -h * 0.26), // lower body
    new THREE.Vector2(r * 0.92,  0.00),      // waist (concave midpoint)
    new THREE.Vector2(r * 0.97,  h * 0.26), // upper body
    new THREE.Vector2(r * 1.00,  h * 0.43), // top endplate outer edge
    new THREE.Vector2(r * 0.80,  h * 0.50), // top rim
  ];
}

// pre-compute all 5 profiles so they're not re-created on each render
const VERT_PROFILES = VERT_SIZES.map(({ r, h }) => vertebralProfile(r, h));

// sacrum: narrow at coccygeal end (bottom), wide at S1 superior face (top)
const SAC_PROFILE = [
  new THREE.Vector2(0.12, -0.42),
  new THREE.Vector2(0.26, -0.26),
  new THREE.Vector2(0.38,  0.00),
  new THREE.Vector2(0.46,  0.22),
  new THREE.Vector2(0.50,  0.36),
  new THREE.Vector2(0.34,  0.42),
];

/* ── sub-components ───────────────────────────────────────────── */

function Vertebra({ index, position, rotation }) {
  const sz      = VERT_SIZES[Math.min(index, VERT_SIZES.length - 1)];
  const profile = VERT_PROFILES[Math.min(index, VERT_PROFILES.length - 1)];
  const archZ   = -(sz.r + 0.16);   // posterior arch z in local frame
  const pX      = sz.r * 0.48;      // pedicle lateral offset

  return (
    <group position={position} rotation={rotation}>
      {/* vertebral body — waisted lathe shape */}
      <mesh castShadow receiveShadow>
        <latheGeometry args={[profile, 32]} />
        <meshPhysicalMaterial
          color={BONE_BASE} roughness={0.64} metalness={0}
          clearcoat={0.16} clearcoatRoughness={0.75}
        />
      </mesh>

      {/* endplate caps (top & bottom) */}
      {[[sz.h * 0.50, -Math.PI / 2], [-sz.h * 0.50, Math.PI / 2]].map(([y, rx], i) => (
        <mesh key={i} position={[0, y, 0]} rotation={[rx, 0, 0]}>
          <circleGeometry args={[sz.r * 0.80, 32]} />
          <meshPhysicalMaterial
            color={BONE_LIGHT} roughness={0.54} metalness={0}
            clearcoat={0.22} clearcoatRoughness={0.68}
          />
        </mesh>
      ))}

      {/* pedicles — bilateral short bridges to posterior arch */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * pX, 0, archZ + sz.r * 0.32]} castShadow>
          <boxGeometry args={[sz.r * 0.34, sz.h * 0.54, sz.r * 0.64]} />
          <meshPhysicalMaterial color={BONE_DARK} roughness={0.70} metalness={0} clearcoat={0.10} clearcoatRoughness={0.80} />
        </mesh>
      ))}

      {/* laminae — posterior arch plate */}
      <mesh position={[0, 0, archZ]} castShadow>
        <boxGeometry args={[sz.r * 1.60, sz.h * 0.50, 0.17]} />
        <meshPhysicalMaterial color={BONE_DARK} roughness={0.70} metalness={0} clearcoat={0.10} clearcoatRoughness={0.80} />
      </mesh>

      {/* superior articular processes — project upward from lamina-pedicle junction */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * sz.r * 0.52, sz.h * 0.34, archZ + 0.05]}>
          <capsuleGeometry args={[0.062, 0.22, 4, 10]} />
          <meshPhysicalMaterial color={BONE_DARK} roughness={0.67} metalness={0} clearcoat={0.12} clearcoatRoughness={0.78} />
        </mesh>
      ))}

      {/* inferior articular processes — project downward, face the SAP of next vertebra */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * sz.r * 0.52, -sz.h * 0.34, archZ + 0.05]}>
          <capsuleGeometry args={[0.056, 0.18, 4, 10]} />
          <meshPhysicalMaterial color={BONE_DARK} roughness={0.67} metalness={0} clearcoat={0.12} clearcoatRoughness={0.78} />
        </mesh>
      ))}

      {/* spinous process — flat blade with wider tip */}
      <mesh position={[0, -sz.h * 0.04, archZ - 0.25]} rotation={[0.10, 0, 0]} castShadow>
        <boxGeometry args={[0.09, sz.h * 0.50, 0.42]} />
        <meshPhysicalMaterial color={BONE_BASE} roughness={0.68} metalness={0} clearcoat={0.12} clearcoatRoughness={0.78} />
      </mesh>
      <mesh position={[0, -sz.h * 0.04, archZ - 0.44]} rotation={[0.10, 0, 0]}>
        <boxGeometry args={[0.15, sz.h * 0.28, 0.11]} />
        <meshPhysicalMaterial color={BONE_BASE} roughness={0.68} metalness={0} clearcoat={0.12} clearcoatRoughness={0.78} />
      </mesh>

      {/* transverse processes — tapered capsule rotated to extend along X */}
      {[-1, 1].map((s) => (
        <mesh key={s}
          position={[s * (sz.r + 0.21), 0, archZ + sz.r * 0.20]}
          rotation={[0, 0, Math.PI / 2]}>
          <capsuleGeometry args={[0.050, 0.36, 4, 10]} />
          <meshPhysicalMaterial color={BONE_DARK} roughness={0.70} metalness={0} clearcoat={0.10} clearcoatRoughness={0.80} />
        </mesh>
      ))}
    </group>
  );
}

function Disc({ position, rotation, color, label, grade, selected, herniated, onClick }) {
  const gi = Math.min(grade - 1, DISC_H_SCALE.length - 1);
  const h  = BASE_DISC_H * DISC_H_SCALE[gi];
  const r  = 0.43 * DISC_R_SCALE[gi];

  return (
    <group position={position} rotation={rotation}
      onClick={(e) => { e.stopPropagation(); onClick?.(); }}>

      {/* annulus fibrosus */}
      <mesh castShadow>
        <cylinderGeometry args={[r, r, h, 32]} />
        <meshPhysicalMaterial
          color={color} emissive={color}
          emissiveIntensity={selected ? 0.55 : 0.15}
          roughness={0.42} metalness={0.06}
          clearcoat={0.08} clearcoatRoughness={0.60}
        />
      </mesh>

      {/* nucleus pulposus — inner brighter core */}
      <mesh>
        <cylinderGeometry args={[r * 0.46, r * 0.46, h * 0.72, 20]} />
        <meshPhysicalMaterial
          color={color} emissive={color}
          emissiveIntensity={selected ? 0.90 : 0.40}
          roughness={0.20} metalness={0.05}
          transparent opacity={0.88}
        />
      </mesh>

      {/* posterior herniation bulge */}
      {herniated && (
        <mesh position={[0, 0, -(r * 0.80)]}>
          <sphereGeometry args={[r * 0.28, 16, 12]} />
          <meshPhysicalMaterial
            color="#ff2020" emissive="#ff0000" emissiveIntensity={0.72}
            roughness={0.28} metalness={0.04}
            transparent opacity={0.90}
          />
        </mesh>
      )}

      <Text position={[r + 0.50, 0, 0]} fontSize={0.16}
        color={selected ? "#00d0ff" : "#5888a8"} anchorX="left" anchorY="middle">
        {label}
      </Text>
    </group>
  );
}

function Sacrum({ position, rotation }) {
  return (
    <group position={position} rotation={rotation}>
      {/* main tapered body */}
      <mesh castShadow receiveShadow>
        <latheGeometry args={[SAC_PROFILE, 28]} />
        <meshPhysicalMaterial color="#b4a47e" roughness={0.72} metalness={0} clearcoat={0.10} clearcoatRoughness={0.80} />
      </mesh>

      {/* S1 superior endplate cap */}
      <mesh position={[0, 0.42, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.34, 28]} />
        <meshPhysicalMaterial color={BONE_LIGHT} roughness={0.54} metalness={0} clearcoat={0.18} />
      </mesh>

      {/* coccygeal end cap */}
      <mesh position={[0, -0.42, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.12, 20]} />
        <meshPhysicalMaterial color="#b4a47e" roughness={0.74} />
      </mesh>

      {/* posterior sacral plate */}
      <mesh position={[0, 0, -0.44]} castShadow>
        <boxGeometry args={[0.84, 0.76, 0.26]} />
        <meshPhysicalMaterial color="#a89474" roughness={0.74} metalness={0} clearcoat={0.08} />
      </mesh>

      {/* median sacral crest */}
      <mesh position={[0, 0, -0.59]}>
        <boxGeometry args={[0.08, 0.62, 0.14]} />
        <meshPhysicalMaterial color={BONE_DARK} roughness={0.76} />
      </mesh>

      {/* sacral alae */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.58, 0.12, -0.12]} rotation={[0, 0, s * 0.20]}>
          <boxGeometry args={[0.36, 0.15, 0.44]} />
          <meshPhysicalMaterial color="#a89474" roughness={0.75} metalness={0} clearcoat={0.08} />
        </mesh>
      ))}
    </group>
  );
}

/* ── layout ───────────────────────────────────────────────────── */

export default function SpineViewer({ findings, selectedLevel, onSelectLevel }) {
  const layout = useMemo(() => {
    const n = findings.length;
    let cur = 0;
    const vertebraY = [];
    const discRows  = [];

    for (let i = 0; i < n; i++) {
      const sz    = VERT_SIZES[Math.min(i, VERT_SIZES.length - 1)];
      const gi    = Math.min(findings[i].pfirrmann_grade - 1, DISC_H_SCALE.length - 1);
      const dh    = BASE_DISC_H * DISC_H_SCALE[gi];

      vertebraY.push(cur - sz.h / 2);
      cur -= sz.h;
      discRows.push({ finding: findings[i], y: cur - dh / 2 });
      cur -= dh;
    }

    const sacH  = 0.85;
    const sacY  = cur - sacH / 2;
    cur -= sacH;

    const topY  = vertebraY[0] + VERT_SIZES[0].h / 2; // = 0 by construction
    const botY  = sacY - sacH / 2;
    const shift = -(topY + botY) / 2;
    const totalH = topY - botY;

    const vertebrae = vertebraY.map((y, i) => {
      const ld = LORDOSIS[Math.min(i, LORDOSIS.length - 1)];
      return { index: i, y: y + shift, z: ld.z, rx: ld.rx };
    });

    const discs = discRows.map(({ finding, y }, i) => {
      const ldA = LORDOSIS[Math.min(i,     LORDOSIS.length - 1)];
      const ldB = LORDOSIS[Math.min(i + 1, LORDOSIS.length - 1)];
      return { finding, y: y + shift, z: (ldA.z + ldB.z) / 2, rx: (ldA.rx + ldB.rx) / 2 };
    });

    const sacLd  = LORDOSIS[LORDOSIS.length - 1];
    const sacrum = { y: sacY + shift, z: sacLd.z, rx: sacLd.rx };

    // anterior ligament sits at average anterior-face Z of all vertebrae
    const ligZ = vertebrae.reduce((sum, v, i) => {
      return sum + v.z + VERT_SIZES[Math.min(i, VERT_SIZES.length - 1)].r;
    }, 0) / vertebrae.length;

    return { vertebrae, discs, sacrum, ligZ, totalH };
  }, [findings]);

  return (
    <div>
      <div style={{
        width: "100%", height: 560,
        background: "linear-gradient(180deg, #010a14 0%, #021020 100%)",
      }}>
        <Canvas camera={{ position: [5, 0.4, 4.5], fov: 50 }} shadows>
          {/* HDR env for PBR clearcoat and reflections */}
          <Environment preset="studio" background={false} />

          {/* key light */}
          <directionalLight position={[4, 8, 5]} intensity={1.10} color="#d8e8f8"
            castShadow shadow-mapSize-width={2048} shadow-mapSize-height={2048} />
          {/* fill / rim */}
          <directionalLight position={[-4, -2, 2]} intensity={0.22} color="#1a3060" />
          <directionalLight position={[0, -4, 5]}  intensity={0.16} color="#203060" />
          <ambientLight intensity={0.16} />
          {/* disc glow */}
          <pointLight position={[0,  2.5, 2.5]} intensity={0.48} color="#50aaff" distance={9} />
          <pointLight position={[0, -3.0, 2.0]} intensity={0.26} color="#2060b0" distance={8} />

          <group>
            {layout.vertebrae.map((v) => (
              <Vertebra key={`v${v.index}`}
                index={v.index} position={[0, v.y, v.z]} rotation={[v.rx, 0, 0]} />
            ))}

            {layout.discs.map((d) => (
              <Disc key={d.finding.level}
                position={[0, d.y, d.z]} rotation={[d.rx, 0, 0]}
                color={discColor(d.finding.pfirrmann_grade)}
                grade={d.finding.pfirrmann_grade}
                label={d.finding.level}
                selected={d.finding.level === selectedLevel}
                herniated={d.finding.raw?.Herniation > 0.5}
                onClick={() => onSelectLevel(d.finding.level)}
              />
            ))}

            <Sacrum position={[0, layout.sacrum.y, layout.sacrum.z]}
              rotation={[layout.sacrum.rx, 0, 0]} />

            {/* anterior longitudinal ligament — thin strip hugging vertebral body fronts */}
            <mesh position={[0, 0, layout.ligZ + 0.03]}>
              <boxGeometry args={[0.22, layout.totalH * 0.88, 0.04]} />
              <meshPhysicalMaterial color="#d0c09a" roughness={0.86} metalness={0}
                transparent opacity={0.48} />
            </mesh>
          </group>

          <OrbitControls
            enablePan={false}
            enableDamping
            dampingFactor={0.06}
            minDistance={3}
            maxDistance={20}
            target={[0, 0, 0.12]}
          />
        </Canvas>
      </div>

      <div style={{
        padding: "10px 16px", display: "flex", gap: 18, flexWrap: "wrap",
        fontSize: "0.65rem", color: "rgba(210,225,240,0.40)",
        letterSpacing: "0.1em", textTransform: "uppercase",
        borderTop: "1px solid rgba(0,160,220,0.1)", fontFamily: "var(--sans)",
      }}>
        {Object.entries(SEVERITY_COLOR).map(([label, color]) => (
          <span key={label} style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{
              width: 8, height: 8, borderRadius: "50%", background: color,
              display: "inline-block", boxShadow: `0 0 6px ${color}`,
            }} />
            {label}
          </span>
        ))}
        <span style={{ marginLeft: "auto", opacity: 0.5 }}>Drag to rotate · Scroll to zoom</span>
      </div>
    </div>
  );
}
