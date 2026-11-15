"use client";

import { useEffect, useRef, useState } from "react";

type View = "measure" | "dashboard" | "training";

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

const initialRules = [
  { name: "Silgi", min: 4, max: 6, color: "mint" },
  { name: "Kalem", min: 15, max: 20, color: "blue" },
  { name: "Ataş", min: 2, max: 4, color: "orange" },
];

export default function Home() {
  const [view, setView] = useState<View>("measure");
  const [cameraOn, setCameraOn] = useState(false);
  const [measurements, setMeasurements] = useState(initialMeasurements);
  const [rules, setRules] = useState(initialRules);
  const [streamError, setStreamError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    return () => {
      (video?.srcObject as MediaStream | null)
        ?.getTracks()
        .forEach((track) => track.stop());
    };
  }, []);

  async function toggleCamera() {
    if (cameraOn) {
      (videoRef.current?.srcObject as MediaStream | null)
        ?.getTracks()
        .forEach((track) => track.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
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
      setStreamError("Kamera izni alınamadı. Demo görüntüsüyle devam edebilirsiniz.");
      setCameraOn(false);
    }
  }

  function addMeasurement() {
    const size = Number((4.6 + Math.random() * 1.1).toFixed(1));
    const matchedRule = rules.find((rule) => size >= rule.min && size <= rule.max);
    const now = new Date();
    setMeasurements((current) => [
      {
        id: Date.now(),
        object: matchedRule?.name ?? "Bilinmeyen",
        size,
        confidence: Math.round(92 + Math.random() * 7),
        time: now.toLocaleTimeString("tr-TR"),
      },
      ...current,
    ]);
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
        <div className="connection"><i /> Sistem aktif <b>●</b></div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <p className="eyebrow">ANA MENÜ</p>
          <button className={view === "measure" ? "nav-item active" : "nav-item"} onClick={() => setView("measure")}>
            <span>⌖</span> Ölçüm yap
          </button>
          <button className={view === "dashboard" ? "nav-item active" : "nav-item"} onClick={() => setView("dashboard")}>
            <span>▥</span> Canlı panel <em>{measurements.length}</em>
          </button>
          <button className={view === "training" ? "nav-item active" : "nav-item"} onClick={() => setView("training")}>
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
                    <video ref={videoRef} className={cameraOn ? "video active" : "video"} playsInline muted />
                    <div className="demo-scene">
                      <div className="paper">
                        <div className="paper-label">A4 · 21 × 29,7 cm</div>
                        <div className="object-shape" />
                        <div className="measure-line"><span /> 5,1 cm <span /></div>
                      </div>
                    </div>
                    <div className="scan-corners"><b /><b /><b /><b /></div>
                    <div className="scan-label"><i /> A4 kağıdı algılandı</div>
                    <div className="camera-hint">Nesneyi kağıdın üzerine yerleştirin</div>
                  </div>
                  {streamError && <p className="error-text">{streamError}</p>}
                  <div className="camera-actions">
                    <button className="button secondary" onClick={toggleCamera}>{cameraOn ? "Kamerayı kapat" : "Kamerayı aç"}</button>
                    <button className="button primary" onClick={addMeasurement}>Ölçümü kaydet <span>→</span></button>
                  </div>
                </div>
                <div className="result-column">
                  <div className="result-card card">
                    <div className="card-title"><span>SONUÇ</span><span className="verified">✓ Doğrulandı</span></div>
                    <div className="result-object"><div className="result-icon">▰</div><div><h2>Silgi</h2><p>En yakın referans eşleşmesi</p></div></div>
                    <div className="measurement-number"><strong>5,1</strong><span>cm</span></div>
                    <div className="confidence"><span>Güven skoru</span><b>%96</b><div className="progress"><i style={{ width: "96%" }} /></div></div>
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

function Training({ rules, setRules }: { rules: typeof initialRules; setRules: React.Dispatch<React.SetStateAction<typeof initialRules>> }) {
  const [name, setName] = useState("");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  function addRule() {
    if (!name || !min || !max) return;
    setRules((current) => [...current, { name, min: Number(min), max: Number(max), color: "purple" }]);
    setName(""); setMin(""); setMax("");
  }
  return <><div className="page-heading"><div><p className="eyebrow">BİLGİSAYARDAN EĞİTİM</p><h1>Referans değerleri</h1><p className="muted">Ölçüm aralıklarını tanımlayın; sistem nesneyi otomatik sınıflandırsın.</p></div></div><div className="training-layout"><div className="rules-card card"><div className="card-title"><span>KAYITLI NESNELER</span><span className="muted">{rules.length} referans</span></div>{rules.map((rule) => <div className="rule-row" key={rule.name}><div className={`rule-icon ${rule.color}`}>▰</div><div className="rule-name"><b>{rule.name}</b><small>Boy aralığı</small></div><strong>{rule.min} – {rule.max} cm</strong><button onClick={() => setRules((current) => current.filter((item) => item.name !== rule.name))}>×</button></div>)}</div><div className="add-rule card"><div className="card-title"><span>YENİ REFERANS EKLE</span></div><label>Nesne adı<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Örn. Makas" /></label><div className="input-row"><label>Minimum (cm)<input value={min} onChange={(e) => setMin(e.target.value)} type="number" step="0.1" placeholder="0" /></label><label>Maksimum (cm)<input value={max} onChange={(e) => setMax(e.target.value)} type="number" step="0.1" placeholder="0" /></label></div><button className="button primary full" onClick={addRule}>Referansı kaydet <span>→</span></button></div></div></>;
}
