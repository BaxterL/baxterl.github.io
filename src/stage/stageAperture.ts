import {
  TAU,
  beatPulse,
  clamp,
  drawStar4,
  easeOutBack,
  easeOutExpo,
  electricalSnap,
  lerp,
  smoothstep,
} from './math';
import { rgba, type ThemePalette } from './theme';
import { type Camera3D, projectPlane } from './zEngine';

export interface ApertureDock {
  /** 0 = hero intro centered, 1 = pixel-locked onto PosterEngine's astrolabe */
  p: number;
  /** Exact target outer vernier limb radius in CSS px (0.62 * actorM) */
  targetLimbR: number;
  /** Exact target inner field radius in CSS px (0.88 * fieldM) */
  targetFieldR: number;
}

export interface ApertureParams {
  t: number;
  pointerEnergy: number;
  reducedMotion: boolean;
  dock: ApertureDock;
}

export interface ApertureTelemetry {
  angleDeg: number;
}

/** Timeline landmarks: Stage 0 (Boot) -> Stage 1 (Warp) -> Stage 2 (Aperture Lock) -> Dock -> Live */
export const STAGE2_START = 2.35;
export const DOCK_START = 3.15;
export const DOCK_END = 4.0;
export const STAGE3_START = 4.0;

/**
 * STAGE 2 (2.35s – 3.15s) & DOCK (3.15s – 4.00s) · 3D Z-AXIS MECHANICAL APERTURE
 *
 * Seamless 1:1 morph into PosterEngine's live constructivist astrolabe:
 *  1. Deep Core (wz = 4.60): Accent ✦ coordinate star + reticle -> field core star
 *  2. Inner Layer (wz = 4.20 → 2.40): 7 nested square frames -> 5 retract, 2 refine into field frames
 *  3. Middle Layer (wz = 2.16 → 1.62): 4 segmented arc bands -> 2 retract, 2 slim into field arcs
 *  4. Outer Layer (wz = 1.38): Vernier graduated limb + 4 orbital satellites -> orbitMain
 */
export function renderMechanicalAperture(
  ctx: CanvasRenderingContext2D,
  cam: Camera3D,
  palette: ThemePalette,
  params: ApertureParams
): ApertureTelemetry {
  const { t, pointerEnergy, reducedMotion, dock } = params;
  const dp = clamp(dock.p);
  const targetLimbR = dock.targetLimbR;
  const targetFieldR = dock.targetFieldR;

  const stage2T = reducedMotion ? 10 : Math.max(0, t - STAGE2_START);
  const idleT = reducedMotion ? 0 : Math.max(0, t - STAGE3_START);

  const lockKick =
    reducedMotion || t < STAGE2_START
      ? 0
      : Math.exp(-Math.max(0, t - (STAGE2_START + 0.02)) / 0.22) * (1 - dp);
  const breath =
    reducedMotion || dp >= 1
      ? 0
      : (t < DOCK_START
          ? beatPulse(stage2T, 0.55, 0.16) * 0.42
          : 0.5 + 0.5 * Math.sin(idleT * 1.45)) *
        (1 - dp);

  const lockRotP = reducedMotion ? 1 : easeOutBack(clamp(stage2T / 1.05), 1.38);
  const masterAngle = lockRotP * (Math.PI / 4) * (1 - dp * 0.35);

  // ===========================================================================
  // 1. DEEPEST CORE (wz = 4.60): ACCENT ✦ COORDINATE STAR + RETICLE
  // ===========================================================================
  {
    const coreZ = 4.6;
    const plane = projectPlane(coreZ, cam);
    const starIgnition = reducedMotion ? 1 : electricalSnap(t, 0.0);

    if (plane.visible && starIgnition > 0) {
      const nearFade = clamp((plane.dz - 0.12) / 0.45);
      const introStarR =
        t < STAGE2_START
          ? lerp(12, 18, clamp((t - 0.9) / (STAGE2_START - 0.9))) *
            (1 + (reducedMotion ? 0 : beatPulse(t, 0.45, 0.1) * 0.16))
          : clamp(
              44 * plane.scale * (1 + lockKick * 0.2 + breath * 0.04 + pointerEnergy * 0.03),
              10,
              26
            );

      const dockedStarR = clamp(targetFieldR * 0.17, 10, 22);
      const starR = lerp(introStarR, dockedStarR, dp);

      const introRot = reducedMotion ? 0 : t < STAGE2_START ? t * 0.45 : -masterAngle * 0.65;
      // Converge rotation cleanly to 0 at dock so cardinal star tips lock onto the axes
      const starRot = lerp(introRot, 0, smoothstep(0.15, 0.95, dp));

      ctx.save();
      ctx.globalAlpha = starIgnition * nearFade;

      if (stage2T > 0.04 || reducedMotion) {
        const retP = reducedMotion ? 1 : easeOutExpo(clamp(stage2T / 0.45));
        const retOuter = starR * lerp(1.88, 1.95, dp) * retP;
        const retInner = starR * lerp(1.18, 1.22, dp);
        ctx.strokeStyle = rgba(palette.fgRgb, lerp(0.32, 0.34, dp));
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(plane.cx - retOuter, plane.cy);
        ctx.lineTo(plane.cx - retInner, plane.cy);
        ctx.moveTo(plane.cx + retInner, plane.cy);
        ctx.lineTo(plane.cx + retOuter, plane.cy);
        ctx.moveTo(plane.cx, plane.cy - retOuter);
        ctx.lineTo(plane.cx, plane.cy - retInner);
        ctx.moveTo(plane.cx, plane.cy + retInner);
        ctx.lineTo(plane.cx, plane.cy + retOuter);
        ctx.stroke();

        ctx.strokeStyle = rgba(palette.accentRgb, 0.48 * retP);
        ctx.setLineDash([2, 4]);
        ctx.beginPath();
        ctx.arc(plane.cx, plane.cy, starR * lerp(1.48, 1.52, dp), 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      drawStar4(ctx, plane.cx, plane.cy, starR, starR * 0.22, palette.accent, starRot);
      ctx.restore();
    }
  }

  if (!reducedMotion && t < STAGE2_START) {
    return {
      angleDeg: (((t * 160) % 360) + 360) % 360,
    };
  }

  // ===========================================================================
  // 2. INNER LAYER (Deep Z Planes: wz = 4.20 down to 2.40, 7 Nested Frames)
  //    5 intro-only frames retract cleanly; 2 keeper frames (i=2 diamond, i=4 dashed square)
  //    refine seamlessly into PosterEngine's `field` frames.
  // ===========================================================================
  const squareCount = 7;
  const retractFade = 1 - smoothstep(0.05, 0.68, dp);

  for (let i = squareCount - 1; i >= 0; i--) {
    const isOuterKeeper = i === 2;
    const isInnerKeeper = i === 4;
    const isKeeper = isOuterKeeper || isInnerKeeper;

    if (!isKeeper && retractFade <= 0.01) continue;

    const wz = 2.4 + i * 0.3;
    const plane = projectPlane(wz, cam);
    if (!plane.visible) continue;

    const delay = (squareCount - 1 - i) * 0.048;
    const enterP = reducedMotion ? 1 : easeOutBack(clamp((stage2T - delay) / 0.5), 1.45);
    if (enterP <= 0.01) continue;

    const nearFade = clamp((plane.dz - 0.14) / 0.42);
    const farVisibility = clamp(1 - (plane.dz - 3.8) / 4.2, 0.28, 1);

    const worldSize = lerp(268, 122, i / (squareCount - 1));
    const introSize = worldSize * plane.scale * enterP * (1 + breath * 0.016 * (1 - i / squareCount));
    const dockedSize = isOuterKeeper
      ? targetFieldR * 1.12
      : isInnerKeeper
        ? targetFieldR * 0.78
        : introSize * lerp(1, 0.72, smoothstep(0.05, 0.68, dp));

    const size = lerp(introSize, dockedSize, dp);
    if (size < 8 || size > Math.max(cam.width, cam.height) * 2.4) continue;

    const lagWave =
      reducedMotion || dp >= 1
        ? 0
        : (Math.sin(t * 1.35 - i * 0.38) * 0.085 + lockKick * (i * 0.04)) * (1 - dp);
    const introRot = cam.roll + Math.PI / 4 + masterAngle * 0.5 - i * 0.08 + lagWave;
    const targetRot = isOuterKeeper ? Math.PI / 4 : 0;
    const layerRot = isKeeper ? lerp(introRot, targetRot, smoothstep(0.05, 0.92, dp)) : introRot;

    const isBoldFrame = i % 2 === 0;
    const isDashedEcho = i === 1 || i === 4;
    const baseAlpha = lerp(0.86, 0.48, i / (squareCount - 1)) * nearFade * farVisibility;
    const targetAlpha = isOuterKeeper ? 0.48 : 0.34;
    const frameAlpha = isKeeper ? lerp(baseAlpha, targetAlpha, dp) : baseAlpha * retractFade;
    if (frameAlpha <= 0.01) continue;

    ctx.save();
    ctx.translate(plane.cx, plane.cy);
    ctx.rotate(layerRot);
    ctx.globalAlpha = frameAlpha;

    const half = size * 0.5;
    const introLw = isBoldFrame
      ? clamp(lerp(3.2, 1.5, i / (squareCount - 1)) * (plane.scale / 0.62), 1.1, 4.4)
      : clamp(1.2 * (plane.scale / 0.62), 0.85, 1.9);
    const targetLw = isOuterKeeper ? 1.2 : 1;
    const lw = isKeeper ? lerp(introLw, targetLw, dp) : introLw;

    ctx.strokeStyle = palette.fg;
    ctx.lineWidth = lw;
    if (isDashedEcho) {
      ctx.setLineDash([5, 5]);
    }
    ctx.strokeRect(-half, -half, size, size);
    ctx.setLineDash([]);

    if ((isBoldFrame || isOuterKeeper) && size > 42) {
      const pip = isOuterKeeper ? lerp(clamp(introLw * 1.15, 2, 4.5), 3, dp) : clamp(lw * 1.1, 2, 4.5);
      ctx.fillStyle = isOuterKeeper || i === squareCount - 1 ? palette.accent : palette.fg;
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          ctx.fillRect(sx * half - pip * 0.5, sy * half - pip * 0.5, pip, pip);
        }
      }
    }

    ctx.restore();
  }

  // ===========================================================================
  // 3. MIDDLE LAYER (Mid Z Planes: wz = 2.16 down to 1.62)
  //    2 intro-only bands retract cleanly; the accent 4-seg band & mono 6-seg band
  //    slim down and lock onto PosterEngine's `field` segmented orbital arcs!
  // ===========================================================================
  const arcBands = [
    {
      wz: 2.16,
      worldR: 186,
      baseLw: 7.5,
      segs: 3,
      dir: -1,
      speed: 0.28,
      baseDuty: 0.42,
      breathAmp: 0.07,
      isAccent: false,
      delay: 0.12,
      alpha: 0.72,
      keep: null as null | 'accent' | 'mono',
    },
    {
      wz: 1.98,
      worldR: 196,
      baseLw: 4.5,
      segs: 8,
      dir: 1,
      speed: 0.44,
      baseDuty: 0.36,
      breathAmp: 0.06,
      isAccent: false,
      delay: 0.18,
      alpha: 0.78,
      keep: null as null | 'accent' | 'mono',
    },
    {
      wz: 1.8,
      worldR: 204,
      baseLw: 11.5,
      segs: 4,
      dir: -1,
      speed: 0.34,
      baseDuty: 0.42,
      breathAmp: 0.08,
      isAccent: true,
      delay: 0.24,
      alpha: 0.94,
      keep: 'accent' as const,
    },
    {
      wz: 1.62,
      worldR: 208,
      baseLw: 6.0,
      segs: 6,
      dir: 1,
      speed: 0.22,
      baseDuty: 0.46,
      breathAmp: 0.05,
      isAccent: false,
      delay: 0.3,
      alpha: 0.84,
      keep: 'mono' as const,
    },
  ];

  const bandRetractFade = 1 - smoothstep(0.1, 0.72, dp);

  for (let b = 0; b < arcBands.length; b++) {
    const band = arcBands[b];
    if (!band.keep && bandRetractFade <= 0.01) continue;

    const plane = projectPlane(band.wz, cam);
    if (!plane.visible) continue;

    const enterP = reducedMotion ? 1 : easeOutBack(clamp((stage2T - band.delay) / 0.54), 1.4);
    if (enterP <= 0.01) continue;

    const nearFade = clamp((plane.dz - 0.16) / 0.38);
    const introR = band.worldR * plane.scale * enterP;
    const dockedR =
      band.keep === 'accent'
        ? targetFieldR * 0.96
        : band.keep === 'mono'
          ? targetFieldR * 0.8
          : introR * lerp(1, 0.82, smoothstep(0.1, 0.72, dp));

    const r = lerp(introR, dockedR, dp);
    if (r < 10 || r > Math.max(cam.width, cam.height) * 2.1) continue;

    const introLw = clamp(band.baseLw * plane.scale, 2.0, 16);
    const dockedLw = band.keep === 'accent' ? 3.2 : 1.6;
    const lw = band.keep ? lerp(introLw, dockedLw, dp) : introLw * lerp(1, 0.5, dp);

    const introRot =
      cam.roll +
      band.dir * (lockRotP * (Math.PI / 3) * (0.65 + b * 0.15) + b * 0.45);
    const rot = band.keep ? lerp(introRot, 0, smoothstep(0.1, 0.95, dp)) : introRot;

    const dutyOsc =
      reducedMotion || dp >= 1
        ? 0
        : (Math.sin(t * (1.8 + b * 0.35) + b * 1.7) * band.breathAmp + lockKick * 0.07) * (1 - dp);
    const duty = clamp(band.baseDuty + dutyOsc, 0.16, 0.78);
    const span = TAU / band.segs;

    const targetAlpha = band.keep === 'accent' ? 0.85 : 0.52;
    const bandAlpha = band.keep
      ? lerp(band.alpha * nearFade, targetAlpha, dp)
      : band.alpha * nearFade * bandRetractFade;
    if (bandAlpha <= 0.01) continue;

    ctx.save();
    ctx.translate(plane.cx, plane.cy);
    ctx.rotate(rot);
    ctx.globalAlpha = bandAlpha;
    ctx.strokeStyle = band.isAccent ? palette.accent : palette.fg;
    ctx.lineWidth = lw;
    ctx.lineCap = 'butt';

    for (let s = 0; s < band.segs; s++) {
      const a0 = s * span;
      ctx.beginPath();
      ctx.arc(0, 0, r, a0, a0 + span * duty);
      ctx.stroke();
    }

    if (band.isAccent) {
      ctx.strokeStyle = rgba(palette.fgRgb, 0.16);
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  // ===========================================================================
  // 4. OUTER LAYER (Near Z Plane: wz = 1.38)
  //    Locks directly onto PosterEngine's `orbitMain` outer graduated limb (r = 0.62 * m),
  //    dashed satellite orbit (r = 0.50 * m), and inner accent ring (r = 0.34 * m).
  // ===========================================================================
  const outerZ = 1.38;
  const outerPlane = projectPlane(outerZ, cam);
  const outerEnter = reducedMotion ? 1 : easeOutBack(clamp((stage2T - 0.26) / 0.62), 1.28);

  if (outerPlane.visible && outerEnter > 0.01) {
    const nearFade = clamp((outerPlane.dz - 0.16) / 0.36);
    const rIntro = 202 * outerPlane.scale * outerEnter;
    const rLimb = lerp(rIntro, targetLimbR, dp);

    if (rLimb > 16 && rLimb < Math.max(cam.width, cam.height) * 2.2) {
      const introOrbitRot = cam.roll + (reducedMotion ? 0 : lockRotP * 0.22);
      const orbitRot = lerp(introOrbitRot, 0, smoothstep(0.1, 0.95, dp));

      const rSat = lerp(rLimb - 10, rLimb * (0.5 / 0.62), dp);
      const rInnerDash = rLimb * (0.34 / 0.62);

      ctx.save();
      ctx.translate(outerPlane.cx, outerPlane.cy);
      ctx.globalAlpha = nearFade;

      ctx.save();
      ctx.rotate(orbitRot);

      // Inner accent dashed ring fades in during dock so ring density matches orbitMain
      if (dp > 0.15) {
        const innerA = smoothstep(0.15, 0.85, dp) * 0.56;
        ctx.strokeStyle = rgba(palette.accentRgb, innerA);
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, rInnerDash, 0, TAU);
        ctx.stroke();
      }

      // Satellite dashed orbital ring (rSat -> 0.50 * actorM)
      ctx.strokeStyle = rgba(palette.fgRgb, lerp(0.56, 0.5, dp));
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, rSat, 0, TAU);
      ctx.stroke();

      // Graduated vernier limb circle (rLimb -> 0.62 * actorM)
      ctx.setLineDash([]);
      ctx.strokeStyle = lerp(0.24, 0.52, dp) > 0.35
        ? rgba(palette.accentRgb, lerp(0.22, 0.58, dp))
        : rgba(palette.fgRgb, 0.24);
      ctx.beginPath();
      ctx.arc(0, 0, rLimb, 0, TAU);
      ctx.stroke();

      // 72 vernier degree ticks
      ctx.beginPath();
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * TAU;
        const isCardinal = i % 18 === 0;
        const isMajor = i % 6 === 0;
        const len = isCardinal ? 11 : isMajor ? 7 : 3.5;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        ctx.moveTo(ca * rLimb, sa * rLimb);
        ctx.lineTo(ca * (rLimb + len), sa * (rLimb + len));
      }
      ctx.strokeStyle = rgba(palette.fgRgb, lerp(0.44, 0.42, dp));
      ctx.lineWidth = 1;
      ctx.stroke();

      if (rLimb > 96) {
        ctx.font = '500 9px "JetBrains Mono", "Cascadia Code", monospace';
        ctx.fillStyle = rgba(palette.fgRgb, 0.46);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const degLabels = ['000°', '090°', '180°', '270°'];
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2 - Math.PI / 2;
          const lr = rLimb + 23;
          ctx.fillText(degLabels[k], Math.cos(a) * lr, Math.sin(a) * lr);
        }
      }

      // 4 orbital satellite nodes riding rSat
      const introSatRot = reducedMotion ? 0 : lockRotP * (Math.PI * 0.5);
      const satOrbitRot = lerp(introSatRot, 0, smoothstep(0.1, 0.95, dp));
      for (let k = 0; k < 4; k++) {
        const a = satOrbitRot + (k * Math.PI) / 2;
        const sx = Math.cos(a) * rSat;
        const sy = Math.sin(a) * rSat;
        const isAccent = k % 2 === 0;

        ctx.strokeStyle = isAccent ? rgba(palette.accentRgb, 0.55) : rgba(palette.fgRgb, 0.42);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(sx, sy, lerp(8.5, 7.5, dp), 0, TAU);
        ctx.stroke();

        ctx.fillStyle = isAccent ? palette.accent : palette.fg;
        ctx.beginPath();
        ctx.arc(sx, sy, isAccent ? lerp(3.5, 3.0, dp) : lerp(3.0, 2.5, dp), 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      // Fixed horizon cardinal calibration hairlines
      const calInner = rLimb + 26;
      const calOuter = rLimb + 42;
      ctx.strokeStyle = rgba(palette.fgRgb, 0.28);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-calOuter, 0);
      ctx.lineTo(-calInner, 0);
      ctx.moveTo(calInner, 0);
      ctx.lineTo(calOuter, 0);
      ctx.moveTo(0, -calOuter);
      ctx.lineTo(0, -calInner);
      ctx.moveTo(0, calInner);
      ctx.lineTo(0, calOuter);
      ctx.stroke();

      ctx.restore();
    }
  }

  return {
    angleDeg: ((((masterAngle * 180) / Math.PI) % 360) + 360) % 360,
  };
}
