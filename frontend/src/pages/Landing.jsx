import { useState, useRef } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Phone, Mic, Calendar, Headphones, ArrowRight, Square, Loader2, ShieldCheck, Zap, MessagesSquare } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";

const HERO_BG = "https://images.unsplash.com/photo-1763929154494-a3d6eba05282?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1NzV8MHwxfHNlYXJjaHwyfHxhYnN0cmFjdCUyMHdoaXRlJTIwYmx1ZSUyMHRlY2hub2xvZ3l8ZW58MHx8fHwxNzc3MjIxOTYyfDA&ixlib=rb-4.1.0&q=85";
const DEMO_BG = "https://images.unsplash.com/photo-1774360502057-a934d7d0ce60?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1NzV8MHwxfHNlYXJjaHw0fHxhYnN0cmFjdCUyMHdoaXRlJTIwYmx1ZSUyMHRlY2hub2xvZ3l8ZW58MHx8fHwxNzc3MjIxOTYyfDA&ixlib=rb-4.1.0&q=85";

const PHONE = "+1 (906) 936-6171";
const PHONE_RAW = "+19069366171";

const KEYWORDS = [
  "24/7 INTAKE", "APPOINTMENTS", "WHISPER STT", "GPT-4o", "TWILIO VOICE",
  "TRANSCRIPTS", "COMPLAINT TRIAGE", "TTS REPLIES", "ESCALATION", "ANALYTICS",
];

function DemoWidget() {
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("");
  const mediaRef = useRef(null);
  const chunksRef = useRef([]);

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream, { mimeType: "audio/webm" });
      chunksRef.current = [];
      mr.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        await processAudio(blob);
      };
      mr.start();
      mediaRef.current = mr;
      setRecording(true);
    } catch (e) {
      toast.error("Microphone access denied");
    }
  };

  const stop = () => {
    if (mediaRef.current && mediaRef.current.state === "recording") {
      mediaRef.current.stop();
      setRecording(false);
    }
  };

  const processAudio = async (blob) => {
    setBusy(true);
    setTranscript("");
    setReply("");
    try {
      const fd = new FormData();
      fd.append("audio", blob, "demo.webm");
      const tr = await api.post("/demo/transcribe", fd, { headers: { "Content-Type": "multipart/form-data" } });
      setTranscript(tr.data.transcript || "");
      const ch = await api.post("/demo/chat", { transcript: tr.data.transcript || "" });
      setReply(ch.data.reply || "");
      const tts = await api.post("/demo/tts", { transcript: ch.data.reply || "" }, { responseType: "blob" });
      const url = URL.createObjectURL(new Blob([tts.data], { type: "audio/mpeg" }));
      const audio = new Audio(url);
      audio.play();
    } catch (e) {
      toast.error("Demo failed: " + (e?.response?.data?.detail || e.message));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="glass p-8 relative overflow-hidden" data-testid="demo-widget">
      <div
        className="absolute inset-0 opacity-30 mix-blend-overlay pointer-events-none"
        style={{ backgroundImage: `url(${DEMO_BG})`, backgroundSize: "cover", backgroundPosition: "center" }}
      />
      <div className="relative">
        <div className="overline mb-3 text-[#002FA7]">Live Demo</div>
        <h3 className="font-heading text-3xl font-bold mb-2">Talk to Aria</h3>
        <p className="text-sm text-[#4B5563] mb-6 leading-relaxed">
          Click the mic to record a question. Aria transcribes via Whisper, responds with GPT, and speaks back via TTS — the same brain your callers will hear.
        </p>
        <div className="flex flex-col items-center gap-4">
          <div className="relative">
            {recording && <div className="absolute inset-0 bg-[#002FA7]/30 rounded-full pulse-ring" />}
            <button
              data-testid="demo-record-btn"
              onClick={recording ? stop : start}
              disabled={busy}
              className="relative w-20 h-20 bg-[#002FA7] text-white flex items-center justify-center hover:bg-[#002175] transition-colors disabled:opacity-50"
              style={{ borderRadius: "50%" }}
            >
              {busy ? <Loader2 className="w-8 h-8 animate-spin" /> : recording ? <Square className="w-7 h-7" /> : <Mic className="w-8 h-8" />}
            </button>
          </div>
          <div className="text-xs text-[#4B5563] font-mono">
            {busy ? "Processing…" : recording ? "Recording — click to stop" : "Tap to speak"}
          </div>
        </div>
        {(transcript || reply) && (
          <div className="mt-6 space-y-3 text-sm">
            {transcript && (
              <div className="border-l-2 border-[#0A0A0A] pl-3" data-testid="demo-transcript">
                <div className="overline mb-1">You said</div>
                <div className="text-[#0A0A0A]">{transcript}</div>
              </div>
            )}
            {reply && (
              <div className="border-l-2 border-[#002FA7] pl-3" data-testid="demo-reply">
                <div className="overline mb-1 text-[#002FA7]">Aria replied</div>
                <div className="text-[#0A0A0A]">{reply}</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Landing() {
  return (
    <div className="min-h-screen">
      {/* NAV */}
      <nav className="border-b border-[#E5E7EB] bg-white/80 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2" data-testid="nav-logo">
            <div className="w-8 h-8 bg-[#002FA7] flex items-center justify-center">
              <Headphones className="w-4 h-4 text-white" />
            </div>
            <span className="font-heading font-black tracking-tight">ARIA<span className="text-[#002FA7]">.</span></span>
          </Link>
          <div className="hidden md:flex items-center gap-8 text-sm">
            <a href="#features" className="text-[#4B5563] hover:text-[#0A0A0A] transition-colors">Features</a>
            <a href="#demo" className="text-[#4B5563] hover:text-[#0A0A0A] transition-colors">Demo</a>
            <Link to="/book" className="text-[#4B5563] hover:text-[#0A0A0A] transition-colors" data-testid="nav-book">Book</Link>
            <Link to="/admin/login" className="text-[#0A0A0A] font-medium" data-testid="nav-admin">Admin</Link>
          </div>
        </div>
      </nav>

      {/* HERO */}
      <section className="relative overflow-hidden grain">
        <div
          className="absolute inset-0 -z-10"
          style={{ backgroundImage: `url(${HERO_BG})`, backgroundSize: "cover", backgroundPosition: "center" }}
        />
        <div className="absolute inset-0 -z-10 bg-white/55" />
        <div className="max-w-7xl mx-auto px-6 pt-20 pb-28 grid lg:grid-cols-12 gap-12 items-center min-h-[90vh]">
          <div className="lg:col-span-7">
            <div className="overline mb-6 text-[#002FA7]">AI CUSTOMER SERVICE — VOICE FIRST</div>
            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7 }}
              className="font-heading text-5xl sm:text-6xl lg:text-7xl font-black tracking-tighter leading-[0.95] mb-6"
            >
              Your phone line, <br />
              <span className="text-[#002FA7]">answered by AI.</span>
            </motion.h1>
            <p className="text-lg text-[#4B5563] max-w-xl leading-relaxed mb-10">
              Aria picks up every call, books appointments against your real-time calendar, captures complaints, and hands the full transcript over to your team. Built on OpenAI + Twilio.
            </p>
            <div className="flex flex-col sm:flex-row gap-4">
              <a
                href={`tel:${PHONE_RAW}`}
                className="btn-primary group"
                data-testid="hero-call-now-btn"
              >
                <Phone className="w-4 h-4 mr-2" />
                Call now · {PHONE}
                <ArrowRight className="w-4 h-4 ml-2 group-hover:translate-x-1 transition-transform" />
              </a>
              <Link to="/book" className="btn-secondary" data-testid="hero-book-btn">
                <Calendar className="w-4 h-4 mr-2" /> Book an appointment
              </Link>
            </div>
            <div className="mt-12 flex items-center gap-8 text-xs font-mono text-[#4B5563]">
              <div className="flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[#002FA7]" /> Carrier-grade voice</div>
              <div className="flex items-center gap-2"><Zap className="w-4 h-4 text-[#002FA7]" /> &lt; 1.5s response</div>
              <div className="flex items-center gap-2"><MessagesSquare className="w-4 h-4 text-[#002FA7]" /> Full transcripts</div>
            </div>
          </div>

          <div id="demo" className="lg:col-span-5">
            <DemoWidget />
          </div>
        </div>
      </section>

      {/* MARQUEE */}
      <section className="border-y border-[#E5E7EB] bg-[#0A0A0A] text-white overflow-hidden">
        <div className="flex marquee-track whitespace-nowrap py-4">
          {[...KEYWORDS, ...KEYWORDS].map((kw, i) => (
            <div key={i} className="flex items-center gap-12 px-6">
              <span className="font-heading font-black text-2xl tracking-tight">{kw}</span>
              <span className="text-[#002FA7]">◆</span>
            </div>
          ))}
        </div>
      </section>

      {/* FEATURES — Bento grid */}
      <section id="features" className="max-w-7xl mx-auto px-6 py-24">
        <div className="grid lg:grid-cols-12 gap-8 mb-16">
          <div className="lg:col-span-4">
            <div className="overline mb-4">What it does</div>
            <h2 className="font-heading text-4xl sm:text-5xl font-black tracking-tighter leading-none">
              Every call,<br />handled.
            </h2>
          </div>
          <div className="lg:col-span-7 lg:col-start-6 text-[#4B5563] text-lg leading-relaxed">
            Aria isn't a chatbot bolted to your website. It's a voice-first agent that picks up real phone calls, talks like a person, and turns conversations into structured data your team can act on.
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-6 gap-6">
          <FeatureCard
            className="md:col-span-4"
            icon={<Phone className="w-5 h-5" />}
            title="Real phone calls, real conversations"
            body="Customers dial your Twilio number. Aria greets, listens, asks follow-ups, and routes to a human if needed."
          />
          <FeatureCard
            className="md:col-span-2"
            icon={<Calendar className="w-5 h-5" />}
            title="Live slot booking"
            body="Checks availability against MongoDB and confirms in seconds."
          />
          <FeatureCard
            className="md:col-span-2"
            icon={<MessagesSquare className="w-5 h-5" />}
            title="Auto-extracted complaints"
            body="GPT triages every call into open / in-progress / resolved cards."
          />
          <FeatureCard
            className="md:col-span-4"
            icon={<Headphones className="w-5 h-5" />}
            title="Admin dashboard with audio playback"
            body="Listen to recordings, read transcripts, reply to customers — all in one place. Managers stay in control."
          />
        </div>
      </section>

      {/* CTA */}
      <section className="bg-[#0A0A0A] text-white">
        <div className="max-w-7xl mx-auto px-6 py-24 grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <div className="overline mb-4 text-white/60">Try it now</div>
            <h2 className="font-heading text-4xl sm:text-5xl font-black tracking-tighter leading-none mb-6">
              Pick up your phone.<br />Dial the number.
            </h2>
            <p className="text-white/70 max-w-md leading-relaxed">
              Aria is live on the line right now. Tell her you'd like a 4pm slot tomorrow, or that you have a billing question — she'll handle it.
            </p>
          </div>
          <div className="border border-white/20 p-10">
            <div className="overline text-white/60 mb-3">Direct line</div>
            <div className="font-heading text-5xl sm:text-6xl font-black tracking-tighter mb-6">{PHONE}</div>
            <a href={`tel:${PHONE_RAW}`} className="inline-flex items-center bg-white text-[#0A0A0A] px-6 py-3 hover:bg-[#002FA7] hover:text-white transition-colors" data-testid="cta-call-btn">
              <Phone className="w-4 h-4 mr-2" /> Call now <ArrowRight className="w-4 h-4 ml-2" />
            </a>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#E5E7EB] py-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#4B5563] font-mono">
          <div>© {new Date().getFullYear()} ARIA · AI Customer Service</div>
          <div className="flex gap-6">
            <Link to="/book" className="hover:text-[#0A0A0A]">Book</Link>
            <Link to="/admin/login" className="hover:text-[#0A0A0A]">Admin</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

function FeatureCard({ icon, title, body, className = "" }) {
  return (
    <div className={`grid-card group hover:border-[#0A0A0A] transition-colors ${className}`}>
      <div className="w-10 h-10 bg-[#002FA7] text-white flex items-center justify-center mb-6">{icon}</div>
      <div className="font-heading text-xl font-bold mb-2 leading-tight">{title}</div>
      <div className="text-sm text-[#4B5563] leading-relaxed">{body}</div>
    </div>
  );
}
