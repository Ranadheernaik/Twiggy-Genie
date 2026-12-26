"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type DynamicToolUIPart, type UIMessage } from "ai";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { CartView } from "@/shop/cart";
import { api, errorText } from "./api";
import { CartPanel } from "./cart-panel";
import { ProfileDialog } from "./profile-dialog";
import type { Profile } from "./profile-fields";
import { ToolCard, ToolStep } from "./tool-step";
import { VoiceButton } from "./voice-button";

const IDEAS = [
  "Something spicy under ₹300, in 30 minutes",
  "A light lunch for one",
  "Kuch meetha khana hai",
];

// The server keeps the conversation, so only the new text is sent.
const transport = new DefaultChatTransport<UIMessage>({
  api: "/api/chat",
  prepareSendMessagesRequest: ({ messages }) => ({
    body: { text: textOf(messages.at(-1)!) },
  }),
});

const textOf = (message: UIMessage) =>
  message.parts.map((part) => (part.type === "text" ? part.text : "")).join("").trim();

const toolParts = (message: UIMessage) =>
  message.parts.filter((part): part is DynamicToolUIPart => part.type === "dynamic-tool");

const NO_ANSWER = "Genie could not finish that answer. Please try again.";

/** A failure before the answer starts arrives as our API's JSON, and a later one as plain text. */
function chatErrorText({ message }: Error): string {
  try {
    return JSON.parse(message).error.message;
  } catch {
    return message.startsWith("Genie") ? message : NO_ANSWER;
  }
}

export function Genie(props: { profile: Profile; history: UIMessage[]; cart: CartView }) {
  const { messages, sendMessage, setMessages, status, error, clearError } = useChat({
    messages: props.history,
    transport,
  });
  const [cart, setCart] = useState(props.cart);
  const [cartError, setCartError] = useState("");
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";

  const loadCart = useCallback(() => {
    api<CartView>("cart").then(setCart, (problem) => setCartError(errorText(problem)));
  }, []);

  // Each finished tool call may have changed the cart.
  const lastMessage = messages.at(-1);
  const wasCutShort = !busy && lastMessage !== undefined && textOf(lastMessage) === "";
  const finishedTools = lastMessage
    ? toolParts(lastMessage).filter(({ state }) => state === "output-available").length
    : 0;
  useEffect(() => {
    if (finishedTools > 0) loadCart();
  }, [finishedTools, loadCart]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, status]); // the answer buttons appear when the status changes

  function say(message: string) {
    if (busy || !message.trim()) return;
    clearError();
    void sendMessage({ text: message.trim() });
    setText("");
  }

  async function changeQuantity(dishId: string, quantity: number) {
    try {
      setCart(await api<CartView>("cart", "POST", { dishId, quantity, mode: "set" }));
      setCartError("");
    } catch (problem) {
      setCartError(errorText(problem));
    }
  }

  async function startAgain() {
    setMessages(await api<UIMessage[]>("chat", "DELETE"));
    clearError();
  }

  return (
    <div className="app">
      <header>
        <h1>Twiggy Genie</h1>
        <button onClick={startAgain} disabled={busy || messages.length === 0}>
          New chat
        </button>
        <ProfileDialog profile={props.profile} onSaved={loadCart} />
      </header>

      <main className="chat">
        <div className="messages">
          {messages.length === 0 && (
            <div className="ideas">
              <h2>What are you craving?</h2>
              {IDEAS.map((idea) => (
                <button key={idea} onClick={() => say(idea)}>
                  {idea}
                </button>
              ))}
            </div>
          )}
          {messages.map((message) => (
            <Message
              key={message.id}
              message={message}
              onAnswer={!busy && message === lastMessage ? say : undefined}
            />
          ))}
          {status === "submitted" && <p className="muted">Genie is thinking…</p>}
          {(error || wasCutShort) && (
            <p className="error" role="alert">
              {error ? chatErrorText(error) : NO_ANSWER}
            </p>
          )}
          <div ref={end} />
        </div>
        <form
          className="composer"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            say(text);
          }}
        >
          <input
            aria-label="Message to Genie"
            placeholder="Tell Genie what you feel like eating"
            maxLength={1000}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <VoiceButton onHeard={setText} />
          <button className="primary" disabled={busy || !text.trim()}>
            Send
          </button>
        </form>
      </main>

      <CartPanel cart={cart} error={cartError} onQuantity={changeQuantity} />
    </div>
  );
}

function Message({ message, onAnswer }: { message: UIMessage; onAnswer?: (text: string) => void }) {
  const steps = toolParts(message);
  const text = textOf(message);
  // An older preview in the same answer was replaced by the last one.
  const card = steps.findLast(({ toolName }) => toolName === "preview_order" || toolName === "place_order");
  return (
    <article className={message.role}>
      {steps.length > 0 && (
        <ol className="trace" aria-label="What Genie did">
          {steps.map((part) => (
            <ToolStep key={part.toolCallId} part={part} />
          ))}
        </ol>
      )}
      {text && <p className="bubble">{text}</p>}
      {card && <ToolCard part={card} onAnswer={onAnswer} />}
    </article>
  );
}
