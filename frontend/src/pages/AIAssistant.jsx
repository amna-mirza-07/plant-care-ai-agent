import { useState } from 'react';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { Bot, Loader2, Send, Sparkles, User } from 'lucide-react';
import { usePlantCare } from '../hooks/usePlantCare';
import { getApiErrorMessage, sendAiChat } from '../services/api';

const quickPrompts = [
  'Which plants might need a soil check today?',
  'How are all my plants doing?',
  'What should I check before watering?',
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
      text: `Hi there! I'm your Plant Helper. I can see ${stats.total} ${
        stats.total === 1 ? 'plant' : 'plants'
      } in your garden. Ask me about watering schedules, yellowing leaves, sunlight, or pick a specific plant above.`,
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
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-wrap items-end justify-between gap-3"
      >
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF3EC] px-3 py-1 text-[11px] font-semibold text-[#275837]">
            <Sparkles className="h-3.5 w-3.5 text-[#C5756E]" />
            Botanical Advice
          </span>
          <h1 className="mt-2 font-display text-2xl font-semibold text-[#163828] sm:text-3xl">
            Ask Plant Helper
          </h1>
          <p className="mt-1 text-sm text-[#526056]">
            Friendly everyday guidance grounded in your plant profiles and saved updates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Choose a plant to ask about"
            value={selectedPlantId}
            onChange={(e) => setSelectedPlantId(e.target.value)}
            className="rounded-2xl border border-[#DFD6C5] bg-[#FFFDF9] px-3.5 py-2 text-xs font-semibold text-[#1C2A22] focus:border-[#397049] focus:outline-none"
          >
            <option value="">All My Plants ({plants.length})</option>
            {plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.soilConditionLabel})
              </option>
            ))}
          </select>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF3EC] px-3 py-1.5 text-xs font-semibold text-[#275837]">
            <Bot className="h-3.5 w-3.5" />
            {aiHealth?.configured ? 'Smart Helper Ready' : 'Built-in Care Guide'}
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
            className="rounded-2xl bg-[#FFFDF9] px-4 py-2 text-xs font-semibold text-[#163828] shadow-soft ring-1 ring-[#E2DACB] transition hover:bg-[#F3EDE1] disabled:opacity-50"
          >
            {prompt}
          </button>
        ))}
      </div>

      <div className="botanical-card flex h-[500px] flex-col justify-between p-5 sm:p-6">
        <div aria-live="polite" className="space-y-4 overflow-y-auto pr-1">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex items-start gap-3 ${
                msg.role === 'user' ? 'flex-row-reverse' : ''
              }`}
            >
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl ${
                  msg.role === 'assistant'
                    ? 'bg-[#163828] text-[#E8C5BF]'
                    : 'bg-[#EEF3EC] text-[#163828]'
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
                    ? 'bg-[#F4EFE4]/75 text-[#1C2A22]'
                    : 'bg-[#163828] text-[#FFFDF9]'
                }`}
              >
                <p>{msg.text}</p>
                {msg.recommendations && msg.recommendations.length > 0 && (
                  <ul className="mt-2.5 list-inside list-disc space-y-1 border-t border-[#E2DACB] pt-2 text-xs text-[#275837]">
                    {msg.recommendations.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                )}
                {msg.role === 'assistant' && msg.mode && (
                  <p className="mt-1.5 text-[10px] font-semibold tracking-wide text-[#78857B]">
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
            <div className="flex items-center gap-2 text-xs text-[#627B67]">
              <Loader2 className="h-4 w-4 animate-spin text-[#275837]" />
              Reviewing your plant notes...
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="mt-4 flex items-center gap-2.5 border-t border-[#EAE2D3] pt-4"
        >
          <input
            type="text"
            aria-label="Ask a plant care question"
            value={input}
            disabled={sending}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question like: Should I check the soil on my Monstera?"
            className="botanical-input flex-1"
          />
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#224F3A] disabled:opacity-60"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#E8C5BF]" />
            ) : (
              <Send className="h-4 w-4 text-[#B5D6BC]" />
            )}
            Ask
          </button>
        </form>
      </div>
    </div>
  );
}
