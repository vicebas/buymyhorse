"use client";

import { useRef, useState } from "react";
import { useFloatingMessage } from "@/components/ui/floating-message";

import HorseMessageItem from "@/components/horses/horse-message-item";
import { Button } from "@/components/ui/button";
import { useLivePoll } from "@/hooks/use-live-poll";
import { UPLOAD_LIMITS } from "@/lib/uploads/limits";

export type ConversationMessage = {
  id: string;
  body: string | null;
  messageType: "TEXT" | "GRANT";
  accessGrantId?: string | null;
  metadata?: unknown;
  createdAt: string | Date;
  sender: {
    id: string;
    name: string | null;
    email: string | null;
  };
  senderDisplayName?: string;
  attachments?: Array<{ id: string; fileName: string; mimeType: string; type: "IMAGE" | "VIDEO"; previewUrl: string }>;
};

export default function ConversationThread({
  conversationId,
  currentUserId,
  initialMessages,
  emptyState = "No messages yet.",
  placeholder = "Write a message...",
  onMessageSent,
}: {
  conversationId: string;
  currentUserId: string;
  initialMessages: ConversationMessage[];
  emptyState?: string;
  placeholder?: string;
  onMessageSent?: (message: ConversationMessage) => void;
}) {
  const [messages, setMessages] = useState(initialMessages);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState<File[]>([]);
  const [progress, setProgress] = useState(0);
  const attachmentInput = useRef<HTMLInputElement>(null);
  // attempt to get floating message API; provider may be absent in some contexts
  let floatingMsgApi: { showMessage: (s: string, l?: "info" | "error") => void } | null = null;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    floatingMsgApi = useFloatingMessage();
  } catch {
    floatingMsgApi = null;
  }

  const { refreshNow } = useLivePoll({
    enabled: true,
    intervalMs: 5000,
    onPoll: async () => {
      const response = await fetch(`/api/conversations/${conversationId}/messages`, {
        cache: "no-store",
      });

      if (!response.ok) {
        return;
      }

      const data = (await response.json()) as { messages: ConversationMessage[] };
      setMessages((currentMessages) =>
        areMessagesEqual(currentMessages, data.messages) ? currentMessages : data.messages
      );
    },
  });

  async function sendMessage() {
    if (!text.trim() && attachments.length === 0) return;

    setSending(true);

    const formData = new FormData(); formData.append("body", text); attachments.forEach((file) => formData.append("attachments", file));
    const result = await new Promise<{ status: number; body: ConversationMessage | { error?: string } }>((resolve) => {
      const xhr = new XMLHttpRequest(); xhr.open("POST", `/api/conversations/${conversationId}/messages`);
      xhr.upload.onprogress = (event) => event.lengthComputable && setProgress(Math.round(event.loaded / event.total * 100));
      xhr.onload = () => { let body: ConversationMessage | { error?: string } = {}; try { body = JSON.parse(xhr.responseText); } catch {} resolve({ status: xhr.status, body }); };
      xhr.onerror = () => resolve({ status: 0, body: { error: "Network error." } }); xhr.send(formData);
    });
    setSending(false);
    if (result.status < 200 || result.status >= 300) {
      if (result.status === 403) {
        if (floatingMsgApi) {
          floatingMsgApi.showMessage("You are blocked from sending messages to this participant.", "error");
        } else {
          alert("You are blocked from sending messages to this participant.");
        }
        return;
      }
      const message = "error" in result.body ? result.body.error || "Unable to send message." : "Unable to send message.";
      floatingMsgApi?.showMessage(message, "error");
      return;
    }

    const message = result.body as ConversationMessage;
    setMessages((prev) =>
      prev.some((existingMessage) => existingMessage.id === message.id)
        ? prev
        : [...prev, message]
    );
    setText("");
    setAttachments([]); setProgress(0);
    onMessageSent?.(message);
    refreshNow();
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <p className="text-sm text-[color:var(--foreground-soft)]">{emptyState}</p>
        ) : (
          messages.map((message) => (
            <HorseMessageItem
              key={message.id}
              message={message}
              mine={message.sender.id === currentUserId}
            />
          ))
        )}
      </div>

      <div className="mt-6 border-t border-[color:var(--border)] pt-4">
        {attachments.length ? <div className="mb-3 flex flex-wrap gap-2">{attachments.map((file, index) => <button type="button" key={`${file.name}-${index}`} onClick={() => setAttachments((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="rounded-lg bg-[color:var(--muted)] px-3 py-2 text-xs">{file.name} ×</button>)}</div> : null}
        {sending && attachments.length ? <div className="mb-3 h-1.5 rounded-full bg-[color:var(--muted)]"><div className="h-full rounded-full bg-[color:var(--accent)]" style={{ width: `${progress}%` }} /></div> : null}
        <div className="flex flex-col gap-3 sm:flex-row">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="flex-1 rounded-xl border border-[color:var(--border)] bg-[color:var(--background-elevated)] px-4 py-3 text-sm text-[color:var(--foreground)] outline-none placeholder:text-[color:var(--foreground-soft)]"
          placeholder={placeholder}
        />
        <input ref={attachmentInput} type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" className="hidden" onChange={(event) => {
          const next = Array.from(event.target.files || []);
          const invalid = next.length > UPLOAD_LIMITS.messageAttachments.maxFileCount || next.reduce((total, file) => total + file.size, 0) > UPLOAD_LIMITS.messageAttachments.aggregateMaxBytes || next.some((file) => file.size > (file.type.startsWith("video/") ? UPLOAD_LIMITS.messageAttachments.videoMaxBytes : UPLOAD_LIMITS.messageAttachments.imageMaxBytes));
          if (invalid) floatingMsgApi?.showMessage("Choose up to four attachments within the message size limits.", "error"); else setAttachments(next);
          event.target.value = "";
        }} />
        <Button type="button" variant="outline" onClick={() => attachmentInput.current?.click()} disabled={sending}>Attach</Button>
        <Button type="button" onClick={sendMessage} disabled={sending} className="w-full sm:w-auto">
          {sending ? "Sending..." : "Send"}
        </Button>
        </div>
      </div>
    </div>
  );
}

function areMessagesEqual(
  currentMessages: ConversationMessage[],
  nextMessages: ConversationMessage[]
) {
  if (currentMessages.length !== nextMessages.length) {
    return false;
  }

  return currentMessages.every((message, index) => message.id === nextMessages[index]?.id);
}
