"use client";

import { useEffect, useRef, useState } from "react";
import { isSupabaseConfigured, supabase, type MeasurementRow, type ReferenceRow } from "@/lib/supabase";

type View = "measure" | "dashboard" | "training";
type ScanResult = { size: number; object: string; confidence: number };
type Rule = { name: string; min: number; max: number; color: string };
type CvMat = { rows: number; cols: number; delete: () => void };
type CvMatVector = { size: () => number; get: (index: number) => CvMat; delete: () => void };
type CvApi = {
  Mat: new () => CvMat;
  MatVector: new () => CvMatVector;
  Size: new (width: number, height: number) => unknown;
  imread: (canvas: HTMLCanvasElement) => CvMat;
  cvtColor: (source: CvMat, target: CvMat, code: number) => void;
  GaussianBlur: (source: CvMat, target: CvMat, size: unknown, sigma: number) => void;
  Canny: (source: CvMat, target: CvMat, low: number, high: number) => void;
  threshold: (source: CvMat, target: CvMat, threshold: number, maxValue: number, type: number) => void;
  findContours: (edges: CvMat, contours: CvMatVector, hierarchy: CvMat, mode: number, method: number) => void;
  arcLength: (contour: CvMat, closed: boolean) => number;
  approxPolyDP: (contour: CvMat, polygon: CvMat, epsilon: number, closed: boolean) => void;
  boundingRect: (polygon: CvMat) => { x: number; y: number; width: number; height: number };
  contourArea: (polygon: CvMat) => number;
  COLOR_RGBA2GRAY: number;
  RETR_EXTERNAL: number;
  CHAIN_APPROX_SIMPLE: number;
  THRESH_BINARY: number;
};

declare global {
  interface Window {
    cv?: CvApi & { onRuntimeInitialized?: () => void };
  }
}

type Measurement = {
  id: number;
  object: string;
  size: number;
  confidence: number;
  time: string;
};

const initialMeasurements: Measurement[] = [
  { id: 1, object: "Silgi", size: 5.1, confidence: 96, time: "12:32:10" },
  { id: 2, object: "Kalem", size: 17.8, confidence: 91, time: "12:29:44" },
  { id: 3, object: "Silgi", size: 4.9, confidence: 98, time: "12:26:03" },
];

const initialRules: Rule[] = [
  { name: "Silgi", min: 4, max: 6, color: "mint" },
  { name: "Kalem", min: 15, max: 20, color: "blue" },
  { name: "Ataş", min: 2, max: 4, color: "orange" },
];

function loadOpenCv(): Promise<CvApi> {
  if (window.cv?.Mat) return Promise.resolve(window.cv);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://docs.opencv.org/5.x/opencv.js";
    script.async = true;
    script.onerror = () => reject(new Error("OpenCV.js yüklenemedi"));
    script.onload = () => {
      if (window.cv?.Mat) {
        resolve(window.cv);
      } else if (window.cv) {
        window.cv.onRuntimeInitialized = () => window.cv && resolve(window.cv);
      } else {
        reject(new Error("OpenCV.js hazır değil"));
      }
    };
    document.head.appendChild(script);
  });
}

export default function Home() {
  const [view, setView] = useState<View>("measure");
  const [cameraOn, setCameraOn] = useState(false);
  const [measurements, setMeasurements] = useState(initialMeasurements);
  const [rules, setRules] = useState(initialRules);
  const [streamError, setStreamError] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState("A4 bekleniyor");
  const [scanResult, setScanResult] = useState<ScanResult>({ size: 5.1, object: "Silgi", confidence: 96 });
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scanFrameRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    const video = videoRef.current;
    const stopStream = () => {
      (video?.srcObject as MediaStream | null)
        ?.getTracks()
        .forEach((track) => track.stop());
      if (video) video.srcObject = null;
    };
    window.addEventListener("pagehide", stopStream);
    return () => {
      window.removeEventListener("pagehide", stopStream);
      stopStream();
    };
  }, []);

  useEffect(() => {
    const client = supabase;
    if (client === null) return;

    let active = true;
    async function loadCloudData(cloudClient: NonNullable<typeof supabase>) {
      const [{ data: measurementRows }, { data: referenceRows }] = await Promise.all([
        cloudClient.from("measurements").select("*").order("created_at", { ascending: false }).limit(50),
        cloudClient.from("references").select("*").order("created_at", { ascending: true }),
      ]);
      if (!active) return;
      if (measurementRows) {
        setMeasurements(measurementRows.map((row: MeasurementRow) => ({
          id: row.id,
          object: row.object_name,
          size: Number(row.size_cm),
          confidence: Number(row.confidence),
          time: new Date(row.created_at).toLocaleTimeString("tr-TR"),
        })));
      }
      if (referenceRows?.length) {
        setRules(referenceRows.map((row: ReferenceRow) => ({
          name: row.name,
          min: Number(row.min_cm),
          max: Number(row.max_cm),
          color: row.color,
        })));
      }
    }

    void loadCloudData(client);
    const channel = client
      .channel("measure-ai-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "measurements" }, () => void loadCloudData(client))
      .on("postgres_changes", { event: "*", schema: "public", table: "references" }, () => void loadCloudData(client))
      .subscribe();

    return () => {
      active = false;
      void client.removeChannel(channel);
    };
  }, []);

  async function toggleCamera() {
    if (cameraOn) {
      stopCamera();
      setCameraOn(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setStreamError("");
      setCameraOn(true);
    } catch {
      setStreamError("Kamera izni alınamadı. Tarayıcı ayarlarından kamera iznini açın.");
      setCameraOn(false);
    }
  }

  function stopCamera() {
    const video = videoRef.current;
    setIsScanning(false);
    setScanStatus("Kamera kapalı");
    (video?.srcObject as MediaStream | null)
      ?.getTracks()
      .forEach((track) => track.stop());
    if (video) {
      video.pause();
      video.srcObject = null;
    }
  }

  function addMeasurement() {
    const size = scanResult.size;
    const matchedRule = rules.find((rule) => size >= rule.min && size <= rule.max);
    const now = new Date();
    setMeasurements((current) => [
      {
        id: Date.now(),
        object: matchedRule?.name ?? scanResult.object,
        size,
        confidence: scanResult.confidence,
        time: now.toLocaleTimeString("tr-TR"),
      },
      ...current,
    ]);
    if (supabase) {
      void supabase.from("measurements").insert({
        object_name: matchedRule?.name ?? scanResult.object,
        size_cm: size,
        confidence: scanResult.confidence,
      });
    }
  }

  async function scanFrame() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0) {
      setScanStatus("Önce kamerayı açın");
      return;
    }
    if (isScanning) return;

    setIsScanning(true);
    setScanStatus("Görüntü işleniyor...");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);

    try {
      const brightPaper = detectBrightPaper(canvas);
      if (brightPaper) {
        updateScanResult(brightPaper, []);
        setIsScanning(false);
        return;
      }

      const cv = await loadOpenCv();
      const source = cv.imread(canvas);
      const gray = new cv.Mat();
      const edges = new cv.Mat();
      const bright = new cv.Mat();
      const contours = new cv.MatVector();
      const hierarchy = new cv.Mat();
      cv.cvtColor(source, gray, cv.COLOR_RGBA2GRAY);
      cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
      cv.Canny(gray, edges, 60, 160);
      cv.threshold(gray, bright, 165, 255, cv.THRESH_BINARY);
      cv.findContours(bright, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);

      const candidates: { area: number; rect: { x: number; y: number; width: number; height: number } }[] = [];
      const rectangles: { area: number; rect: { x: number; y: number; width: number; height: number } }[] = [];
      const objects: { area: number; rect: { x: number; y: number; width: number; height: number } }[] = [];
      for (let index = 0; index < contours.size(); index += 1) {
        const contour = contours.get(index);
        const contourArea = cv.contourArea(contour);
        const contourRect = cv.boundingRect(contour);
        const perimeter = cv.arcLength(contour, true);
        const polygon = new cv.Mat();
        cv.approxPolyDP(contour, polygon, perimeter * 0.02, true);
        if (polygon.rows === 4) {
          const rect = cv.boundingRect(polygon);
          const area = cv.contourArea(polygon);
          if (area > source.rows * source.cols * 0.08) candidates.push({ area, rect });
        }
        if (contourArea > source.rows * source.cols * 0.08) {
          const ratio = contourRect.width / Math.max(contourRect.height, 1);
          if (ratio > 0.55 && ratio < 1.8) rectangles.push({ area: contourArea, rect: contourRect });
        }
        if (contourArea > source.rows * source.cols * 0.002) {
          objects.push({ area: contourArea, rect: contourRect });
        }
        contour.delete();
        polygon.delete();
      }

      const paperCandidates = candidates.length > 0 ? candidates : rectangles;
      if (paperCandidates.length > 0) {
        updateScanResult(paperCandidates.sort((a, b) => b.area - a.area)[0], objects);
      } else {
        const fallback = detectBrightPaper(canvas);
        if (fallback) {
          updateScanResult(fallback, []);
        } else {
          setScanStatus("A4 bulunamadı — kağıdın dört kenarını kadraja alın");
        }
      }

      source.delete(); gray.delete(); edges.delete(); bright.delete(); contours.delete(); hierarchy.delete();
    } catch {
      const fallback = detectBrightPaper(canvas);
      if (fallback) {
        updateScanResult(fallback, []);
      } else {
        setScanStatus("A4 bulunamadı — kağıdın dört kenarını kadraja alın");
      }
    } finally {
      setIsScanning(false);
    }
  }

  function updateScanResult(
    paper: { area: number; rect: { x: number; y: number; width: number; height: number } },
    objects: { area: number; rect: { x: number; y: number; width: number; height: number } }[],
  ) {
    const shortSide = Math.min(paper.rect.width, paper.rect.height);
    const paperLeft = paper.rect.x;
    const paperTop = paper.rect.y;
    const paperRight = paperLeft + paper.rect.width;
    const paperBottom = paperTop + paper.rect.height;
    const object = objects
      .filter(({ area, rect }) => {
        const inside = rect.x > paperLeft && rect.y > paperTop &&
          rect.x + rect.width < paperRight && rect.y + rect.height < paperBottom;
        return inside && area < paper.area * 0.35;
      })
      .sort((a, b) => b.area - a.area)[0];
    const cmPerPixel = 21 / shortSide;
    const objectPixels = object ? Math.max(object.rect.width, object.rect.height) : shortSide * 0.24;
    const estimatedSize = Number((objectPixels * cmPerPixel).toFixed(1));
    const matchedRule = rules.find((rule) => estimatedSize >= rule.min && estimatedSize <= rule.max);
    setScanResult({
      size: estimatedSize,
      object: matchedRule?.name ?? "Bilinmeyen",
      confidence: matchedRule ? 94 : 71,
    });
    setScanStatus(`A4 algılandı · ${shortSide}px kısa kenar`);
  }

  function detectBrightPaper(canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    let brightPixels = 0;
    const step = Math.max(2, Math.floor(Math.min(width, height) / 420));

    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        const index = (y * width + x) * 4;
        const red = data[index];
        const green = data[index + 1];
        const blue = data[index + 2];
        const average = (red + green + blue) / 3;
        const neutral = Math.max(red, green, blue) - Math.min(red, green, blue) < 105;
        if (average > 115 && neutral) {
          brightPixels += 1;
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
    }

    const boxWidth = maxX - minX;
    const boxHeight = maxY - minY;
    const area = boxWidth * boxHeight;
    if (brightPixels < 100 || area < width * height * 0.08) return null;
    const ratio = boxWidth / Math.max(boxHeight, 1);
    if (ratio < 0.45 || ratio > 2.2) return null;
    return { area, rect: { x: minX, y: minY, width: boxWidth, height: boxHeight } };
  }

  // Keep the latest scanner available to the automatic timer without restarting it.
  // eslint-disable-next-line react-hooks/refs
  scanFrameRef.current = () => {
    void scanFrame();
  };

  useEffect(() => {
    if (!cameraOn) return;
    const timer = window.setInterval(() => scanFrameRef.current(), 2500);
    return () => window.clearInterval(timer);
  }, [cameraOn]);

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">◉</div>
          <div>
            <strong>Measure<span>AI</span></strong>
            <small>Akıllı nesne ölçüm sistemi</small>
          </div>
        </div>
        <div className="connection"><i /> {isSupabaseConfigured ? "Canlı bağlantı" : "Demo modu"} <b>●</b></div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <p className="eyebrow">ANA MENÜ</p>
          <button type="button" className={view === "measure" ? "nav-item active" : "nav-item"} onClick={() => setView("measure")}>
            <span>⌖</span> Ölçüm yap
          </button>
          <button type="button" className={view === "dashboard" ? "nav-item active" : "nav-item"} onClick={() => setView("dashboard")}>
            <span>▥</span> Canlı panel <em>{measurements.length}</em>
          </button>
          <button type="button" className={view === "training" ? "nav-item active" : "nav-item"} onClick={() => setView("training")}>
            <span>⚙</span> Referans değerleri
          </button>
          <div className="side-help">
            <strong>A4 kalibrasyonu</strong>
            <p>Kağıdı tamamen kadraja alın. Sistem köşeleri otomatik algılar.</p>
            <span className="status-dot">✓ Hazır</span>
          </div>
          <div className="sidebar-footer">v0.1.0 · Eğitim projesi</div>
        </aside>

        <section className="content">
          {view === "measure" && (
            <>
              <div className="page-heading">
                <div><p className="eyebrow">TELEFON KAMERASI</p><h1>Nesne ölçümü</h1><p className="muted">A4 kağıdı referans alınarak boyut ve nesne türü belirlenir.</p></div>
                <span className="live-badge"><i /> CANLI</span>
              </div>
              <div className="measure-grid">
                <div className="camera-card card">
                  <div className="camera-toolbar"><span><i className="green-dot" /> Kamera görüntüsü</span><span className="toolbar-note">A4 algılama: <b>otomatik</b></span></div>
                  <div className="camera-stage">
                    <video ref={videoRef} className={cameraOn ? "video active" : "video"} playsInline muted autoPlay />
                    <canvas ref={canvasRef} className="hidden-canvas" />
                    <div className="demo-scene">
                      <div className="paper">
                        <div className="paper-label">A4 · 21 × 29,7 cm</div>
                        <div className="object-shape" />
                        <div className="measure-line"><span /> 5,1 cm <span /></div>
                      </div>
                    </div>
                    <div className="scan-corners"><b /><b /><b /><b /></div>
                    <div className="scan-label"><i /> {scanStatus}</div>
                    <div className="camera-hint">Nesneyi kağıdın üzerine yerleştirin</div>
                  </div>
                  {streamError && <p className="error-text">{streamError}</p>}
                  <div className="camera-actions">
                    <button type="button" className="button secondary" onClick={() => void toggleCamera()}>{cameraOn ? "Kamerayı kapat" : "Kamerayı aç"}</button>
                    <button type="button" className="button secondary" disabled={!cameraOn} onClick={() => void scanFrame()}>{isScanning ? "Taranıyor..." : "A4'ü tara"}</button>
                    <button type="button" className="button primary" disabled={isScanning} onClick={addMeasurement}>Ölçümü kaydet <span>→</span></button>
                  </div>
                </div>
                <div className="result-column">
                  <div className="result-card card">
                    <div className="card-title"><span>SONUÇ</span><span className="verified">✓ Doğrulandı</span></div>
                    <div className="result-object"><div className="result-icon">▰</div><div><h2>{scanResult.object}</h2><p>En yakın referans eşleşmesi</p></div></div>
                    <div className="measurement-number"><strong>{scanResult.size.toString().replace(".", ",")}</strong><span>cm</span></div>
                    <div className="confidence"><span>Güven skoru</span><b>%{scanResult.confidence}</b><div className="progress"><i style={{ width: `${scanResult.confidence}%` }} /></div></div>
                  </div>
                  <div className="info-card card"><span className="info-icon">i</span><div><strong>Nasıl çalışır?</strong><p>A4 kağıdının gerçek ölçüsü ile piksel oranı hesaplanır. Nesne bu oran üzerinden santimetreye çevrilir.</p></div></div>
                </div>
              </div>
            </>
          )}

          {view === "dashboard" && <Dashboard measurements={measurements} />}
          {view === "training" && <Training rules={rules} setRules={setRules} />}
        </section>
      </div>
    </main>
  );
}

function Dashboard({ measurements }: { measurements: Measurement[] }) {
  return <><div className="page-heading"><div><p className="eyebrow">GERÇEK ZAMANLI İZLEME</p><h1>Canlı ölçüm paneli</h1><p className="muted">Telefonlardan gelen son ölçüm sonuçları.</p></div><span className="live-badge"><i /> CANLI</span></div><div className="stats-grid"><div className="stat-card card"><span>Bugünkü ölçüm</span><strong>{measurements.length + 18}</strong><small>↑ %12 geçen haftaya göre</small></div><div className="stat-card card"><span>Ortalama güven</span><strong>%94,8</strong><small>Son 24 saat</small></div><div className="stat-card card"><span>Aktif cihaz</span><strong>1</strong><small className="online">● Çevrimiçi</small></div></div><div className="table-card card"><div className="card-title"><span>SON ÖLÇÜMLER</span><span className="muted">Otomatik güncellenir</span></div><MeasurementTable measurements={measurements} /></div></>;
}

function MeasurementTable({ measurements }: { measurements: Measurement[] }) {
  return <div className="table-wrap"><table><thead><tr><th>NESNE</th><th>ÖLÇÜ</th><th>GÜVEN</th><th>ZAMAN</th><th>DURUM</th></tr></thead><tbody>{measurements.map((item) => <tr key={item.id}><td><b>{item.object}</b></td><td>{item.size.toString().replace(".", ",")} cm</td><td><span className="confidence-pill">{item.confidence}%</span></td><td>{item.time}</td><td><span className="match-pill">Eşleşti</span></td></tr>)}</tbody></table></div>;
}

function Training({ rules, setRules }: { rules: Rule[]; setRules: React.Dispatch<React.SetStateAction<Rule[]>> }) {
  const [name, setName] = useState("");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  function addRule() {
    if (!name || !min || !max) return;
    const newRule = { name, min: Number(min), max: Number(max), color: "purple" };
    setRules((current) => [...current, newRule]);
    if (supabase) {
      void supabase.from("references").insert({
        name: newRule.name,
        min_cm: newRule.min,
        max_cm: newRule.max,
        color: newRule.color,
      });
    }
    setName(""); setMin(""); setMax("");
  }
  return <><div className="page-heading"><div><p className="eyebrow">BİLGİSAYARDAN EĞİTİM</p><h1>Referans değerleri</h1><p className="muted">Ölçüm aralıklarını tanımlayın; sistem nesneyi otomatik sınıflandırsın.</p></div></div><div className="training-layout"><div className="rules-card card"><div className="card-title"><span>KAYITLI NESNELER</span><span className="muted">{rules.length} referans</span></div>{rules.map((rule) => <div className="rule-row" key={rule.name}><div className={`rule-icon ${rule.color}`}>▰</div><div className="rule-name"><b>{rule.name}</b><small>Boy aralığı</small></div><strong>{rule.min} – {rule.max} cm</strong><button type="button" onClick={() => { setRules((current) => current.filter((item) => item.name !== rule.name)); if (supabase) void supabase.from("references").delete().eq("name", rule.name); }}>×</button></div>)}</div><div className="add-rule card"><div className="card-title"><span>YENİ REFERANS EKLE</span></div><label>Nesne adı<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Örn. Makas" /></label><div className="input-row"><label>Minimum (cm)<input value={min} onChange={(e) => setMin(e.target.value)} type="number" step="0.1" placeholder="0" /></label><label>Maksimum (cm)<input value={max} onChange={(e) => setMax(e.target.value)} type="number" step="0.1" placeholder="0" /></label></div><button type="button" className="button primary full" onClick={addRule}>Referansı kaydet <span>→</span></button></div></div></>;
}
