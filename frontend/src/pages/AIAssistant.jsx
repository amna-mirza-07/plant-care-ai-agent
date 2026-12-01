import { useState } from 'react';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { Bot, Loader2, Send, Sparkles, User } from 'lucide-react';
import { usePlantCare } from '../hooks/usePlantCare';
import { getApiErrorMessage, sendAiChat } from '../services/api';

const quickPrompts = [
  'Which plants need water today?',
  'How are all my plants doing?',
  'Why does my Fiddle Leaf Fig need care?',
];

export default function AIAssistant() {
  const { plants, stats, aiHealth } = usePlantCare();
  const [selectedPlantId, setSelectedPlantId] = useState('');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 'm-1',
      role: 'assistant',
      text: `Hi! I'm your Plant Helper. I'm currently looking after ${stats.total} plants (average soil wetness: ${stats.avgMoisture}%). Ask me which plant needs water, why leaves might look sad, or how to care for a specific plant.`,
      recommendations: [],
      mode: aiHealth?.status === 'ready' ? 'groq' : 'fallback',
    },
  ]);

  const handleSend = async (textToSend) => {
    const query = (textToSend ?? input).trim();
    if (!query || sending) return;

    const userMsg = { id: `u-${Date.now()}`, role: 'user', text: query };
    const historyPayload = messages.slice(-8).map((m) => ({
      role: m.role,
      content: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput('');
    setSending(true);

    try {
      const res = await sendAiChat({
        message: query,
        history: historyPayload,
        plant_id: selectedPlantId ? Number(selectedPlantId) : undefined,
      });

      const botMsg = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        text: res.answer,
        recommendations: res.recommendations || [],
        mode: res.mode,
        disclaimer: res.disclaimer,
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      const errMsg = getApiErrorMessage(
        err,
        "I couldn't reply right now. Please try asking again in a moment."
      );
      toast.error(errMsg);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now() + 1}`,
          role: 'assistant',
          text: errMsg,
          recommendations: [],
          mode: 'error',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Ask Plant Helper
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Ask everyday questions about watering, sunlight, or what your plants need.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Choose a plant to ask about"
            value={selectedPlantId}
            onChange={(e) => setSelectedPlantId(e.target.value)}
            className="rounded-xl border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          >
            <option value="">All My Plants ({plants.length})</option>
            {plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.moisture}% damp)
              </option>
            ))}
          </select>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
            <Sparkles className="h-3.5 w-3.5" />
            {aiHealth?.configured ? 'Smart Helper Online' : 'Built-in Care Guide'}
          </span>
        </div>
      </motion.div>

      <div className="flex flex-wrap gap-2">
        {quickPrompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={sending}
            onClick={() => handleSend(prompt)}
            className="rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-xs font-semibold text-forest-900 shadow-sm transition hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-50"
          >
            {prompt}
          </button>
        ))}
      </div>

      <div className="flex h-[480px] flex-col justify-between rounded-2xl border border-emerald-100 bg-white p-4 shadow-card sm:p-5">
        <div
          aria-live="polite"
          className="space-y-4 overflow-y-auto pr-1"
        >
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex items-start gap-3 ${
                msg.role === 'user' ? 'flex-row-reverse' : ''
              }`}
            >
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                  msg.role === 'assistant'
                    ? 'bg-forest-900 text-emerald-300'
                    : 'bg-emerald-100 text-forest-900'
                }`}
              >
                {msg.role === 'assistant' ? (
                  <Bot className="h-4 w-4" />
                ) : (
                  <User className="h-4 w-4" />
                )}
              </div>

              <div
                className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === 'assistant'
                    ? 'bg-[#f5f8f6] text-slate-800'
                    : 'bg-forest-800 text-white'
                }`}
              >
                <p>{msg.text}</p>
                {msg.recommendations && msg.recommendations.length > 0 && (
                  <ul className="mt-2 list-inside list-disc space-y-1 border-t border-emerald-100 pt-2 text-xs text-emerald-900">
                    {msg.recommendations.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                )}
                {msg.role === 'assistant' && msg.mode && (
                  <p className="mt-1.5 text-[10px] font-semibold tracking-wide text-slate-400">
                    {msg.mode === 'groq'
                      ? 'Smart Plant Helper'
                      : msg.mode === 'fallback'
                        ? 'Built-in Care Guide'
                        : 'Notice'}
                  </p>
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
              Looking at your plants...
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3"
        >
          <input
            type="text"
            aria-label="Ask a plant care question"
            value={input}
            disabled={sending}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question like: Should I water my plant today?"
            className="flex-1 rounded-xl border border-emerald-100 bg-[#f8fbf9] px-4 py-2.5 text-sm focus:border-emerald-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-forest-800 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-forest-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-60"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin text-emerald-300" />
            ) : (
              <Send className="h-4 w-4 text-emerald-300" />
            )}
            Ask
          </button>
        </form>
      </div>
    </div>
  );
}
