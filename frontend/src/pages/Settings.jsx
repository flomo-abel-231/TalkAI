import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Save } from "lucide-react";
import api from "@/lib/api";

const DAYS = [
  { v: 0, label: "Mon" }, { v: 1, label: "Tue" }, { v: 2, label: "Wed" },
  { v: 3, label: "Thu" }, { v: 4, label: "Fri" }, { v: 5, label: "Sat" }, { v: 6, label: "Sun" },
];

export default function Settings() {
  const [cfg, setCfg] = useState({ business_hours_start: "09:00", business_hours_end: "17:00", slot_duration_minutes: 30, working_days: [0,1,2,3,4] });
  const [saving, setSaving] = useState(false);

  useEffect(() => { api.get("/settings/slots").then((r) => setCfg(r.data)).catch(() => {}); }, []);

  const save = async () => {
    setSaving(true);
    try {
      await api.put("/settings/slots", cfg);
      toast.success("Settings saved");
    } catch (e) { toast.error("Save failed"); } finally { setSaving(false); }
  };

  const toggleDay = (d) => {
    const wd = cfg.working_days.includes(d) ? cfg.working_days.filter((x) => x !== d) : [...cfg.working_days, d].sort();
    setCfg({ ...cfg, working_days: wd });
  };

  return (
    <div className="space-y-6 max-w-2xl" data-testid="settings-page">
      <div>
        <div className="overline mb-2">Configuration</div>
        <h1 className="font-heading text-4xl font-black tracking-tighter leading-none">Slot settings</h1>
      </div>

      <div className="grid-card space-y-6">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Business hours start">
            <input data-testid="cfg-start" type="time" value={cfg.business_hours_start} onChange={(e) => setCfg({...cfg, business_hours_start: e.target.value})}
              className="w-full px-4 py-3 border border-[#E5E7EB] focus:border-[#002FA7] outline-none" />
          </Field>
          <Field label="Business hours end">
            <input data-testid="cfg-end" type="time" value={cfg.business_hours_end} onChange={(e) => setCfg({...cfg, business_hours_end: e.target.value})}
              className="w-full px-4 py-3 border border-[#E5E7EB] focus:border-[#002FA7] outline-none" />
          </Field>
        </div>

        <Field label="Slot duration (minutes)">
          <input data-testid="cfg-duration" type="number" min={5} max={240} value={cfg.slot_duration_minutes}
            onChange={(e) => setCfg({...cfg, slot_duration_minutes: parseInt(e.target.value || 30, 10)})}
            className="w-full px-4 py-3 border border-[#E5E7EB] focus:border-[#002FA7] outline-none" />
        </Field>

        <Field label="Working days">
          <div className="flex gap-2 flex-wrap">
            {DAYS.map((d) => {
              const on = cfg.working_days.includes(d.v);
              return (
                <button key={d.v} type="button" onClick={() => toggleDay(d.v)} data-testid={`day-${d.label.toLowerCase()}`}
                  className={`px-3 py-2 text-xs font-bold uppercase tracking-wider border transition-colors ${
                    on ? "bg-[#002FA7] text-white border-[#002FA7]" : "bg-white text-[#4B5563] border-[#E5E7EB] hover:border-[#0A0A0A]"
                  }`}>{d.label}</button>
              );
            })}
          </div>
        </Field>

        <div className="pt-4 border-t border-[#E5E7EB] flex justify-end">
          <button data-testid="save-settings" onClick={save} disabled={saving} className="btn-primary">
            <Save className="w-4 h-4 mr-2" /> {saving ? "Saving…" : "Save settings"}
          </button>
        </div>
      </div>

      <div className="grid-card">
        <div className="overline mb-3">Twilio webhook setup</div>
        <p className="text-sm text-[#4B5563] mb-3 leading-relaxed">
          To receive real phone calls, configure your Twilio number's <span className="font-mono">Voice &amp; Fax → A CALL COMES IN</span> webhook to:
        </p>
        <code className="block font-mono text-xs bg-[#F8F9FA] border border-[#E5E7EB] p-3 break-all">
          {(process.env.REACT_APP_BACKEND_URL || "")}/api/voice/incoming
        </code>
        <p className="text-xs text-[#4B5563] mt-3 font-mono">Method: HTTP POST · Status callback: /api/voice/status</p>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="overline mb-2 inline-block">{label}</span>
      {children}
    </label>
  );
}
