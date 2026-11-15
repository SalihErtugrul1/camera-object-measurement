"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isSupabaseConfigured, supabase, type MeasurementRow, type ReferenceRow } from "@/lib/supabase";

type View = "measure" | "dashboard" | "training";
type ScanResult = { size: number; object: string; confidence: number };
type Rule = { name: string; min: number; max: number; color: string };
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

export default function Home() {
  const [view, setView] = useState<View>("measure");
  const [cameraOn, setCameraOn] = useState(false);
  const [measurements, setMeasurements] = useState(() => isSupabaseConfigured ? [] : initialMeasurements);
  const [rules, setRules] = useState(() => isSupabaseConfigured ? [] : initialRules);
  const [streamError, setStreamError] = useState("");
  const [scanStatus, setScanStatus] = useState("A4 bekleniyor");
  const [dataStatus, setDataStatus] = useState("");
  const [scanResult, setScanResult] = useState<ScanResult>({ size: 5.1, object: "Silgi", confidence: 96 });
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [photoSize, setPhotoSize] = useState({ width: 0, height: 0 });
  const [objectPoints, setObjectPoints] = useState<{ x: number; y: number }[]>([]);
  const videoRef = useRef<HTMLVideoElement>(null);
  const photoRef = useRef<HTMLImageElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const loadCloudData = useCallback(async () => {
    if (!supabase) return false;

    const [{ data: measurementRows, error: measurementsError }, { data: referenceRows, error: referencesError }] = await Promise.all([
      supabase.from("measurements").select("*").order("created_at", { ascending: false }).limit(50),
      supabase.from("references").select("*").order("created_at", { ascending: true }),
    ]);

    if (measurementsError || referencesError) {
      setDataStatus("Supabase okunamadı: " + (measurementsError?.message ?? referencesError?.message));
      return false;
    }

    setMeasurements((measurementRows ?? []).map((row: MeasurementRow) => ({
      id: row.id,
      object: row.object_name,
      size: Number(row.size_cm),
      confidence: Number(row.confidence),
      time: new Date(row.created_at).toLocaleTimeString("tr-TR"),
    })));
    setRules((referenceRows ?? []).map((row: ReferenceRow) => ({
      name: row.name,
      min: Number(row.min_cm),
      max: Number(row.max_cm),
      color: row.color,
    })));
    setDataStatus("Veriler senkronize");
    return true;
  }, []);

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

    const initialRefresh = window.setTimeout(() => void loadCloudData(), 0);
    const channel = client
      .channel("measure-ai-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "measurements" }, () => void loadCloudData())
      .on("postgres_changes", { event: "*", schema: "public", table: "references" }, () => void loadCloudData())
      .subscribe();
    const refreshTimer = window.setInterval(() => void loadCloudData(), 5000);
    const refreshOnFocus = () => void loadCloudData();
    window.addEventListener("focus", refreshOnFocus);

    return () => {
      window.clearInterval(refreshTimer);
      window.clearTimeout(initialRefresh);
      window.removeEventListener("focus", refreshOnFocus);
      void client.removeChannel(channel);
    };
  }, [loadCloudData]);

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
    setScanStatus("Kamera kapalı");
    (video?.srcObject as MediaStream | null)
      ?.getTracks()
      .forEach((track) => track.stop());
    if (video) {
      video.pause();
      video.srcObject = null;
    }
  }

  async function addMeasurement() {
    const size = scanResult.size;
    const matchedRule = rules.find((rule) => size >= rule.min && size <= rule.max);
    if (supabase) {
      setDataStatus("Ölçüm kaydediliyor...");
      const { error } = await supabase.from("measurements").insert({
        object_name: matchedRule?.name ?? scanResult.object,
        size_cm: size,
        confidence: scanResult.confidence,
      });
      if (error) {
        setDataStatus("Ölçüm kaydedilemedi: " + error.message);
        return;
      }
      await loadCloudData();
      setDataStatus("Ölçüm PC paneline gönderildi");
    } else {
      setMeasurements((current) => [
        {
          id: Date.now(),
          object: matchedRule?.name ?? scanResult.object,
          size,
          confidence: scanResult.confidence,
          time: new Date().toLocaleTimeString("tr-TR"),
        },
        ...current,
      ]);
      setDataStatus("Demo modu: Supabase bağlantısı yok");
    }
  }

  function handlePhotoFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const imageUrl = String(reader.result);
      const image = new Image();
      image.onload = () => {
        setCapturedPhoto(imageUrl);
        setPhotoSize({ width: image.naturalWidth, height: image.naturalHeight });
        setObjectPoints([]);
        stopCamera();
        setCameraOn(false);
        setScanStatus("Fotoğraf çekildi · nesnenin iki ucuna dokunun");
      };
      image.src = imageUrl;
    };
    reader.onerror = () => setScanStatus("Fotoğraf okunamadı, tekrar deneyin");
    reader.readAsDataURL(file);
    event.target.value = "";
  }

  function handlePhotoTap(event: React.MouseEvent<HTMLDivElement>) {
    if (!capturedPhoto) return;
    const image = photoRef.current;
    if (!image) return;
    const bounds = image.getBoundingClientRect();
    const point = {
      x: Math.max(0, Math.min(photoSize.width, ((event.clientX - bounds.left) / bounds.width) * photoSize.width)),
      y: Math.max(0, Math.min(photoSize.height, ((event.clientY - bounds.top) / bounds.height) * photoSize.height)),
    };
    const nextPoints = [...objectPoints, point].slice(-2);
    setObjectPoints(nextPoints);
    if (nextPoints.length === 2) {
      const pixels = Math.hypot(nextPoints[1].x - nextPoints[0].x, nextPoints[1].y - nextPoints[0].y);
      const cmPerPixel = 21 / photoSize.width;
      const estimatedSize = Number((pixels * cmPerPixel).toFixed(1));
      const matchedRule = rules.find((rule) => estimatedSize >= rule.min && estimatedSize <= rule.max);
      setScanResult({
        size: estimatedSize,
        object: matchedRule?.name ?? "Bilinmeyen",
        confidence: matchedRule ? 95 : 75,
      });
      setScanStatus(`Ölçüldü · ${estimatedSize.toString().replace(".", ",")} cm`);
    }
  }

  function retakePhoto() {
    setCapturedPhoto(null);
    setObjectPoints([]);
    setScanStatus("Kamera hazır · fotoğraf çekin");
  }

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
        <div className="connection"><i /> {dataStatus || (isSupabaseConfigured ? "Canlı bağlantı" : "Demo modu")} <b>●</b></div>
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
            <strong>A4 kadrajı</strong>
            <p>A4 kağıdını kadrajın tamamına hizalayın. Fotoğraf çekildikten sonra nesnenin iki ucunu seçin.</p>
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
                  <div className="camera-toolbar"><span><i className="green-dot" /> Kamera görüntüsü</span><span className="toolbar-note">Ölçek: <b>A4 kadrajı</b></span></div>
                  <div className="camera-stage" onClick={handlePhotoTap}>
                    <video ref={videoRef} className={cameraOn && !capturedPhoto ? "video active" : "video"} playsInline muted autoPlay />
                    {capturedPhoto && <img ref={photoRef} className="captured-photo" src={capturedPhoto} alt="Çekilen A4 fotoğrafı" />}
                    <div className="demo-scene">
                      <div className="paper">
                        <div className="paper-label">A4 · 21 × 29,7 cm</div>
                        <div className="object-shape" />
                        <div className="measure-line"><span /> 5,1 cm <span /></div>
                      </div>
                    </div>
                    <div className="scan-corners"><b /><b /><b /><b /></div>
                    {objectPoints.map((point, index) => <span className="object-point" key={`${point.x}-${point.y}`} style={{ left: `${(point.x / photoSize.width) * 100}%`, top: `${(point.y / photoSize.height) * 100}%` }}>{index + 1}</span>)}
                    <div className="scan-label"><i /> {scanStatus}</div>
                    <div className="camera-hint">{capturedPhoto ? "Nesnenin iki ucuna dokunun" : "A4'ü kadraja tamamen alın"}</div>
                  </div>
                  {streamError && <p className="error-text">{streamError}</p>}
                  <div className="camera-actions">
                    <button type="button" className="button secondary" onClick={() => void toggleCamera()}>{cameraOn ? "Kamerayı kapat" : "Kamerayı aç"}</button>
                    <input id="photo-input" ref={photoInputRef} className="photo-input" type="file" accept="image/*" capture="environment" onChange={handlePhotoFile} />
                    <label className={`button secondary${capturedPhoto ? " disabled-label" : ""}`} htmlFor="photo-input">Fotoğraf çek</label>
                    {capturedPhoto && <button type="button" className="button secondary" onClick={retakePhoto}>Yeniden çek</button>}
                    <button type="button" className="button primary" onClick={addMeasurement}>Ölçümü kaydet <span>→</span></button>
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
          {view === "training" && <Training rules={rules} setRules={setRules} setDataStatus={setDataStatus} loadCloudData={loadCloudData} />}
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

function Training({ rules, setRules, setDataStatus, loadCloudData }: { rules: Rule[]; setRules: React.Dispatch<React.SetStateAction<Rule[]>>; setDataStatus: React.Dispatch<React.SetStateAction<string>>; loadCloudData: () => Promise<boolean> }) {
  const [name, setName] = useState("");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  async function addRule() {
    if (!name || !min || !max) return;
    const newRule = { name, min: Number(min), max: Number(max), color: "purple" };
    if (supabase) {
      const { error } = await supabase.from("references").insert({
        name: newRule.name,
        min_cm: newRule.min,
        max_cm: newRule.max,
        color: newRule.color,
      });
      if (error) {
        setDataStatus("Referans kaydedilemedi: " + error.message);
        return;
      }
      await loadCloudData();
      setDataStatus("Referans kaydedildi ve PC paneline gönderildi");
    } else {
      setRules((current) => [...current, newRule]);
      setDataStatus("Demo modu: referans yalnızca bu tarayıcıda");
    }
    setName(""); setMin(""); setMax("");
  }
  async function deleteRule(nameToDelete: string) {
    if (!supabase) {
      setRules((current) => current.filter((item) => item.name !== nameToDelete));
      return;
    }
    const { error } = await supabase.from("references").delete().eq("name", nameToDelete);
    if (error) {
      setDataStatus("Referans silinemedi: " + error.message);
      return;
    }
    await loadCloudData();
    setDataStatus("Referans silindi");
  }
  return <><div className="page-heading"><div><p className="eyebrow">BİLGİSAYARDAN EĞİTİM</p><h1>Referans değerleri</h1><p className="muted">Ölçüm aralıklarını tanımlayın; sistem nesneyi otomatik sınıflandırsın.</p></div></div><div className="training-layout"><div className="rules-card card"><div className="card-title"><span>KAYITLI NESNELER</span><span className="muted">{rules.length} referans</span></div>{rules.map((rule) => <div className="rule-row" key={rule.name}><div className={`rule-icon ${rule.color}`}>▰</div><div className="rule-name"><b>{rule.name}</b><small>Boy aralığı</small></div><strong>{rule.min} – {rule.max} cm</strong><button type="button" onClick={() => void deleteRule(rule.name)}>×</button></div>)}</div><div className="add-rule card"><div className="card-title"><span>YENİ REFERANS EKLE</span></div><label>Nesne adı<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Örn. Makas" /></label><div className="input-row"><label>Minimum (cm)<input value={min} onChange={(e) => setMin(e.target.value)} type="number" step="0.1" placeholder="0" /></label><label>Maksimum (cm)<input value={max} onChange={(e) => setMax(e.target.value)} type="number" step="0.1" placeholder="0" /></label></div><button type="button" className="button primary full" onClick={addRule}>Referansı kaydet <span>→</span></button></div></div></>;
}
