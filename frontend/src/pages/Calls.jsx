import { useEffect, useState } from "react";
import { format } from "date-fns";
import { Phone, Play, X, User, Bot } from "lucide-react";
import api from "@/lib/api";

export default function Calls() {
  const [calls, setCalls] = useState([]);
  const [selected, setSelected] = useState(null);

  const load = () => api.get("/calls").then((r) => setCalls(r.data || []));
  useEffect(() => { load(); }, []);

  return (
    <div className="space-y-6" data-testid="calls-page">
      <div>
        <div className="overline mb-2">Voice channel</div>
        <h1 className="font-heading text-4xl font-black tracking-tighter leading-none">Calls</h1>
      </div>

      <div className="grid-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#E5E7EB] text-left">
              <Th>From</Th>
              <Th>Started</Th>
              <Th>Duration</Th>
              <Th>Messages</Th>
              <Th>Status</Th>
              <Th>Recording</Th>
              <Th></Th>
            </tr>
          </thead>
          <tbody>
            {calls.length === 0 && (
              <tr><td colSpan={7} className="text-center py-12 text-[#4B5563] font-mono text-xs">No calls yet</td></tr>
            )}
            {calls.map((c) => (
              <tr key={c.call_sid} className="border-b border-[#E5E7EB] hover:bg-[#F8F9FA]">
                <Td><span className="font-mono">{c.from_number || "—"}</span></Td>
                <Td>{c.started_at ? format(new Date(c.started_at), "MMM d, h:mm a") : "—"}</Td>
                <Td>{c.duration_seconds || 0}s</Td>
                <Td>{c.messages?.length || 0}</Td>
                <Td>
                  <span className={`px-2 py-1 text-xs font-bold uppercase tracking-wider ${
                    c.status === "completed" ? "bg-[#D1FAE5] text-[#10B981]" :
                    c.status === "in_progress" ? "bg-[#FEF3C7] text-[#F59E0B]" :
                    "bg-[#F8F9FA] text-[#4B5563]"
                  }`}>{c.status || "—"}</span>
                </Td>
                <Td>
                  {c.recording_url ? (
                    <a href={`${c.recording_url}.mp3`} target="_blank" rel="noreferrer" className="btn-ghost text-xs" data-testid={`play-${c.call_sid}`}>
                      <Play className="w-3 h-3 mr-1" /> Play
                    </a>
                  ) : <span className="text-[#4B5563] text-xs font-mono">—</span>}
                </Td>
                <Td>
                  <button onClick={() => setSelected(c)} className="btn-ghost text-xs" data-testid={`view-${c.call_sid}`}>View</button>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center px-4" onClick={() => setSelected(null)}>
          <div className="bg-white border border-[#E5E7EB] max-w-2xl w-full max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()} data-testid="call-detail-modal">
            <div className="border-b border-[#E5E7EB] p-6 flex items-start justify-between">
              <div>
                <div className="overline mb-1">Conversation transcript</div>
                <h2 className="font-heading text-2xl font-bold tracking-tight">{selected.from_number || "Unknown caller"}</h2>
                <div className="text-xs font-mono text-[#4B5563] mt-1">
                  {selected.started_at ? format(new Date(selected.started_at), "MMM d, yyyy · h:mm a") : ""} · {selected.duration_seconds || 0}s
                </div>
              </div>
              <button onClick={() => setSelected(null)} className="btn-ghost p-2" data-testid="close-modal"><X className="w-4 h-4" /></button>
            </div>
            {selected.recording_url && (
              <div className="px-6 pt-6">
                <audio controls className="w-full" src={`${selected.recording_url}.mp3`}>Your browser does not support audio.</audio>
              </div>
            )}
            <div className="p-6 space-y-4">
              {(selected.messages || []).length === 0 && <div className="text-sm text-[#4B5563] font-mono">No transcript</div>}
              {(selected.messages || []).map((m, i) => (
                <div key={i} className={`flex gap-3 ${m.role === "user" ? "" : "flex-row-reverse"}`}>
                  <div className={`w-8 h-8 flex items-center justify-center shrink-0 ${m.role === "user" ? "bg-[#0A0A0A] text-white" : "bg-[#002FA7] text-white"}`}>
                    {m.role === "user" ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                  </div>
                  <div className={`flex-1 ${m.role === "user" ? "" : "text-right"}`}>
                    <div className="overline mb-1">{m.role === "user" ? "Caller" : "Aria"}</div>
                    <div className={`inline-block text-sm border border-[#E5E7EB] px-3 py-2 max-w-prose ${m.role === "user" ? "bg-white" : "bg-[#F8F9FA]"}`}>
                      {m.content}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const Th = ({ children }) => <th className="px-3 py-3 text-xs font-bold uppercase tracking-wider text-[#4B5563]">{children}</th>;
const Td = ({ children }) => <td className="px-3 py-3">{children}</td>;
