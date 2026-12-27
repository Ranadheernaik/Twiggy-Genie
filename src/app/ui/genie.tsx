"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type DynamicToolUIPart, type UIMessage } from "ai";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { Moment } from "@/genie/moment";
import type { SharedCart } from "@/shop/group";
import { api, errorText, rupees } from "./api";
import { CartPanel } from "./cart-panel";
import { DishCards, type AddDish } from "./dish-cards";
import { Logo, SendIcon, SpeakerIcon, SpeakerOffIcon } from "./icons";
import { ProfileDialog } from "./profile-dialog";
import type { Profile } from "./profile-fields";
import { Restaurants } from "./restaurants";
import { speak, stopSpeaking, useCanSpeak, VoiceButton } from "./speech";
import { ToolCard, ToolStep } from "./tool-step";
import { useRefresh } from "./use-refresh";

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

type View = "restaurants" | "genie" | "cart";
const FIRST_VIEW: View = "genie";

/** Changes the address without loading the page again, so that the browser's Back button works. */
const goTo = (view: View, restaurantId = "") =>
  window.history.pushState(null, "", `?${new URLSearchParams({ view, ...(restaurantId && { restaurantId }) })}`);

export function Genie(props: { profile: Profile; history: UIMessage[]; cart: SharedCart; moment: Moment }) {
  const address = useSearchParams();
  const view = (address.get("view") ?? FIRST_VIEW) as View;
  const restaurantId = address.get("restaurantId");
  const canSpeak = useCanSpeak();
  const [readsAloud, setReadsAloud] = useState(false);
  const { messages, sendMessage, setMessages, status, error, clearError } = useChat({
    messages: props.history,
    transport,
    onFinish: ({ message }) => {
      if (readsAloud && textOf(message)) speak(textOf(message));
    },
  });
  const [cart, setCart] = useState(props.cart);
  const [cartError, setCartError] = useState("");
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const cartQueue = useRef(Promise.resolve());
  const end = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";

  const loadCart = useCallback(() => {
    api<SharedCart>("cart").then(setCart, (problem) => setCartError(errorText(problem)));
  }, []);
  useRefresh(loadCart, cart.shareId !== null); // friends may be adding dishes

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
  }, [messages, status, view]); // the answer buttons appear when the status changes

  function say(message: string) {
    if (busy || !message.trim()) return;
    if (view !== "genie") goTo("genie");
    clearError();
    setProblem("");
    void sendMessage({ text: message.trim() });
    setText("");
  }

  /** Someone who speaks to Genie wants to hear the answer too. */
  function sayAloud(heard: string) {
    if (canSpeak) setReadsAloud(true);
    say(heard);
  }

  /** Changes run one after another, so that a slow one can't undo the change after it. */
  function updateCart(path: string, method: string, body?: unknown) {
    cartQueue.current = cartQueue.current.then(async () => {
      try {
        setCart(await api<SharedCart>(path, method, body));
        setCartError("");
      } catch (problem) {
        setCartError(errorText(problem));
        loadCart(); // shows what the cart really holds
      }
    });
  }

  function setQuantity(dishId: string, quantity: number) {
    // Shown at once, so that a second tap on + counts from the new number.
    const items = cart.items.map((item) => (item.dishId === dishId ? { ...item, quantity } : item));
    setCart({ ...cart, items });
    updateCart("cart", "POST", { dishId, quantity, mode: "set" });
  }

  const addDish: AddDish = (dish, restaurant) => {
    const isElsewhere = cart.restaurant && cart.restaurant.id !== restaurant.id;
    // Genie asks before it replaces a cart from another restaurant.
    if (isElsewhere) say(`Add ${dish.name} from ${restaurant.name}`);
    else updateCart("cart", "POST", { dishId: dish.id });
  };

  async function startAgain() {
    stopSpeaking();
    try {
      setMessages(await api<UIMessage[]>("chat", "DELETE"));
      clearError();
      setProblem("");
    } catch (failure) {
      setProblem(errorText(failure));
    }
  }

  return (
    <div className="app" data-view={view}>
      <header>
        <Logo />
        <h1>Twiggy Genie</h1>
        <nav aria-label="Main">
          <button aria-current={view === "restaurants" ? "page" : undefined} onClick={() => goTo("restaurants")}>
            Restaurants
          </button>
          <button aria-current={view === "genie" ? "page" : undefined} onClick={() => goTo("genie")}>
            Genie
          </button>
          <button
            className="cart-tab"
            aria-current={view === "cart" ? "page" : undefined}
            onClick={() => goTo("cart")}
          >
            Cart{cart.items.length > 0 && ` · ${rupees(cart.total)}`}
          </button>
        </nav>
        {view === "genie" && canSpeak && (
          <button
            className="icon"
            aria-pressed={readsAloud}
            aria-label="Read answers aloud"
            title="Read answers aloud"
            onClick={() => {
              stopSpeaking();
              setReadsAloud(!readsAloud);
            }}
          >
            {readsAloud ? <SpeakerIcon /> : <SpeakerOffIcon />}
          </button>
        )}
        {view === "genie" && (
          <button onClick={startAgain} disabled={busy || messages.length === 0}>
            New chat
          </button>
        )}
        <ProfileDialog profile={props.profile} onSaved={loadCart} />
      </header>

      {/* Kept while another tab is open, so that the search stays as it was. */}
      <main className="browse" hidden={view !== "restaurants"}>
        <Restaurants
          key={JSON.stringify(props.profile)} // a new city or diet needs a new search
          city={props.profile.city}
          openId={restaurantId}
          onOpen={(id) => goTo("restaurants", id ?? "")}
          onAskGenie={(question) => (question && !busy ? say(question) : goTo("genie"))}
          cart={cart}
          onQuantity={setQuantity}
          onNewCart={(dishId) => updateCart("cart", "POST", { dishId, replaceCart: true })}
        />
      </main>

      <main className="chat" hidden={view === "restaurants"}>
        <div className="messages" role="log">
          {messages.length === 0 && (
            <div className="ideas">
              <p className="place">{props.moment.place}</p>
              <h2>{props.moment.greeting}. What are you craving?</h2>
              <ul>
                {props.moment.ideas.map(({ label, text: idea }) => (
                  <li key={idea}>
                    <button onClick={() => say(idea)}>
                      <small>{label}</small>
                      {idea}
                    </button>
                  </li>
                ))}
              </ul>
              {props.moment.hasWeather && (
                <a className="muted" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                  Weather by Open-Meteo
                </a>
              )}
            </div>
          )}
          {messages.map((message) => (
            <Message
              key={message.id}
              message={message}
              onAnswer={!busy && message === lastMessage ? say : undefined}
              onAdd={!busy && message === lastMessage ? addDish : undefined}
            />
          ))}
          {status === "submitted" && <p className="muted">Genie is thinking…</p>}
          {(problem || error || wasCutShort) && (
            <p className="error" role="alert">
              {problem || (error ? chatErrorText(error) : NO_ANSWER)}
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
          <VoiceButton onHeard={sayAloud} onProblem={setProblem} disabled={busy} />
          <button className="primary icon" disabled={busy || !text.trim()} aria-label="Send" title="Send">
            <SendIcon />
          </button>
        </form>
      </main>

      {cartError && view !== "cart" && (
        <p className="notice error phone-only" role="alert">
          {cartError}
        </p>
      )}
      <CartPanel
        cart={cart}
        error={cartError}
        busy={busy}
        onQuantity={setQuantity}
        onShare={(on) => updateCart("cart/share", on ? "POST" : "DELETE")}
        onCheckOut={() => say("Show me the preview of my cart")}
      />
    </div>
  );
}

const ORDER_TOOLS = new Set(["preview_order", "place_order", "track_order"]);

function Message({
  message,
  onAnswer,
  onAdd,
}: {
  message: UIMessage;
  onAnswer?: (text: string) => void;
  onAdd?: AddDish;
}) {
  const steps = toolParts(message);
  const text = textOf(message);
  // An older preview in the same answer was replaced by the last one.
  const card = steps.findLast(({ toolName }) => ORDER_TOOLS.has(toolName));
  // Once there is an order to look at, the dishes that were found no longer matter.
  const search = card ? undefined : steps.findLast(({ toolName }) => toolName === "search_restaurants");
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
      {search && <DishCards part={search} onAdd={onAdd} />}
      {card && <ToolCard part={card} onAnswer={onAnswer} />}
    </article>
  );
}
