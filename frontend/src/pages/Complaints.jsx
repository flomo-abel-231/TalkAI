import { useEffect, useState } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Send, X } from "lucide-react";
import api from "@/lib/api";

const FILTERS = [
  { key: "", label: "All" },
  { key: "open", label: "Open" },
  { key: "in_progress", label: "In progress" },
  { key: "resolved", label: "Resolved" },
];

const SEVERITY_COLOR = { high: "bg-[#FEECEB] text-[#FF3B30]", medium: "bg-[#FEF3C7] text-[#F59E0B]", low: "bg-[#E6EBF5] text-[#002FA7]" };
const STATUS_COLOR = { open: "bg-[#FEECEB] text-[#FF3B30]", in_progress: "bg-[#FEF3C7] text-[#F59E0B]", resolved: "bg-[#D1FAE5] text-[#10B981]" };

export default function Complaints() {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState("");
  const [active, setActive] = useState(null);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);

  const load = () => api.get("/complaints", { params: filter ? { status: filter } : {} }).then((r) => setItems(r.data || []));
  useEffect(() => { load(); }, [filter]);

  useEffect(() => { if (active) setReply(active.reply || ""); }, [active]);

  const send = async (newStatus) => {
    if (!active) return;
    setSending(true);
    try {
      const body = {};
      if (reply) body.reply = reply;
      if (newStatus) body.status = newStatus;
      const r = await api.patch(`/complaints/${active.id}`, body);
      toast.success("Saved");
      setActive(r.data);
      load();
    } catch (e) { toast.error("Failed to save"); } finally { setSending(false); }
  };

  return (
    <div className="space-y-6" data-testid="complaints-page">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="overline mb-2">Customer issues</div>
          <h1 className="font-heading text-4xl font-black tracking-tighter leading-none">Complaints</h1>
        </div>
        <div className="flex gap-2">
          {FILTERS.map((f) => (
            <button key={f.key} data-testid={`filter-${f.key || 'all'}`} onClick={() => setFilter(f.key)}
              className={`px-3 py-2 text-xs font-bold uppercase tracking-wider border ${
                filter === f.key ? "bg-[#0A0A0A] text-white border-[#0A0A0A]" : "bg-white text-[#4B5563] border-[#E5E7EB] hover:border-[#0A0A0A]"
              }`}>{f.label}</button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
        {items.length === 0 && (
          <div className="lg:col-span-3 grid-card text-center py-16 text-[#4B5563] font-mono text-xs">No complaints</div>
        )}
        {items.map((c) => (
          <button key={c.id} onClick={() => setActive(c)} className="grid-card text-left hover:border-[#0A0A0A] transition-colors" data-testid={`complaint-${c.id}`}>
            <div className="flex items-start justify-between gap-2 mb-3">
              <span className={`px-2 py-1 text-xs font-bold uppercase tracking-wider ${STATUS_COLOR[c.status] || ""}`}>{c.status}</span>
              <span className={`px-2 py-1 text-xs font-bold uppercase tracking-wider ${SEVERITY_COLOR[c.severity] || ""}`}>{c.severity}</span>
            </div>
            <div className="font-heading text-lg font-bold tracking-tight mb-1 truncate">{c.customer_name}</div>
            <div className="text-xs font-mono text-[#4B5563] mb-3">{c.customer_phone} · {c.category}</div>
            <div className="text-sm text-[#0A0A0A] line-clamp-3 leading-relaxed">{c.summary}</div>
            <div className="text-xs font-mono text-[#4B5563] mt-4">{format(new Date(c.created_at), "MMM d, h:mm a")}</div>
          </button>
        ))}
      </div>

      {active && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center px-4" onClick={() => setActive(null)}>
          <div className="bg-white border border-[#E5E7EB] max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()} data-testid="complaint-detail-modal">
            <div className="border-b border-[#E5E7EB] p-6 flex items-start justify-between">
              <div>
                <div className="overline mb-1">Complaint detail</div>
                <h2 className="font-heading text-2xl font-bold tracking-tight">{active.customer_name}</h2>
                <div className="text-xs font-mono text-[#4B5563] mt-1">{active.customer_phone} · {format(new Date(active.created_at), "MMM d, yyyy · h:mm a")}</div>
              </div>
              <button onClick={() => setActive(null)} className="btn-ghost p-2" data-testid="close-complaint"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-6 space-y-6">
              <div className="flex gap-2 flex-wrap">
                <span className={`px-2 py-1 text-xs font-bold uppercase tracking-wider ${STATUS_COLOR[active.status]}`}>{active.status}</span>
                <span className={`px-2 py-1 text-xs font-bold uppercase tracking-wider ${SEVERITY_COLOR[active.severity]}`}>{active.severity}</span>
                <span className="px-2 py-1 text-xs font-bold uppercase tracking-wider bg-[#F8F9FA] text-[#4B5563]">{active.category}</span>
              </div>
              <div>
                <div className="overline mb-2">Summary</div>
                <div className="text-sm leading-relaxed">{active.summary}</div>
              </div>
              <div>
                <div className="overline mb-2">Full transcript</div>
                <pre className="text-xs whitespace-pre-wrap leading-relaxed font-mono bg-[#F8F9FA] border border-[#E5E7EB] p-4 max-h-60 overflow-y-auto">{active.transcript}</pre>
              </div>
              <div>
                <div className="overline mb-2">Your reply</div>
                <textarea data-testid="complaint-reply" value={reply} onChange={(e) => setReply(e.target.value)} rows={4}
                  placeholder="Write a reply to the customer…"
                  className="w-full px-4 py-3 border border-[#E5E7EB] focus:border-[#002FA7] outline-none resize-none" />
                {active.replied_at && (
                  <div className="text-xs font-mono text-[#4B5563] mt-2">Last reply by {active.replied_by} · {format(new Date(active.replied_at), "MMM d, h:mm a")}</div>
                )}
              </div>
              <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E5E7EB]">
                <button onClick={() => send("in_progress")} disabled={sending} className="btn-secondary text-sm" data-testid="mark-in-progress">Mark in progress</button>
                <button onClick={() => send("resolved")} disabled={sending} className="btn-secondary text-sm" data-testid="mark-resolved">Mark resolved</button>
                <button onClick={() => send(null)} disabled={sending || !reply} className="btn-primary text-sm ml-auto" data-testid="send-reply">
                  <Send className="w-3 h-3 mr-2" /> Save reply
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
