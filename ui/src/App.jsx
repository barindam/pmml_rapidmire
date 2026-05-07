import { useState, useEffect } from "react";
import "./App.css";

// VITE_API_URL=http://localhost:8000 for local dev; empty string in Docker (nginx proxies /api)
const API = import.meta.env.VITE_API_URL ?? "/api";

const FIELDS = [
  { name: "ProductionVolume",  label: "Production Volume",       placeholder: "e.g. 1200" },
  { name: "SupplierQuality",   label: "Supplier Quality",        placeholder: "e.g. 85.0" },
  { name: "DeliveryDelay",     label: "Delivery Delay (days)",   placeholder: "e.g. 2.3" },
  { name: "MaintenanceHours",  label: "Maintenance Hours",       placeholder: "e.g. 40.0" },
  { name: "InventoryTurnover", label: "Inventory Turnover",      placeholder: "e.g. 8.2" },
  { name: "StockoutRate",      label: "Stockout Rate",           placeholder: "e.g. 0.02" },
  { name: "WorkerProductivity",label: "Worker Productivity",     placeholder: "e.g. 78.5" },
  { name: "EnergyConsumption", label: "Energy Consumption (kWh)",placeholder: "e.g. 5000" },
];

const emptyForm = Object.fromEntries(FIELDS.map((f) => [f.name, ""]));

export default function App() {
  const [form, setForm] = useState(emptyForm);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [health, setHealth] = useState(null);

  useEffect(() => {
    fetch(`${API}/health`)
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => setHealth({ status: "unreachable" }));
  }, []);

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    setLoading(true);

    const payload = Object.fromEntries(
      Object.entries(form).map(([k, v]) => [k, parseFloat(v)])
    );

    try {
      const res = await fetch(`${API}/predict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail ?? "Prediction failed");
      setResult(data.predicted_production_cost);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setForm(emptyForm);
    setResult(null);
    setError(null);
  };

  const statusColor =
    health?.status === "ok" && health?.model_loaded
      ? "#22c55e"
      : health?.status === "ok"
      ? "#f59e0b"
      : "#ef4444";

  const statusText =
    health?.status === "ok" && health?.model_loaded
      ? "Backend online · Model loaded"
      : health?.status === "ok"
      ? "Backend online · No model"
      : "Backend unreachable";

  return (
    <div className="app">
      <header className="app-header">
        <div>
          <h1>Production Cost Predictor</h1>
          <p className="subtitle">Linear Regression · PMML Model</p>
        </div>
        <span className="status-badge" style={{ background: statusColor }}>
          {health ? statusText : "Checking..."}
        </span>
      </header>

      <form className="predict-form" onSubmit={handleSubmit}>
        <div className="fields-grid">
          {FIELDS.map(({ name, label, placeholder }) => (
            <div className="field-group" key={name}>
              <label htmlFor={name}>{label}</label>
              <input
                id={name}
                name={name}
                type="number"
                step="any"
                placeholder={placeholder}
                value={form[name]}
                onChange={handleChange}
                required
              />
            </div>
          ))}
        </div>

        <div className="form-actions">
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? "Predicting..." : "Predict Production Cost"}
          </button>
          <button type="button" className="btn-secondary" onClick={handleReset}>
            Reset
          </button>
        </div>
      </form>

      {result !== null && (
        <div className="result-box result-success">
          <p className="result-label">Predicted Production Cost</p>
          <p className="result-value">
            ${result.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </div>
      )}

      {error && (
        <div className="result-box result-error">
          <p className="result-label">Error</p>
          <p className="result-value">{error}</p>
        </div>
      )}
    </div>
  );
}
