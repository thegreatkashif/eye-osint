import { useEffect, useRef, useState } from "react";
import { type Pos, palette } from "./types";
declare const Cesium: typeof import("cesium");
export type Dot = Pos & {
  id: string;
  source: string;
  size: number;
  path?: Pos[];
};
type Props = {
  cells: (Pos & { count: number })[];
  dots: Dot[];
  focus?: Pos;
  onPick: (id: string) => void;
  clock: number;
  motion: boolean;
  fence?: Pos & { radius: number };
  selected?: string;
};
export function Globe({
  cells,
  dots,
  focus,
  onPick,
  clock,
  motion,
  fence,
  selected,
}: Props) {
  const host = useRef<HTMLDivElement>(null),
    ref = useRef<import("cesium").Viewer | null>(null);
  const [coords, readout] = useState("");
  const pick = useRef(onPick);
  pick.current = onPick;
  const [error, setError] = useState(false);
  useEffect(() => {
    try {
      const C = Cesium;
      const v = new C.Viewer(host.current!, {
        animation: false,
        timeline: false,
        homeButton: false,
        sceneModePicker: false,
        baseLayerPicker: false,
        geocoder: false,
        infoBox: false,
        selectionIndicator: false,
        fullscreenButton: false,
        navigationHelpButton: false,
        baseLayer: false,
        requestRenderMode: true,
        maximumRenderTimeChange: Infinity,
        scene3DOnly: true,
        msaaSamples: 1,
      });
      ref.current = v;
      v.scene.globe.enableLighting = true;
      v.scene.globe.baseColor = C.Color.fromCssColorString("#0e2935");
      v.scene.globe.atmosphereBrightnessShift = -0.12;
      v.scene.screenSpaceCameraController.minimumZoomDistance = 3000;
      v.camera.setView({
        destination: C.Cartesian3.fromDegrees(26, 23, 13400000),
      });
      const update = () => {
        const pos = v.camera.positionCartographic;
        readout(
          C.Math.toDegrees(pos.latitude).toFixed(2) +
            "° / " +
            C.Math.toDegrees(pos.longitude).toFixed(2) +
            "° · " +
            Math.round(pos.height / 1000).toLocaleString() +
            " km",
        );
      };
      update();
      v.camera.moveEnd.addEventListener(update);
      v.targetFrameRate = 30;
      C.TileMapServiceImageryProvider.fromUrl(
        "./cesium/Assets/Textures/NaturalEarthII/",
      )
        .then((provider) => {
          if (v.isDestroyed()) return;
          const layer = v.imageryLayers.addImageryProvider(provider);
          layer.brightness = 0.77;
          layer.saturation = 0.56;
          layer.contrast = 1.18;
          v.scene.requestRender();
        })
        .catch(() => setError(true));
      v.screenSpaceEventHandler.setInputAction(
        (e: import("cesium").ScreenSpaceEventHandler.PositionedEvent) => {
          const target = v.scene.pick(e.position)?.id;
          if (typeof target?.id === "string") pick.current(target.id);
        },
        C.ScreenSpaceEventType.LEFT_CLICK,
      );
      v.scene.renderError.addEventListener(() => setError(true));
      return () => {
        ref.current = null;
        v.destroy();
      };
    } catch {
      setError(true);
    }
  }, []);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.clock.currentTime = Cesium.JulianDate.fromDate(new Date(clock * 1000));
    v.scene.requestRender();
  }, [clock]);
  useEffect(() => {
    const v = ref.current;
    if (!v || !focus) return;
    v.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(
        focus.lon,
        focus.lat,
        focus.alt ?? 2200000,
      ),
      duration: motion ? 1.35 : 0,
    });
  }, [focus, motion]);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const C = Cesium;
    const point = (p: Pos) =>
      C.Cartesian3.fromDegrees(p.lon, p.lat, p.alt || 0);
    v.entities.removeAll();
    const seen = new Set<string>();
    for (const d of dots) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      const color = C.Color.fromCssColorString(palette[d.source] || "#5efaff");
      v.entities.add({
        id: d.id,
        position: point(d),
        point: {
          color,
          pixelSize: d.size + (selected === d.id ? 6 : 0),
          outlineColor:
            selected === d.id ? C.Color.WHITE : color.withAlpha(0.3),
          outlineWidth: 3,
        },
      });
      if (d.path && d.path.length > 1)
        v.entities.add({
          polyline: {
            positions: d.path.map(point),
            width: 3,
            material: new C.PolylineGlowMaterialProperty({
              color,
              glowPower: 0.3,
            }),
          },
        });
    }
    for (const cell of cells) {
      const heat = Math.log2(1 + cell.count);
      v.entities.add({
        position: point(cell),
        ellipse: {
          semiMajorAxis: 14500,
          semiMinorAxis: 14500,
          material: C.Color.fromHsl(
            Math.max(0.02, 0.49 - heat * 0.11),
            0.94,
            0.5,
            0.54,
          ),
          height: 50,
        },
      });
    }
    if (fence)
      v.entities.add({
        position: point(fence),
        ellipse: {
          semiMinorAxis: fence.radius * 1000,
          semiMajorAxis: fence.radius * 1000,
          material: C.Color.CYAN.withAlpha(0.14),
          outline: true,
          outlineColor: C.Color.CYAN,
          height: 1000,
        },
      });
    v.scene.requestRender();
  }, [dots, selected, fence, cells]);
  return (
    <>
      <div className="globe" ref={host} />
      {!error && (
        <>
          <div className="geoReadout">VIEW · {coords}</div>
          <div className="zoom">
            {[1, -1].map((n) => (
              <button
                key={n}
                aria-label={n === 1 ? "Zoom in" : "Zoom out"}
                onClick={() => {
                  const v = ref.current;
                  if (!v) return;
                  const step = v.camera.positionCartographic.height;
                  if (n === 1) v.camera.zoomIn(step * 0.42);
                  else v.camera.zoomOut(step * 0.65);
                  v.scene.requestRender();
                }}
              >
                {n === 1 ? "+" : "−"}
              </button>
            ))}
          </div>
        </>
      )}
      {error && (
        <p className="notice">
          3D view unavailable. Enable WebGL 2 and reload. The event list remains
          available.
        </p>
      )}
    </>
  );
}
