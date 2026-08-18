import React, { useState, useMemo, useCallback } from "react";
import Papa from "papaparse";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";

// ---------- helpers ----------

function isNumericValue(v) {
  if (v === null || v === undefined || v === "") return false;
  return typeof v === "number" && !Number.isNaN(v);
}

function summarize(values) {
  const nums = values.filter((v) => typeof v === "number" && !Number.isNaN(v));
  const n = nums.length;
  if (n === 0) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const sum = nums.reduce((a, b) => a + b, 0);
  const mean = sum / n;
  const mid = Math.floor(n / 2);
  const median = n % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const variance = nums.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  const std = Math.sqrt(variance);
  return {
    n,
    min: sorted[0],
    max: sorted[n - 1],
    mean,
    median,
    std,
  };
}

function histogram(values, bins = 8) {
  const nums = values.filter((v) => typeof v === "number" && !Number.isNaN(v));
  if (nums.length === 0) return [];
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  if (min === max) {
    return [{ label: fmt(min), count: nums.length }];
  }
  const width = (max - min) / bins;
  const buckets = Array.from({ length: bins }, () => 0);
  nums.forEach((v) => {
    let idx = Math.floor((v - min) / width);
    if (idx >= bins) idx = bins - 1;
    if (idx < 0) idx = 0;
    buckets[idx] += 1;
  });
  return buckets.map((count, i) => {
    const lo = min + i * width;
    const hi = min + (i + 1) * width;
    return { label: `${fmt(lo)}–${fmt(hi)}`, count };
  });
}

function topCategories(values, limit = 8) {
  const counts = new Map();
  values.forEach((v) => {
    const key = v === null || v === undefined || v === "" ? "(空)" : String(v);
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, count]) => ({ label, count }));
}

function pearson(xs, ys) {
  const pairs = [];
  for (let i = 0; i < xs.length; i++) {
    if (isNumericValue(xs[i]) && isNumericValue(ys[i])) pairs.push([xs[i], ys[i]]);
  }
  const n = pairs.length;
  if (n < 2) return null;
  const mx = pairs.reduce((a, p) => a + p[0], 0) / n;
  const my = pairs.reduce((a, p) => a + p[1], 0) / n;
  let num = 0,
    dx = 0,
    dy = 0;
  pairs.forEach(([x, y]) => {
    num += (x - mx) * (y - my);
    dx += (x - mx) ** 2;
    dy += (y - my) ** 2;
  });
  const denom = Math.sqrt(dx * dy);
  if (denom === 0) return null;
  return num / denom;
}

function fmt(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  if (Math.abs(n) >= 1000) return n.toLocaleString("zh-CN", { maximumFractionDigits: 0 });
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(2);
}

function corrColor(r) {
  if (r === null) return "#EDEBE4";
  const abs = Math.min(Math.abs(r), 1);
  if (r >= 0) {
    // teal scale
    const l = 92 - abs * 55;
    return `hsl(178, 40%, ${l}%)`;
  }
  const l = 92 - abs * 55;
  return `hsl(28, 65%, ${l}%)`;
}

// ---------- sample dataset ----------

function buildSample() {
  const stores = ["朝阳门店", "望京门店", "国贸门店", "望北门店"];
  const cats = ["饮品", "轻食", "甜点", "咖啡豆"];
  const rows = [];
  let seed = 42;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  for (let i = 0; i < 60; i++) {
    const store = stores[Math.floor(rand() * stores.length)];
    const cat = cats[Math.floor(rand() * cats.length)];
    const base = cat === "咖啡豆" ? 80 : cat === "甜点" ? 28 : 22;
    const amount = Math.round((base + rand() * base * 1.5) * 10) / 10;
    const rating = Math.round((3.4 + rand() * 1.6) * 10) / 10;
    const day = 1 + Math.floor(rand() * 28);
    rows.push({
      日期: `2026-07-${String(day).padStart(2, "0")}`,
      门店: store,
      品类: cat,
      销售额: amount,
      评分: rating,
    });
  }
  return rows;
}

// ---------- main component ----------

export default function DataCheckupTool() {
  const [rows, setRows] = useState(null);
  const [fields, setFields] = useState([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const loadRows = useCallback((newRows, name) => {
    setScanning(true);
    setError("");
    setTimeout(() => {
      if (!newRows || newRows.length === 0) {
        setError("没有解析到有效数据，请检查文件内容。");
        setScanning(false);
        return;
      }
      const fs = Object.keys(newRows[0]);
      setFields(fs);
      setRows(newRows);
      setFileName(name);
      setScanning(false);
    }, 420);
  }, []);

  const handleFile = useCallback(
    (file) => {
      if (!file) return;
      Papa.parse(file, {
        header: true,
        dynamicTyping: true,
        skipEmptyLines: true,
        complete: (res) => loadRows(res.data, file.name),
        error: () => setError("文件解析失败，请确认是标准 CSV 格式。"),
      });
    },
    [loadRows]
  );

  const handleSample = useCallback(() => {
    const data = buildSample();
    loadRows(data, "示例数据.csv");
  }, [loadRows]);

  const analysis = useMemo(() => {
    if (!rows || rows.length === 0) return null;

    const colInfo = fields.map((f) => {
      const values = rows.map((r) => r[f]);
      const nonEmpty = values.filter((v) => v !== null && v !== undefined && v !== "");
      const numericCount = values.filter(isNumericValue).length;
      const isNumeric = nonEmpty.length > 0 && numericCount / nonEmpty.length > 0.8;
      const missing = values.length - nonEmpty.length;
      return { field: f, values, isNumeric, missing };
    });

    const numericCols = colInfo.filter((c) => c.isNumeric).slice(0, 4);
    const categoricalCols = colInfo.filter((c) => !c.isNumeric).slice(0, 2);
    const corrCols = colInfo.filter((c) => c.isNumeric).slice(0, 5);

    const totalMissing = colInfo.reduce((a, c) => a + c.missing, 0);
    const totalCells = rows.length * fields.length;

    const matrix = corrCols.map((a) =>
      corrCols.map((b) => (a.field === b.field ? 1 : pearson(a.values, b.values)))
    );

    return {
      rowCount: rows.length,
      colCount: fields.length,
      missingPct: totalCells ? (totalMissing / totalCells) * 100 : 0,
      numericCols,
      categoricalCols,
      corrCols,
      matrix,
    };
  }, [rows, fields]);

  const now = new Date();
  const timestamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(
    now.getMinutes()
  ).padStart(2, "0")}`;

  return (
    <div className="dct-root">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap');

        .dct-root {
          --paper: #F7F5EF;
          --ink: #1C2530;
          --teal: #2B7A78;
          --teal-deep: #1F5957;
          --amber: #C8791F;
          --line: #D9D5C9;
          --muted: #74787F;
          font-family: 'Inter', sans-serif;
          background: var(--paper);
          color: var(--ink);
          min-height: 100%;
          padding: 40px 24px 64px;
          box-sizing: border-box;
        }
        .dct-root * { box-sizing: border-box; }
        .dct-shell { max-width: 880px; margin: 0 auto; }

        .dct-masthead {
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          border-bottom: 2px solid var(--ink);
          padding-bottom: 18px;
          margin-bottom: 28px;
          gap: 20px;
          flex-wrap: wrap;
        }
        .dct-eyebrow {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 11px;
          letter-spacing: 0.14em;
          text-transform: uppercase;
          color: var(--teal-deep);
          margin: 0 0 6px;
        }
        .dct-title {
          font-family: 'Fraunces', serif;
          font-weight: 600;
          font-size: 34px;
          margin: 0;
          line-height: 1.15;
        }
        .dct-sub {
          font-size: 14px;
          color: var(--muted);
          margin: 8px 0 0;
          max-width: 46ch;
        }
        .dct-stamp {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 11px;
          color: var(--teal-deep);
          border: 1px solid var(--teal);
          border-radius: 3px;
          padding: 6px 10px;
          white-space: nowrap;
          transform: rotate(-1.5deg);
        }

        .dct-upload {
          border: 1.5px dashed var(--line);
          border-radius: 10px;
          padding: 36px 24px;
          text-align: center;
          background: #FCFBF8;
          transition: border-color 0.15s ease, background 0.15s ease;
          margin-bottom: 8px;
        }
        .dct-upload.drag {
          border-color: var(--teal);
          background: #F0F6F5;
        }
        .dct-upload p {
          margin: 0 0 14px;
          color: var(--muted);
          font-size: 14px;
        }
        .dct-btn-row {
          display: flex;
          gap: 10px;
          justify-content: center;
          flex-wrap: wrap;
        }
        .dct-btn {
          font-family: 'Inter', sans-serif;
          font-size: 14px;
          font-weight: 500;
          padding: 10px 18px;
          border-radius: 6px;
          border: 1px solid var(--ink);
          background: var(--ink);
          color: var(--paper);
          cursor: pointer;
          transition: opacity 0.15s ease;
        }
        .dct-btn:hover { opacity: 0.85; }
        .dct-btn.ghost {
          background: transparent;
          color: var(--ink);
          border: 1px solid var(--line);
        }
        .dct-file-input { display: none; }

        .dct-error {
          margin-top: 12px;
          font-size: 13px;
          color: #A13D2E;
          font-family: 'IBM Plex Mono', monospace;
        }

        .dct-scan {
          margin-top: 24px;
          font-family: 'IBM Plex Mono', monospace;
          font-size: 13px;
          color: var(--teal-deep);
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .dct-scan-bar {
          flex: 1;
          height: 2px;
          background: var(--line);
          position: relative;
          overflow: hidden;
        }
        .dct-scan-bar::after {
          content: '';
          position: absolute;
          top: 0; bottom: 0; left: -30%;
          width: 30%;
          background: var(--teal);
          animation: dct-sweep 0.9s ease-in-out infinite;
        }
        @keyframes dct-sweep {
          0% { left: -30%; }
          100% { left: 100%; }
        }

        .dct-report { margin-top: 36px; }

        .dct-section {
          padding: 26px 0;
          border-top: 1px solid var(--line);
        }
        .dct-section:first-child { border-top: none; padding-top: 4px; }

        .dct-section-head {
          display: flex;
          align-items: baseline;
          gap: 10px;
          margin-bottom: 16px;
        }
        .dct-num {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 12px;
          color: var(--teal-deep);
          border: 1px solid var(--teal);
          border-radius: 999px;
          width: 22px; height: 22px;
          display: flex; align-items: center; justify-content: center;
          flex-shrink: 0;
        }
        .dct-section-title {
          font-family: 'Fraunces', serif;
          font-weight: 600;
          font-size: 19px;
          margin: 0;
        }

        .dct-cards {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
          gap: 12px;
        }
        .dct-card {
          background: #FCFBF8;
          border: 1px solid var(--line);
          border-radius: 8px;
          padding: 14px 16px;
        }
        .dct-card-label {
          font-size: 12px;
          color: var(--muted);
          margin: 0 0 6px;
        }
        .dct-card-value {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 22px;
          color: var(--ink);
          margin: 0;
        }

        .dct-col-block { margin-bottom: 22px; }
        .dct-col-block:last-child { margin-bottom: 0; }
        .dct-col-name {
          font-size: 14px;
          font-weight: 600;
          margin: 0 0 4px;
        }
        .dct-col-stats {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 12px;
          color: var(--muted);
          margin: 0 0 10px;
          display: flex;
          gap: 14px;
          flex-wrap: wrap;
        }

        .dct-corr-table { border-collapse: collapse; font-size: 12px; }
        .dct-corr-table th, .dct-corr-table td {
          padding: 8px 10px;
          text-align: center;
          border: 1px solid var(--line);
          font-family: 'IBM Plex Mono', monospace;
        }
        .dct-corr-table th {
          font-family: 'Inter', sans-serif;
          font-weight: 500;
          font-size: 12px;
          background: #FCFBF8;
        }

        .dct-table-wrap { overflow-x: auto; }
        .dct-preview { border-collapse: collapse; width: 100%; font-size: 12.5px; }
        .dct-preview th, .dct-preview td {
          padding: 7px 10px;
          border-bottom: 1px solid var(--line);
          text-align: left;
          white-space: nowrap;
        }
        .dct-preview th {
          font-weight: 600;
          color: var(--muted);
          font-size: 11px;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .dct-preview td {
          font-family: 'IBM Plex Mono', monospace;
          color: var(--ink);
        }

        .dct-footer {
          margin-top: 30px;
          font-size: 11px;
          color: var(--muted);
          font-family: 'IBM Plex Mono', monospace;
          border-top: 1px dashed var(--line);
          padding-top: 14px;
        }
      `}</style>

      <div className="dct-shell">
        <div className="dct-masthead">
          <div>
            <p className="dct-eyebrow">CSV → 数据体检报告</p>
            <h1 className="dct-title">上传数据，秒出体检报告</h1>
            <p className="dct-sub">
              自动识别字段类型，给出概览统计、分布图与相关性分析——不用写一行代码。
            </p>
          </div>
          {rows && <div className="dct-stamp">AI 分析 · {timestamp}</div>}
        </div>

        {!rows && (
          <div
            className={`dct-upload ${dragOver ? "drag" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const file = e.dataTransfer.files?.[0];
              if (file) handleFile(file);
            }}
          >
            <p>拖拽 CSV 文件到这里，或点击选择文件</p>
            <div className="dct-btn-row">
              <label className="dct-btn">
                选择 CSV 文件
                <input
                  className="dct-file-input"
                  type="file"
                  accept=".csv"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
              </label>
              <button className="dct-btn ghost" onClick={handleSample}>
                用示例数据体验
              </button>
            </div>
            {error && <p className="dct-error">{error}</p>}
          </div>
        )}

        {scanning && (
          <div className="dct-scan">
            <span>正在分析 {fileName}</span>
            <div className="dct-scan-bar" />
          </div>
        )}

        {analysis && !scanning && (
          <div className="dct-report">
            <div className="dct-section">
              <div className="dct-section-head">
                <span className="dct-num">01</span>
                <h2 className="dct-section-title">概览</h2>
              </div>
              <div className="dct-cards">
                <div className="dct-card">
                  <p className="dct-card-label">数据行数</p>
                  <p className="dct-card-value">{analysis.rowCount}</p>
                </div>
                <div className="dct-card">
                  <p className="dct-card-label">字段数</p>
                  <p className="dct-card-value">{analysis.colCount}</p>
                </div>
                <div className="dct-card">
                  <p className="dct-card-label">缺失率</p>
                  <p className="dct-card-value">{analysis.missingPct.toFixed(1)}%</p>
                </div>
                <div className="dct-card">
                  <p className="dct-card-label">文件</p>
                  <p className="dct-card-value" style={{ fontSize: 14 }}>
                    {fileName}
                  </p>
                </div>
              </div>
            </div>

            {analysis.numericCols.length > 0 && (
              <div className="dct-section">
                <div className="dct-section-head">
                  <span className="dct-num">02</span>
                  <h2 className="dct-section-title">数值分布</h2>
                </div>
                {analysis.numericCols.map((c) => {
                  const stats = summarize(c.values);
                  const hist = histogram(c.values);
                  return (
                    <div className="dct-col-block" key={c.field}>
                      <p className="dct-col-name">{c.field}</p>
                      {stats && (
                        <p className="dct-col-stats">
                          <span>均值 {fmt(stats.mean)}</span>
                          <span>中位数 {fmt(stats.median)}</span>
                          <span>标准差 {fmt(stats.std)}</span>
                          <span>
                            范围 {fmt(stats.min)}–{fmt(stats.max)}
                          </span>
                        </p>
                      )}
                      <ResponsiveContainer width="100%" height={140}>
                        <BarChart data={hist} margin={{ top: 4, right: 4, left: -20, bottom: 4 }}>
                          <CartesianGrid stroke="#E4E1D6" vertical={false} />
                          <XAxis
                            dataKey="label"
                            tick={{ fontSize: 10, fill: "#74787F" }}
                            interval={0}
                            angle={-20}
                            textAnchor="end"
                            height={40}
                          />
                          <YAxis tick={{ fontSize: 10, fill: "#74787F" }} allowDecimals={false} />
                          <Tooltip
                            contentStyle={{
                              fontSize: 12,
                              fontFamily: "IBM Plex Mono, monospace",
                              border: "1px solid #D9D5C9",
                            }}
                          />
                          <Bar dataKey="count" fill="#2B7A78" radius={[3, 3, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  );
                })}
              </div>
            )}

            {analysis.categoricalCols.length > 0 && (
              <div className="dct-section">
                <div className="dct-section-head">
                  <span className="dct-num">03</span>
                  <h2 className="dct-section-title">类别构成</h2>
                </div>
                {analysis.categoricalCols.map((c) => {
                  const top = topCategories(c.values);
                  return (
                    <div className="dct-col-block" key={c.field}>
                      <p className="dct-col-name">{c.field}</p>
                      <ResponsiveContainer width="100%" height={Math.max(120, top.length * 30)}>
                        <BarChart
                          data={top}
                          layout="vertical"
                          margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                        >
                          <CartesianGrid stroke="#E4E1D6" horizontal={false} />
                          <XAxis type="number" tick={{ fontSize: 10, fill: "#74787F" }} allowDecimals={false} />
                          <YAxis
                            type="category"
                            dataKey="label"
                            tick={{ fontSize: 11, fill: "#1C2530" }}
                            width={90}
                          />
                          <Tooltip
                            contentStyle={{
                              fontSize: 12,
                              fontFamily: "IBM Plex Mono, monospace",
                              border: "1px solid #D9D5C9",
                            }}
                          />
                          <Bar dataKey="count" radius={[0, 3, 3, 0]}>
                            {top.map((_, i) => (
                              <Cell key={i} fill={i === 0 ? "#C8791F" : "#2B7A78"} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  );
                })}
              </div>
            )}

            {analysis.corrCols.length > 1 && (
              <div className="dct-section">
                <div className="dct-section-head">
                  <span className="dct-num">04</span>
                  <h2 className="dct-section-title">相关性</h2>
                </div>
                <div className="dct-table-wrap">
                  <table className="dct-corr-table">
                    <thead>
                      <tr>
                        <th></th>
                        {analysis.corrCols.map((c) => (
                          <th key={c.field}>{c.field}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {analysis.corrCols.map((rowCol, i) => (
                        <tr key={rowCol.field}>
                          <th>{rowCol.field}</th>
                          {analysis.matrix[i].map((r, j) => (
                            <td key={j} style={{ background: corrColor(r) }}>
                              {r === null ? "—" : r.toFixed(2)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="dct-section">
              <div className="dct-section-head">
                <span className="dct-num">05</span>
                <h2 className="dct-section-title">数据预览</h2>
              </div>
              <div className="dct-table-wrap">
                <table className="dct-preview">
                  <thead>
                    <tr>
                      {fields.map((f) => (
                        <th key={f}>{f}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, 10).map((r, i) => (
                      <tr key={i}>
                        {fields.map((f) => (
                          <td key={f}>{r[f] === null || r[f] === undefined ? "" : String(r[f])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="dct-btn-row" style={{ justifyContent: "flex-start", marginTop: 8 }}>
              <button
                className="dct-btn ghost"
                onClick={() => {
                  setRows(null);
                  setFields([]);
                  setFileName("");
                  setError("");
                }}
              >
                换一份数据
              </button>
            </div>

            <div className="dct-footer">全部计算在浏览器本地完成，数据不会上传到任何服务器。</div>
          </div>
        )}
      </div>
    </div>
  );
}
