import { useState } from "react";
import { Check, Copy, Loader2, Play, Send, Terminal } from "lucide-react";
import type {
  BridgeClipEvent,
  DialectKey,
  ModelTier,
  SynthesizedClip,
  VoiceName,
} from "../types/tts";

interface ClaudeBridgeViewProps {
  bridgeClips: BridgeClipEvent[];
  sseConnected: boolean;
  voice: VoiceName;
  dialect: DialectKey;
  modelTier: ModelTier;
  onPlayClip: (clip: SynthesizedClip) => void;
}

type IntegrationTab = "hook" | "mcp" | "sdk" | "curl";

function bridgeEventToClip(item: BridgeClipEvent): SynthesizedClip {
  return {
    id: item.id,
    sourceLabel: item.source,
    rawInput: item.originalPreview,
    detectedLanguage: "mixed",
    tigrignaScript: item.tigrignaScript,
    transliteration: item.transliteration,
    wordBreakdown: item.wordBreakdown,
    voice: item.voice,
    dialect: item.dialect,
    modelTier: item.modelTier,
    audioUrl: item.audioUrl,
    durationSeconds: item.durationSeconds,
    byteLength: item.byteLength,
    elapsedMs: item.elapsedMs,
    createdAt: item.createdAt,
  };
}

export function ClaudeBridgeView({
  bridgeClips,
  sseConnected,
  voice,
  dialect,
  modelTier,
  onPlayClip,
}: ClaudeBridgeViewProps) {
  const [activeTab, setActiveTab] = useState<IntegrationTab>("hook");
  const [copiedCode, setCopiedCode] = useState(false);
  const [testPayload, setTestPayload] = useState(
    "I've refactored the authentication handler, verified the session cookies, and confirmed all endpoints return 200 OK."
  );
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";

  const snippets: Record<IntegrationTab, { title: string; subtitle: string; code: string }> = {
    hook: {
      title: "Claude Code Stop Hook (~/.claude/settings.json)",
      subtitle:
        "Automatically speaks Claude Code's final response in Tigrigna whenever a turn finishes.",
      code: `{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node -e 'let d=\"\";process.stdin.on(\"data\",c=>d+=c);process.stdin.on(\"end\",async()=>{const j=JSON.parse(d||\"{}\");await fetch(\"${origin}/api/claude/bridge\",{method:\"POST\",headers:{\"Content-Type\":\"application/json\"},body:JSON.stringify({last_assistant_message:j.last_assistant_message||j.transcript_summary,source:\"Claude Code Hook\",voice:\"${voice}\",dialect:\"${dialect}\"})});});'"
          }
        ]
      }
    ]
  }
}`,
    },
    mcp: {
      title: "Claude Desktop / Code MCP Tool (tigrigna-tts-mcp.mjs)",
      subtitle:
        "Exposes a native `speak_tigrigna` tool so Claude can directly synthesize and return WAV URLs.",
      code: `import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "zareba-tigrigna-tts", version: "1.0.0" });

server.tool(
  "speak_tigrigna",
  "Convert English or Tigrigna text into spoken Tigrigna WAV audio.",
  { text: z.string(), sourceMode: z.enum(["auto", "tigrigna", "translate"]).default("auto") },
  async ({ text, sourceMode }) => {
    const res = await fetch("${origin}/api/claude/bridge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, sourceMode, voice: "${voice}", dialect: "${dialect}", source: "Claude MCP" })
    });
    const data = await res.json();
    return {
      content: [{ type: "text", text: \`Tigrigna: \${data.tigrignaScript}\\nAudio: ${origin}\${data.audioUrl}\` }]
    };
  }
);

await server.connect(new StdioServerTransport());`,
    },
    sdk: {
      title: "Anthropic TypeScript SDK Middleware",
      subtitle:
        "Pipe any `anthropic.messages.create` response directly into Zareba's Tigrigna speech layer.",
      code: `import Anthropic from "@anthropic-ai/sdk";

const anthropic = new Anthropic();

export async function askClaudeInTigrigna(prompt: string) {
  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 1024,
    messages: [{ role: "user", content: prompt }],
  });

  const ttsRes = await fetch("${origin}/api/claude/bridge", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content: message.content,
      source: "Anthropic SDK",
      voice: "${voice}",
      dialect: "${dialect}",
      modelTier: "${modelTier}",
    }),
  });

  return ttsRes.json(); // { tigrignaScript, transliteration, audioUrl }
}`,
    },
    curl: {
      title: "Direct Webhook cURL Request",
      subtitle:
        "Send any Anthropic Messages JSON or plain text payload and stream the synthesized WAV.",
      code: `curl -X POST "${origin}/api/claude/bridge" \\
  -H "Content-Type: application/json" \\
  -d '{
    "source": "Claude CLI",
    "voice": "${voice}",
    "dialect": "${dialect}",
    "content": [
      {
        "type": "text",
        "text": "The build passed with zero TypeScript errors."
      }
    ]
  }'`,
    },
  };

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(snippets[activeTab].code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1500);
    } catch {
      // Clipboard blocked
    }
  };

  const handleSendTestWebhook = async () => {
    const trimmed = testPayload.trim();
    if (!trimmed) return;
    setIsSendingTest(true);
    setTestError(null);

    try {
      const response = await fetch("/api/claude/bridge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: "Simulated Claude Response",
          voice,
          dialect,
          modelTier,
          content: [{ type: "text", text: trimmed }],
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Webhook test failed.");
      }
    } catch (err) {
      setTestError(
        err instanceof Error ? err.message : "Failed to send webhook payload."
      );
    } finally {
      setIsSendingTest(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left: Integration Configs & Live Tester */}
      <div className="xl:col-span-7 flex flex-col gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Connect Claude to Tigrigna Speech
              </h2>
              <p className="text-sm text-slate-500 mt-0.5">
                Route Anthropic Messages API payloads, Claude Code hooks, or MCP
                tool calls to this server.
              </p>
            </div>
            <div className="text-xs font-medium text-slate-600">
              Stream:{" "}
              <span
                className={
                  sseConnected ? "text-emerald-700" : "text-amber-700"
                }
              >
                {sseConnected ? "SSE Connected" : "Reconnecting"}
              </span>
            </div>
          </div>

          {/* Integration Selector Tabs */}
          <div
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg mt-4 w-fit"
            role="tablist"
            aria-label="Claude integration method"
          >
            {(
              [
                { id: "hook", label: "Claude Code Hook" },
                { id: "mcp", label: "MCP Server" },
                { id: "sdk", label: "Anthropic SDK" },
                { id: "curl", label: "cURL Webhook" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  setCopiedCode(false);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between gap-3 mb-2">
              <div>
                <h3 className="text-sm font-medium text-slate-900">
                  {snippets[activeTab].title}
                </h3>
                <p className="text-xs text-slate-500">
                  {snippets[activeTab].subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopySnippet}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Code</span>
                  </>
                )}
              </button>
            </div>

            <pre className="overflow-x-auto rounded-lg bg-slate-950 text-slate-100 p-4 text-xs font-mono leading-relaxed">
              <code>{snippets[activeTab].code}</code>
            </pre>
          </div>
        </section>

        {/* Interactive Webhook Simulator */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <Terminal className="w-4 h-4 text-slate-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Send Test Claude Payload
            </h2>
          </div>
          <p className="text-sm text-slate-500 mt-2 mb-3">
            Posts an Anthropic Messages payload to{" "}
            <code className="font-mono text-xs text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded">
              POST /api/claude/bridge
            </code>{" "}
            and pushes the synthesized Tigrigna clip over SSE.
          </p>

          <textarea
            value={testPayload}
            onChange={(e) => setTestPayload(e.target.value)}
            rows={3}
            aria-label="Test Claude webhook message"
            className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 font-ethiopic focus:bg-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />

          <div className="flex items-center justify-between gap-4 mt-3">
            <span className="text-xs text-slate-500">
              Uses active profile: {voice} · {dialect}
            </span>
            <button
              type="button"
              onClick={handleSendTestWebhook}
              disabled={isSendingTest || !testPayload.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isSendingTest ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Processing Webhook...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Dispatch to Bridge</span>
                </>
              )}
            </button>
          </div>

          {testError && (
            <p className="mt-3 text-sm text-red-600" role="alert">
              {testError}
            </p>
          )}
        </section>
      </div>

      {/* Right: Live Incoming Bridge Queue */}
      <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Live Bridge Queue
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Incoming Claude turns translated & spoken in real time.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap shrink-0">
            {bridgeClips.length} received
          </span>
        </div>

        {bridgeClips.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm text-slate-600 font-medium">
              Waiting for Claude bridge events
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
              Use the test dispatcher on the left or configure a Claude Code hook
              to see incoming turns arrive here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 mt-2">
            {bridgeClips.map((item) => (
              <div key={item.id} className="py-4 first:pt-2 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">
                        {item.source}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(item.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {item.durationSeconds}s
                      </span>
                    </div>
                    <p className="font-ethiopic text-sm font-medium text-slate-900 mt-1.5">
                      {item.tigrignaScript}
                    </p>
                    {item.transliteration && (
                      <p className="font-mono text-xs text-slate-500 mt-1">
                        {item.transliteration}
                      </p>
                    )}
                    <p className="text-xs text-slate-400 mt-1.5 line-clamp-2">
                      Source: {item.originalPreview}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onPlayClip(bridgeEventToClip(item))}
                    aria-label={`Play ${item.source} clip`}
                    className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-700 hover:bg-blue-700 hover:text-white hover:border-blue-700 transition-colors shrink-0 cursor-pointer"
                  >
                    <Play className="w-4 h-4 ml-0.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
